import { Injectable } from "@nestjs/common";

import type { AuthPrincipal, RequestMeta } from "../../../../common/auth/auth-principal";
import { Errors } from "../../../../common/http/app-exception";
import { PrismaService } from "../../../../database/prisma.service";
import type { SupplierPayoutAccount } from "../../../../generated/prisma/client";
import { AuditService } from "../../../../infrastructure/audit/audit.service";
import { FieldEncryptionService } from "../../../../infrastructure/crypto/field-encryption.service";
import { SecretHasherService } from "../../../../infrastructure/crypto/secret-hasher.service";
import {
  SUPPLIER_BANK_HOLD_DAYS,
  type SupplierPayoutAccountInput,
  type SupplierPayoutAccountView,
  type SupplierPayoutCurrency,
  type SupplierPayoutMethod,
  type SupplierPayoutMethodInput,
  type SupplierSettlementView,
} from "../../../../shared";
import { PaymentAccountsService } from "../../../finance/payments/payment-accounts.service";
import { WalletAlertsService } from "../../../finance/wallets/wallet-alerts.service";
import { vendorIdOf } from "../../../onboarding/scope";
import { WholesaleEmails } from "../wholesale-emails";
import { localBankSummary } from "./local-bank";

const DAY_MS = 86_400_000;

const accountContext = (vendorId: string) => `supplier_payout_account:${vendorId}`;

export function payoutAccountView(row: SupplierPayoutAccount): SupplierPayoutAccountView {
  return {
    accountName: row.accountName,
    bankName: row.bankName,
    bankAddress: row.bankAddress,
    swiftCode: row.swiftCode,
    accountLast4: row.accountLast4,
    currency: row.currency as SupplierPayoutCurrency,
    holdUntil: row.holdUntil.toISOString(),
    changedAt: row.changedAt.toISOString(),
  };
}

@Injectable()
export class SupplierPayoutAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: FieldEncryptionService,
    private readonly hasher: SecretHasherService,
    private readonly owners: WalletAlertsService,
    private readonly audit: AuditService,
    private readonly payments: PaymentAccountsService,
  ) {}

  async view(vendorId: string): Promise<SupplierPayoutAccountView | null> {
    const row = await this.prisma.supplierPayoutAccount.findUnique({ where: { vendorId } });
    return row ? payoutAccountView(row) : null;
  }

  async method(vendorId: string): Promise<Pick<SupplierSettlementView, "payoutMethod" | "localBankAvailable" | "localBankSummary">> {
    const vendor = await this.prisma.vendor.findUniqueOrThrow({ where: { id: vendorId }, select: { countryCode: true, supplierPayoutMethod: true, payoutAccount: true } });
    const available = this.payments.bankPayouts(vendor.countryCode) !== null;
    return { payoutMethod: available ? (vendor.supplierPayoutMethod as SupplierPayoutMethod) : "SWIFT", localBankAvailable: available, localBankSummary: localBankSummary(vendor.payoutAccount) };
  }

  async setMethod(principal: AuthPrincipal, input: SupplierPayoutMethodInput, meta: RequestMeta): Promise<void> {
    const vendorId = vendorIdOf(principal);
    const vendor = await this.prisma.vendor.findUniqueOrThrow({ where: { id: vendorId }, select: { countryCode: true, supplierPayoutMethod: true } });
    if (input.method === "LOCAL_BANK" && !this.payments.bankPayouts(vendor.countryCode)) {
      throw Errors.invalidTransition("Payments to a local bank account aren't available in your country yet.");
    }
    if (vendor.supplierPayoutMethod === input.method) {
      return;
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.vendor.update({ where: { id: vendorId }, data: { supplierPayoutMethod: input.method } });
      await this.audit.record(
        {
          actor: { userId: principal.userId, role: principal.role },
          action: "supplier.payout_method_changed",
          resourceType: "vendor",
          resourceId: vendorId,
          vendorId,
          before: { method: vendor.supplierPayoutMethod },
          after: { method: input.method },
          meta,
        },
        tx,
      );
    });
  }

  async set(principal: AuthPrincipal, input: SupplierPayoutAccountInput, meta: RequestMeta): Promise<SupplierPayoutAccountView> {
    const vendorId = vendorIdOf(principal);
    const fingerprint = this.hasher.keyedHash(`${input.swiftCode}:${input.accountNumber.toUpperCase()}`);
    const existing = await this.prisma.supplierPayoutAccount.findUnique({ where: { vendorId } });
    const bankChanged = existing?.fingerprint !== fingerprint;
    const now = new Date();
    const values = {
      accountName: input.accountName,
      bankName: input.bankName,
      bankAddress: input.bankAddress,
      swiftCode: input.swiftCode,
      accountNumberEncrypted: this.encryption.encrypt(input.accountNumber, accountContext(vendorId)),
      accountLast4: input.accountNumber.slice(-4),
      currency: input.currency,
      fingerprint,
      ...(bankChanged || existing?.accountName !== input.accountName ? { holdUntil: new Date(now.getTime() + SUPPLIER_BANK_HOLD_DAYS * DAY_MS), changedAt: now } : {}),
    };
    const row = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.supplierPayoutAccount.upsert({
        where: { vendorId },
        create: { vendorId, holdUntil: new Date(now.getTime() + SUPPLIER_BANK_HOLD_DAYS * DAY_MS), ...values },
        update: values,
      });
      await this.audit.record(
        {
          actor: { userId: principal.userId, role: principal.role },
          action: existing ? "supplier.bank_changed" : "supplier.bank_added",
          resourceType: "vendor",
          resourceId: vendorId,
          vendorId,
          before: existing ? { bank: existing.bankName, last4: existing.accountLast4, currency: existing.currency } : undefined,
          after: { bank: saved.bankName, last4: saved.accountLast4, currency: saved.currency, holdUntil: saved.holdUntil.toISOString() },
          meta,
        },
        tx,
      );
      return saved;
    });
    const summary = `${row.bankName} account ending ${row.accountLast4}`;
    const holdUntil = row.holdUntil.toISOString().slice(0, 10);
    await this.owners.notifyOwner(vendorId, (to, webUrl) => WholesaleEmails.supplierBankChanged(to, summary, holdUntil, webUrl), "/purchase-orders").catch(() => undefined);
    return payoutAccountView(row);
  }

  async reveal(principal: AuthPrincipal, vendorId: string, meta: RequestMeta): Promise<{ accountNumber: string }> {
    const row = await this.prisma.supplierPayoutAccount.findUnique({ where: { vendorId } });
    if (!row) {
      throw Errors.notFound("This supplier hasn't added bank details yet.");
    }
    await this.audit.record({ actor: { userId: principal.userId, role: principal.role }, action: "supplier.bank_revealed", resourceType: "vendor", resourceId: vendorId, vendorId, meta });
    return { accountNumber: this.encryption.decrypt(row.accountNumberEncrypted, accountContext(vendorId)) };
  }
}
