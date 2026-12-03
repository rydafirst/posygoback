import { Inject, Injectable, Logger, type OnModuleInit } from "@nestjs/common";

import type { AuthPrincipal, RequestMeta } from "../../../common/auth/auth-principal";
import type { Prisma } from "../../../generated/prisma/client";
import { Errors } from "../../../common/http/app-exception";
import { PrismaService } from "../../../database/prisma.service";
import { AuditService, SYSTEM_ACTOR } from "../../../infrastructure/audit/audit.service";
import { FieldEncryptionService } from "../../../infrastructure/crypto/field-encryption.service";
import { Money } from "../../../shared";
import { type BankTransferUpdate, BankTransferEvents } from "../../finance/payments/bank-transfer-events";
import { FlutterwaveRequestError } from "../../finance/payments/flutterwave/flutterwave.client";
import { PaymentAccountsService } from "../../finance/payments/payment-accounts.service";
import { StaffAlertsService } from "../../notifications/staff-alerts.service";
import { WalletAlertsService } from "../../finance/wallets/wallet-alerts.service";
import { PAYOUT_GATEWAY, type PayoutGateway, TransferError } from "../../partners/providers/partner-services.port";
import { CommerceEmails } from "../commerce-emails";
import { BANK_PAYOUT_PROVIDER, bankAccountContext } from "../storefront/vendor-bank-payout.service";

const NEW_BANK_WAIT_MS = 72 * 60 * 60 * 1000;
const BATCH = 100;
const RELEASABLE = ["SHIPPED", "DELIVERED"] as const;

const NO_OPEN_RETURN = { none: { status: { in: ["REQUESTED" as const, "APPROVED" as const] } } };

type PayableOrder = Prisma.StorefrontOrderGetPayload<{ include: { vendor: { include: { payoutAccount: true } } } }>;
type PayoutAccount = NonNullable<PayableOrder["vendor"]["payoutAccount"]>;

@Injectable()
export class StorefrontPayoutsService implements OnModuleInit {
  private readonly logger = new Logger(StorefrontPayoutsService.name);

  constructor(
    @Inject(PAYOUT_GATEWAY) private readonly gateway: PayoutGateway,
    private readonly prisma: PrismaService,
    private readonly owners: WalletAlertsService,
    private readonly audit: AuditService,
    private readonly staffAlerts: StaffAlertsService,
    private readonly payments: PaymentAccountsService,
    private readonly encryption: FieldEncryptionService,
    private readonly transfers: BankTransferEvents,
  ) {}

  onModuleInit(): void {
    this.transfers.subscribe((update) => this.transferUpdated(update));
  }

  async releaseDue(now: Date = new Date()): Promise<number> {
    const due = await this.prisma.storefrontOrder.findMany({
      where: {
        payoutStatus: { in: ["HELD", "FAILED"] },
        payoutReleaseAt: { lte: now },
        status: { in: [...RELEASABLE] },
        returns: NO_OPEN_RETURN,
        disputeOpen: false,
        vendor: { payoutAccount: { status: "ACTIVE", OR: [{ detailsChangedAt: null }, { detailsChangedAt: { lt: new Date(now.getTime() - NEW_BANK_WAIT_MS) } }] } },
      },
      select: { id: true },
      orderBy: { payoutReleaseAt: "asc" },
      take: BATCH,
    });
    let paid = 0;
    for (const order of due) {
      paid += (await this.pay(order.id)) ? 1 : 0;
    }
    return paid;
  }

  async retry(principal: AuthPrincipal, orderId: string, meta: RequestMeta): Promise<void> {
    const order = await this.prisma.storefrontOrder.findUnique({ where: { id: orderId } });
    if (!order) {
      throw Errors.notFound();
    }
    if (order.payoutStatus !== "FAILED") {
      throw Errors.invalidTransition("Only failed payouts can be retried.");
    }
    if (await this.prisma.storefrontReturn.count({ where: { storefrontOrderId: orderId, status: { in: ["REQUESTED", "APPROVED"] } } })) {
      throw Errors.invalidTransition("Settle the open return before paying the vendor.");
    }
    await this.audit.record({
      actor: { userId: principal.userId, role: principal.role },
      action: "storefront.payout_retried",
      resourceType: "storefront_order",
      resourceId: orderId,
      vendorId: order.vendorId,
      meta,
    });
    await this.pay(orderId);
  }

  private async pay(orderId: string): Promise<boolean> {
    const claimed = await this.prisma.storefrontOrder.updateMany({
      where: { id: orderId, payoutStatus: { in: ["HELD", "FAILED"] }, status: { in: [...RELEASABLE] }, disputeOpen: false, returns: NO_OPEN_RETURN },
      data: { payoutStatus: "PENDING" },
    });
    if (claimed.count === 0) {
      return false;
    }
    const order = await this.prisma.storefrontOrder.findUniqueOrThrow({ where: { id: orderId }, include: { vendor: { include: { payoutAccount: true } } } });
    const amount = Math.max(0, Number(order.vendorShareMinor) - Number(order.refundedMinor));
    const account = order.vendor.payoutAccount;
    if (amount === 0) {
      await this.prisma.storefrontOrder.update({ where: { id: orderId }, data: { payoutStatus: "CANCELLED" } });
      return false;
    }
    if (!account) {
      await this.markFailed(order, "The vendor has no payout account set up");
      return false;
    }
    try {
      const transferId = await this.transfer(order, account, amount);
      await this.prisma.storefrontOrder.update({ where: { id: orderId }, data: { payoutStatus: "PAID", payoutTransferId: transferId, payoutPaidAt: new Date() } });
      await this.audit.record({
        actor: SYSTEM_ACTOR,
        action: "storefront.payout_paid",
        resourceType: "storefront_order",
        resourceId: orderId,
        vendorId: order.vendorId,
        countryCode: order.countryCode,
        after: { amountMinor: amount, transferId },
      });
      await this.owners
        .notifyOwner(order.vendorId, (to, webUrl) => CommerceEmails.payoutSent(to, order.reference, Money.of(amount, order.currency).format("en-GB"), webUrl), "/storefront")
        .catch(() => undefined);
      return true;
    } catch (error) {
      if (error instanceof TransferError && error.definite) {
        await this.markFailed(order, "The payment provider turned the transfer down", account.provider === BANK_PAYOUT_PROVIDER);
      } else if (account.provider === BANK_PAYOUT_PROVIDER) {
        await this.staffAlerts.raise("storePayouts", {
          countryCode: order.countryCode,
          title: `Check the bank payout for order ${order.reference}`,
          body: "We couldn't confirm whether Flutterwave accepted the transfer. Check the Flutterwave dashboard before paying again.",
        });
      } else {
        await this.prisma.storefrontOrder.update({ where: { id: orderId }, data: { payoutStatus: "HELD" } });
      }
      this.logger.error(`Store payout for ${order.reference} failed: ${String(error)}`);
      return false;
    }
  }

  private transfer(order: PayableOrder, account: PayoutAccount, amountMinor: number): Promise<string> {
    if (account.provider === BANK_PAYOUT_PROVIDER) {
      return this.bankTransfer(order, account, amountMinor);
    }
    return this.gateway.transfer({ accountId: account.providerAccountId, amountMinor, currency: order.currency, idempotencyKey: `storefront-payout:${order.id}` });
  }

  private async bankTransfer(order: PayableOrder, account: PayoutAccount, amountMinor: number): Promise<string> {
    const payouts = this.payments.bankPayouts(order.countryCode);
    if (!payouts || payouts.mode !== account.mode || !account.bankCode || !account.accountName || !account.accountNumberEncrypted) {
      throw new TransferError("The vendor's bank account can't be paid from this payment account", true);
    }
    try {
      return await payouts.transfer({
        bankCode: account.bankCode,
        accountNumber: this.encryption.decrypt(account.accountNumberEncrypted, bankAccountContext(order.vendorId)),
        accountName: account.accountName,
        amountMinor,
        currency: order.currency,
        reference: `posygo-sp-${order.id}-${order.payoutAttempt}`,
        narration: `Posygo sales ${order.reference}`,
      });
    } catch (error) {
      throw new TransferError(error instanceof Error ? error.message : "The transfer failed", error instanceof FlutterwaveRequestError && error.definite);
    }
  }

  private async transferUpdated({ accountKey, transferId, payouts }: BankTransferUpdate): Promise<void> {
    const order = await this.prisma.storefrontOrder.findFirst({ where: { countryCode: accountKey, payoutTransferId: transferId, payoutStatus: "PAID" } });
    if (!order) {
      return;
    }
    const { status, reference } = await payouts.status(transferId);
    if (status !== "FAILED" || reference !== `posygo-sp-${order.id}-${order.payoutAttempt}`) {
      return;
    }
    const reopened = await this.prisma.storefrontOrder.updateMany({ where: { id: order.id, payoutStatus: "PAID", payoutTransferId: transferId }, data: { payoutPaidAt: null } });
    if (reopened.count === 0) {
      return;
    }
    await this.audit.record({
      actor: SYSTEM_ACTOR,
      action: "storefront.payout_bounced",
      resourceType: "storefront_order",
      resourceId: order.id,
      vendorId: order.vendorId,
      countryCode: order.countryCode,
      after: { transferId },
    });
    await this.markFailed(order, "The vendor's bank returned the transfer", true);
  }

  private async markFailed(order: { id: string; reference: string; countryCode: string }, reason: string, nextAttempt = false): Promise<void> {
    await this.prisma.storefrontOrder.update({ where: { id: order.id }, data: { payoutStatus: "FAILED", ...(nextAttempt ? { payoutAttempt: { increment: 1 } } : {}) } });
    await this.staffAlerts.raise("storePayouts", { countryCode: order.countryCode, title: `Store payout failed for order ${order.reference}`, body: `${reason}, so the vendor hasn't been paid yet.` });
  }
}
