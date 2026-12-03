import { Inject, Injectable } from "@nestjs/common";

import type { AuthPrincipal, RequestMeta } from "../../../common/auth/auth-principal";
import { Errors } from "../../../common/http/app-exception";
import { APP_CONFIG } from "../../../config/config.module";
import type { AppConfig } from "../../../config/config.schema";
import { PrismaService } from "../../../database/prisma.service";
import { AuditService } from "../../../infrastructure/audit/audit.service";
import { FieldEncryptionService } from "../../../infrastructure/crypto/field-encryption.service";
import { SecretHasherService } from "../../../infrastructure/crypto/secret-hasher.service";
import type { PayoutBankAccountInput, PayoutBankView, PayoutRail } from "../../../shared";
import type { FlutterwavePayouts } from "../../finance/payments/flutterwave/flutterwave-payouts";
import { PaymentAccountsService } from "../../finance/payments/payment-accounts.service";
import { WalletAlertsService } from "../../finance/wallets/wallet-alerts.service";
import { vendorIdOf } from "../../onboarding/scope";
import { CommerceEmails } from "../commerce-emails";

const BANK_LIST_TTL_MS = 12 * 60 * 60 * 1000;

export const BANK_PAYOUT_PROVIDER = "FLUTTERWAVE";

export function bankAccountContext(vendorId: string): string {
  return `vendor_payout_account:${vendorId}`;
}

@Injectable()
export class VendorBankPayoutService {
  private readonly bankLists = new Map<string, { banks: PayoutBankView[]; expiresAt: number }>();

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly prisma: PrismaService,
    private readonly payments: PaymentAccountsService,
    private readonly encryption: FieldEncryptionService,
    private readonly hasher: SecretHasherService,
    private readonly owners: WalletAlertsService,
    private readonly audit: AuditService,
  ) {}

  rail(countryCode: string): PayoutRail {
    return this.payments.bankPayouts(countryCode) ? "BANK" : "STRIPE";
  }

  async banks(principal: AuthPrincipal): Promise<PayoutBankView[]> {
    const countryCode = await this.countryOf(vendorIdOf(principal));
    return this.bankList(countryCode, this.require(countryCode));
  }

  async save(principal: AuthPrincipal, input: PayoutBankAccountInput, meta: RequestMeta): Promise<void> {
    const vendorId = vendorIdOf(principal);
    const countryCode = await this.countryOf(vendorId);
    const payouts = this.require(countryCode);
    const bank = (await this.bankList(countryCode, payouts)).find((candidate) => candidate.code === input.bankCode);
    if (!bank) {
      throw Errors.validation({ bankCode: ["Choose your bank from the list"] });
    }
    const accountName = await this.accountName(payouts, countryCode, input);
    const fingerprint = this.hasher.keyedHash(`${input.bankCode}:${input.accountNumber}`);
    const existing = await this.prisma.vendorPayoutAccount.findUnique({ where: { vendorId } });
    const changed = Boolean(existing) && (existing?.bankFingerprint !== fingerprint || existing?.accountName !== accountName);
    const bankSummary = `${bank.name} ••••${input.accountNumber.slice(-4)}`;
    const values = {
      provider: BANK_PAYOUT_PROVIDER,
      providerAccountId: `vendor:${vendorId}`,
      mode: payouts.mode,
      status: "ACTIVE" as const,
      bankSummary,
      bankFingerprint: fingerprint,
      bankCode: bank.code,
      bankName: bank.name,
      accountName,
      accountNumberEncrypted: this.encryption.encrypt(input.accountNumber, bankAccountContext(vendorId)),
      detailsChangedAt: changed ? new Date() : (existing?.detailsChangedAt ?? null),
    };
    await this.prisma.$transaction(async (tx) => {
      await tx.vendorPayoutAccount.upsert({ where: { vendorId }, create: { vendorId, ...values }, update: values });
      await this.audit.record(
        {
          actor: { userId: principal.userId, role: principal.role },
          action: existing ? "storefront.payout_bank_changed" : "storefront.payout_bank_added",
          resourceType: "vendor",
          resourceId: vendorId,
          vendorId,
          before: existing ? { bankSummary: existing.bankSummary } : undefined,
          after: { bankSummary },
          meta,
        },
        tx,
      );
    });
    if (changed) {
      await this.owners.notifyOwner(vendorId, (to) => CommerceEmails.payoutBankChanged(to, bankSummary, this.config.WEB_PUBLIC_URL), "/storefront").catch(() => undefined);
    }
  }

  private async accountName(payouts: FlutterwavePayouts, countryCode: string, input: PayoutBankAccountInput): Promise<string> {
    let checked: string | null;
    try {
      checked = await payouts.accountName(countryCode, input.bankCode, input.accountNumber);
    } catch {
      throw Errors.validation({ accountNumber: ["We couldn't find this account at that bank. Check the number and the bank."] });
    }
    const name = checked ?? input.accountName?.trim();
    if (!name || name.length < 2) {
      throw Errors.validation({ accountName: ["Enter the name on the account"] });
    }
    return name;
  }

  private async bankList(countryCode: string, payouts: FlutterwavePayouts): Promise<PayoutBankView[]> {
    const cached = this.bankLists.get(countryCode);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.banks;
    }
    const banks = await payouts.banks(countryCode).catch(() => {
      throw Errors.carrierFailed("We couldn't load the list of banks. Try again shortly.");
    });
    this.bankLists.set(countryCode, { banks, expiresAt: Date.now() + BANK_LIST_TTL_MS });
    return banks;
  }

  private require(countryCode: string): FlutterwavePayouts {
    const payouts = this.payments.bankPayouts(countryCode);
    if (!payouts) {
      throw Errors.invalidTransition("Bank payouts aren't available in your country. Connect your account with Stripe instead.");
    }
    return payouts;
  }

  private async countryOf(vendorId: string): Promise<string> {
    const vendor = await this.prisma.vendor.findUniqueOrThrow({ where: { id: vendorId }, select: { countryCode: true } });
    return vendor.countryCode;
  }
}
