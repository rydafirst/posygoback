import { Injectable, Logger, type OnModuleInit } from "@nestjs/common";

import type { AuthPrincipal, RequestMeta } from "../../../../common/auth/auth-principal";
import { Errors } from "../../../../common/http/app-exception";
import { lockRow, PrismaService } from "../../../../database/prisma.service";
import { AuditService, SYSTEM_ACTOR } from "../../../../infrastructure/audit/audit.service";
import { FieldEncryptionService } from "../../../../infrastructure/crypto/field-encryption.service";
import { type LocalPayoutQuoteView, Money, type PayStatementLocallyInput, type SupplierStatementDetailView } from "../../../../shared";
import { BankTransferEvents, type BankTransferUpdate } from "../../../finance/payments/bank-transfer-events";
import type { FlutterwavePayouts } from "../../../finance/payments/flutterwave/flutterwave-payouts";
import { PaymentAccountsService } from "../../../finance/payments/payment-accounts.service";
import { WalletAlertsService } from "../../../finance/wallets/wallet-alerts.service";
import { StaffAlertsService } from "../../../notifications/staff-alerts.service";
import { bankAccountContext } from "../../../commerce/storefront/vendor-bank-payout.service";
import { WholesaleEmails } from "../wholesale-emails";
import { LOCAL_BANK_PROVIDER } from "./local-bank";
import { DETAIL_INCLUDE, type DetailRow, paymentBlocker, SupplierStatementsService } from "./supplier-statements.service";

const QUOTE_TOLERANCE = 0.01;

interface Prepared {
  row: DetailRow;
  payouts: FlutterwavePayouts;
  destinationCurrency: string;
}

@Injectable()
export class SupplierLocalPayoutsService implements OnModuleInit {
  private readonly logger = new Logger(SupplierLocalPayoutsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly payments: PaymentAccountsService,
    private readonly encryption: FieldEncryptionService,
    private readonly transfers: BankTransferEvents,
    private readonly statements: SupplierStatementsService,
    private readonly owners: WalletAlertsService,
    private readonly staffAlerts: StaffAlertsService,
    private readonly audit: AuditService,
  ) {}

  onModuleInit(): void {
    this.transfers.subscribe((update) => this.transferUpdated(update));
  }

  async quote(id: string): Promise<LocalPayoutQuoteView> {
    const { row, payouts, destinationCurrency } = await this.prepare(id);
    const quote = await this.priced(payouts, row, destinationCurrency);
    return { sourceCurrency: row.currency, sourceMinor: quote.sourceMinor, destinationCurrency, destinationMinor: quote.destinationMinor };
  }

  async pay(principal: AuthPrincipal, id: string, input: PayStatementLocallyInput, meta: RequestMeta): Promise<SupplierStatementDetailView> {
    const { row, payouts, destinationCurrency } = await this.prepare(id);
    if (row.approvedBy === principal.userId) {
      throw Errors.secondPersonRequired("Someone other than the approver must send the payment.");
    }
    const quote = await this.priced(payouts, row, destinationCurrency);
    if (Math.abs(quote.destinationMinor - input.expectedDestinationMinor) > input.expectedDestinationMinor * QUOTE_TOLERANCE) {
      throw Errors.invalidTransition("The exchange rate has moved since you checked it. Check the new amount and send again.");
    }
    const claimed = await this.prisma.$transaction(async (tx) => {
      await lockRow(tx, "supplierStatements", id);
      const current = await tx.supplierStatement.findUnique({ where: { id }, include: DETAIL_INCLUDE });
      const blocker = current ? paymentBlocker(current, new Date()) : "This statement no longer exists.";
      if (!current || blocker || current.status !== "APPROVED") {
        throw Errors.invalidTransition(blocker ?? "Only approved statements can be paid.");
      }
      await tx.supplierStatement.update({
        where: { id },
        data: { status: "PAYING", paidBy: principal.userId, paymentRail: LOCAL_BANK_PROVIDER, paidAmountMinor: BigInt(quote.destinationMinor), paidCurrency: destinationCurrency },
      });
      return current;
    });
    const account = claimed.vendor.payoutAccount!;
    let transferId: string;
    try {
      transferId = await payouts.transfer({
        bankCode: account.bankCode!,
        accountNumber: this.encryption.decrypt(account.accountNumberEncrypted!, bankAccountContext(claimed.vendorId)),
        accountName: account.accountName!,
        amountMinor: quote.destinationMinor,
        currency: destinationCurrency,
        debitCurrency: claimed.currency,
        reference: `posygo-${claimed.reference}`,
        narration: `Posygo statement ${claimed.reference}`,
      });
    } catch (error) {
      await this.reopen(id, `Flutterwave didn't accept the transfer: ${error instanceof Error ? error.message : "unknown error"}`);
      throw Errors.carrierFailed("Flutterwave didn't accept the transfer. Check the Flutterwave dashboard before trying again.");
    }
    await this.prisma.supplierStatement.update({ where: { id }, data: { paymentReference: transferId, accountFingerprint: account.bankFingerprint } });
    await this.audit.record({
      actor: { userId: principal.userId, role: principal.role },
      action: "supplier.statement_payment_sent",
      resourceType: "supplier_statement",
      resourceId: id,
      vendorId: claimed.vendorId,
      countryCode: claimed.countryCode,
      after: { transferId, sourceMinor: quote.sourceMinor, sourceCurrency: claimed.currency, destinationMinor: quote.destinationMinor, destinationCurrency },
      meta,
    });
    return this.statements.detailForAdmin(id);
  }

  private async transferUpdated({ transferId, payouts }: BankTransferUpdate): Promise<void> {
    const row = await this.prisma.supplierStatement.findFirst({ where: { status: "PAYING", paymentRail: LOCAL_BANK_PROVIDER, paymentReference: transferId } });
    if (!row) {
      return;
    }
    const { status, reference } = await payouts.status(transferId);
    if (reference !== `posygo-${row.reference}` || status === "PENDING") {
      return;
    }
    if (status === "FAILED") {
      await this.reopen(row.id, "The supplier's bank returned the transfer");
      return;
    }
    const settled = await this.prisma.$transaction(async (tx) => {
      await lockRow(tx, "supplierStatements", row.id);
      const current = await tx.supplierStatement.findUnique({ where: { id: row.id } });
      if (current?.status !== "PAYING") {
        return false;
      }
      await tx.supplierLedgerEntry.create({
        data: {
          vendorId: current.vendorId,
          countryCode: current.countryCode,
          currency: current.currency,
          type: "PAYMENT",
          amountMinor: -current.totalMinor,
          statementId: current.id,
          idempotencyKey: `payment:${current.id}`,
          note: `FLUTTERWAVE ${transferId}`,
          createdBy: current.paidBy,
        },
      });
      await tx.supplierStatement.update({ where: { id: current.id }, data: { status: "PAID", paidAt: new Date() } });
      await this.audit.record(
        {
          actor: SYSTEM_ACTOR,
          action: "supplier.statement_paid",
          resourceType: "supplier_statement",
          resourceId: current.id,
          vendorId: current.vendorId,
          countryCode: current.countryCode,
          after: { transferId },
        },
        tx,
      );
      return true;
    });
    if (settled && row.paidAmountMinor && row.paidCurrency) {
      const paid = Money.of(Number(row.paidAmountMinor), row.paidCurrency).format("en-GB");
      await this.owners.notifyOwner(row.vendorId, (to, webUrl) => WholesaleEmails.supplierPaid(to, row.reference, paid, webUrl), "/purchase-orders").catch(() => undefined);
    }
  }

  private async reopen(id: string, reason: string): Promise<void> {
    const reopened = await this.prisma.supplierStatement.updateMany({
      where: { id, status: "PAYING" },
      data: { status: "APPROVED", paidBy: null, paymentRail: null, paymentReference: null, paidAmountMinor: null, paidCurrency: null, accountFingerprint: null },
    });
    if (reopened.count === 0) {
      return;
    }
    const row = await this.prisma.supplierStatement.findUniqueOrThrow({ where: { id } });
    this.logger.warn(`Statement ${row.reference} payment reopened: ${reason}`);
    await this.audit.record({
      actor: SYSTEM_ACTOR,
      action: "supplier.statement_payment_failed",
      resourceType: "supplier_statement",
      resourceId: id,
      vendorId: row.vendorId,
      countryCode: row.countryCode,
      after: { reason },
    });
    await this.staffAlerts.raise("supplierStatements", {
      countryCode: row.countryCode,
      title: `Supplier payment for ${row.reference} didn't go through`,
      body: `${reason}. The statement is back to approved.`,
    });
  }

  private async prepare(id: string): Promise<Prepared> {
    const row = await this.prisma.supplierStatement.findUnique({ where: { id }, include: DETAIL_INCLUDE });
    if (!row) {
      throw Errors.notFound();
    }
    if (row.vendor.supplierPayoutMethod !== "LOCAL_BANK") {
      throw Errors.invalidTransition("This supplier is paid by international transfer. Record the payment once you've sent it.");
    }
    const blocker = paymentBlocker(row, new Date());
    if (row.status !== "APPROVED" || blocker) {
      throw Errors.invalidTransition(blocker ?? "Only approved statements can be paid.");
    }
    const payouts = this.payments.bankPayouts(row.vendor.countryCode);
    const account = row.vendor.payoutAccount;
    if (!payouts || !account || account.mode !== payouts.mode) {
      throw Errors.invalidTransition("Local bank payments aren't set up for this supplier's country.");
    }
    const country = await this.prisma.country.findUniqueOrThrow({ where: { code: row.vendor.countryCode }, select: { currency: true } });
    return { row, payouts, destinationCurrency: country.currency };
  }

  private async priced(payouts: FlutterwavePayouts, row: DetailRow, destinationCurrency: string) {
    try {
      return row.currency === destinationCurrency
        ? { destinationMinor: Number(row.totalMinor), sourceMinor: Number(row.totalMinor) }
        : await payouts.quote(row.currency, Number(row.totalMinor), destinationCurrency);
    } catch {
      throw Errors.carrierFailed("We couldn't get an exchange rate from Flutterwave. Try again shortly.");
    }
  }
}
