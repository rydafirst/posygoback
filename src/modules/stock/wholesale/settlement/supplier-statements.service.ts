import { Injectable } from "@nestjs/common";

import type { AuthPrincipal, RequestMeta } from "../../../../common/auth/auth-principal";
import { Errors } from "../../../../common/http/app-exception";
import { lockRow, PrismaService } from "../../../../database/prisma.service";
import type { Prisma } from "../../../../generated/prisma/client";
import { AuditService } from "../../../../infrastructure/audit/audit.service";
import {
  Money,
  type RecordSupplierPaymentInput,
  type SupplierStatementDetailView,
  type SupplierStatementStatus,
  type SupplierPayoutMethod,
  type SupplierStatementSummaryView,
} from "../../../../shared";
import { WalletAlertsService } from "../../../finance/wallets/wallet-alerts.service";
import { StaffAlertsService } from "../../../notifications/staff-alerts.service";
import { vendorIdOf } from "../../../onboarding/scope";
import { randomCode } from "../../inbound/references";
import { WholesaleCountriesService } from "../wholesale-countries.service";
import { WholesaleEmails } from "../wholesale-emails";
import { localBankBlocker, localBankSummary } from "./local-bank";
import { payoutAccountView } from "./supplier-payout-accounts.service";

const LIST_LIMIT = 200;

export const DETAIL_INCLUDE = {
  vendor: { select: { businessName: true, countryCode: true, supplierPayoutMethod: true, supplierPayoutAccount: true, payoutAccount: true } },
  entries: { orderBy: { createdAt: "asc" }, include: { storefrontOrder: { select: { reference: true } }, stockLot: { select: { code: true, product: { select: { name: true } } } } } },
} satisfies Prisma.SupplierStatementInclude;
export type DetailRow = Prisma.SupplierStatementGetPayload<{ include: typeof DETAIL_INCLUDE }>;
type SummaryRow = Prisma.SupplierStatementGetPayload<{ include: { vendor: { select: { businessName: true } } } }>;

export function startOfUtcMonth(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

function statementReference(countryCode: string, periodEnd: Date): string {
  const last = new Date(periodEnd.getTime() - 1);
  return `SS-${countryCode}-${last.getUTCFullYear()}${String(last.getUTCMonth() + 1).padStart(2, "0")}-${randomCode(4)}`;
}

export function toStatementSummary(row: SummaryRow): SupplierStatementSummaryView {
  return {
    id: row.id,
    reference: row.reference,
    vendorId: row.vendorId,
    vendorName: row.vendor.businessName,
    countryCode: row.countryCode,
    currency: row.currency,
    periodEnd: row.periodEnd.toISOString(),
    totalMinor: Number(row.totalMinor),
    status: row.status,
    approvedAt: row.approvedAt?.toISOString() ?? null,
    paidAt: row.paidAt?.toISOString() ?? null,
  };
}

export function paymentBlocker(row: DetailRow, now: Date): string | null {
  const account = row.vendor.supplierPayoutAccount;
  if (row.status !== "APPROVED") {
    return row.status === "DRAFT" ? "Approve the statement first." : null;
  }
  if (row.vendor.supplierPayoutMethod === "LOCAL_BANK") {
    return localBankBlocker(row.vendor.payoutAccount, now);
  }
  if (!account) {
    return "The supplier hasn't added bank details yet.";
  }
  return account.holdUntil > now ? `The bank details changed recently. Payment opens on ${account.holdUntil.toISOString().slice(0, 10)}.` : null;
}

function toDetail(row: DetailRow, includeAccount: boolean): SupplierStatementDetailView {
  const blocker = paymentBlocker(row, new Date());
  return {
    ...toStatementSummary(row),
    payoutMethod: row.vendor.supplierPayoutMethod as SupplierPayoutMethod,
    localBankSummary: localBankSummary(row.vendor.payoutAccount),
    paidAmountMinor: row.paidAmountMinor === null ? null : Number(row.paidAmountMinor),
    paidCurrency: row.paidCurrency,
    paymentRail: row.paymentRail,
    paymentReference: row.paymentReference,
    exportReference: row.exportReference,
    entries: row.entries.map((entry) => ({
      id: entry.id,
      type: entry.type,
      amountMinor: Number(entry.amountMinor),
      quantity: entry.quantity,
      productName: entry.stockLot?.product.name ?? null,
      reference: entry.storefrontOrder?.reference ?? entry.stockLot?.code ?? null,
      note: entry.note,
      createdAt: entry.createdAt.toISOString(),
    })),
    payoutAccount: includeAccount && row.vendor.supplierPayoutAccount ? payoutAccountView(row.vendor.supplierPayoutAccount) : null,
    payable: row.status === "APPROVED" && blocker === null,
    blocker,
  };
}

@Injectable()
export class SupplierStatementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly countries: WholesaleCountriesService,
    private readonly owners: WalletAlertsService,
    private readonly staffAlerts: StaffAlertsService,
    private readonly audit: AuditService,
  ) {}

  async closeMonth(now: Date = new Date()): Promise<number> {
    const periodEnd = startOfUtcMonth(now);
    const wholesaleCountries = await this.prisma.country.findMany({ where: { commercialModel: "WHOLESALE" }, select: { code: true } });
    let drafted = 0;
    for (const { code } of wholesaleCountries) {
      const wholesale = await this.countries.require(code);
      if (now.getUTCDate() < wholesale.settings.payoutDayOfMonth) {
        continue;
      }
      const groups = await this.prisma.supplierLedgerEntry.groupBy({
        by: ["vendorId", "currency"],
        where: { countryCode: code, statementId: null, createdAt: { lt: periodEnd } },
        _sum: { amountMinor: true },
      });
      for (const group of groups.filter((candidate) => (candidate._sum.amountMinor ?? 0n) > 0n)) {
        drafted += (await this.draft(group.vendorId, code, group.currency, periodEnd)) ? 1 : 0;
      }
    }
    if (drafted > 0) {
      await this.staffAlerts.raise("supplierStatements", { countryCode: null, title: "Supplier statements to approve", body: `${drafted} new supplier statements are ready for approval.` });
    }
    return drafted;
  }

  async listForAdmin(status?: SupplierStatementStatus): Promise<SupplierStatementSummaryView[]> {
    const rows = await this.prisma.supplierStatement.findMany({
      where: status ? { status } : {},
      include: { vendor: { select: { businessName: true } } },
      orderBy: { createdAt: "desc" },
      take: LIST_LIMIT,
    });
    return rows.map(toStatementSummary);
  }

  async detailForAdmin(id: string): Promise<SupplierStatementDetailView> {
    const row = await this.prisma.supplierStatement.findUnique({ where: { id }, include: DETAIL_INCLUDE });
    if (!row) {
      throw Errors.notFound();
    }
    return toDetail(row, true);
  }

  async listForVendor(vendorId: string, countryCode: string): Promise<SupplierStatementSummaryView[]> {
    const rows = await this.prisma.supplierStatement.findMany({
      where: { vendorId, countryCode, status: { in: ["APPROVED", "PAYING", "PAID"] } },
      include: { vendor: { select: { businessName: true } } },
      orderBy: { createdAt: "desc" },
      take: LIST_LIMIT,
    });
    return rows.map(toStatementSummary);
  }

  async detailForVendor(principal: AuthPrincipal, id: string): Promise<SupplierStatementDetailView> {
    const row = await this.prisma.supplierStatement.findFirst({ where: { id, vendorId: vendorIdOf(principal), status: { in: ["APPROVED", "PAYING", "PAID"] } }, include: DETAIL_INCLUDE });
    if (!row) {
      throw Errors.notFound();
    }
    return { ...toDetail(row, false), blocker: null };
  }

  async approve(principal: AuthPrincipal, id: string, meta: RequestMeta): Promise<SupplierStatementDetailView> {
    await this.prisma.$transaction(async (tx) => {
      const existing = (await lockRow(tx, "supplierStatements", id)) ? await tx.supplierStatement.findUnique({ where: { id } }) : null;
      if (!existing) {
        throw Errors.notFound();
      }
      if (existing.status !== "DRAFT") {
        throw Errors.invalidTransition("Only draft statements can be approved.");
      }
      await tx.supplierStatement.update({ where: { id }, data: { status: "APPROVED", approvedBy: principal.userId, approvedAt: new Date() } });
      await this.record(tx, principal, existing, "supplier.statement_approved", meta, { totalMinor: Number(existing.totalMinor) });
    });
    return this.detailForAdmin(id);
  }

  async recordPayment(principal: AuthPrincipal, id: string, input: RecordSupplierPaymentInput, meta: RequestMeta): Promise<SupplierStatementDetailView> {
    const paid = await this.prisma.$transaction(async (tx) => {
      const locked = await lockRow(tx, "supplierStatements", id);
      const existing = locked ? await tx.supplierStatement.findUnique({ where: { id }, include: DETAIL_INCLUDE }) : null;
      if (!existing) {
        throw Errors.notFound();
      }
      const blocker = paymentBlocker(existing, new Date());
      if (existing.status !== "APPROVED" || blocker) {
        throw Errors.invalidTransition(blocker ?? "Only approved statements can be paid.");
      }
      if (existing.approvedBy === principal.userId) {
        throw Errors.secondPersonRequired("Someone other than the approver must record the payment.");
      }
      await tx.supplierLedgerEntry.create({
        data: {
          vendorId: existing.vendorId,
          countryCode: existing.countryCode,
          currency: existing.currency,
          type: "PAYMENT",
          amountMinor: -existing.totalMinor,
          statementId: existing.id,
          idempotencyKey: `payment:${existing.id}`,
          note: `${input.rail} ${input.paymentReference}`,
          createdBy: principal.userId,
        },
      });
      await tx.supplierStatement.update({
        where: { id },
        data: {
          status: "PAID",
          paidBy: principal.userId,
          paidAt: new Date(),
          paymentRail: input.rail,
          paymentReference: input.paymentReference,
          exportReference: input.exportReference ?? null,
          accountFingerprint: existing.vendor.supplierPayoutMethod === "LOCAL_BANK" ? existing.vendor.payoutAccount?.bankFingerprint : existing.vendor.supplierPayoutAccount?.fingerprint,
        },
      });
      await this.record(tx, principal, existing, "supplier.statement_paid", meta, { rail: input.rail, paymentReference: input.paymentReference, exportReference: input.exportReference });
      return existing;
    });
    const total = Money.of(Number(paid.totalMinor), paid.currency).format("en-GB");
    await this.owners.notifyOwner(paid.vendorId, (to, webUrl) => WholesaleEmails.supplierPaid(to, paid.reference, total, webUrl), "/purchase-orders").catch(() => undefined);
    return this.detailForAdmin(id);
  }

  private async draft(vendorId: string, countryCode: string, currency: string, periodEnd: Date): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      await lockRow(tx, "vendors", vendorId);
      const entries = await tx.supplierLedgerEntry.findMany({ where: { vendorId, countryCode, currency, statementId: null, createdAt: { lt: periodEnd } }, select: { id: true, amountMinor: true } });
      const totalMinor = entries.reduce((total, entry) => total + entry.amountMinor, 0n);
      if (entries.length === 0 || totalMinor <= 0n) {
        return false;
      }
      const statement = await tx.supplierStatement.create({ data: { reference: statementReference(countryCode, periodEnd), vendorId, countryCode, currency, periodEnd, totalMinor } });
      await tx.supplierLedgerEntry.updateMany({ where: { id: { in: entries.map((entry) => entry.id) } }, data: { statementId: statement.id } });
      return true;
    });
  }

  private record(tx: Prisma.TransactionClient, principal: AuthPrincipal, row: { id: string; vendorId: string; countryCode: string }, action: string, meta: RequestMeta, after: unknown): Promise<void> {
    return this.audit.record(
      { actor: { userId: principal.userId, role: principal.role }, action, resourceType: "supplier_statement", resourceId: row.id, vendorId: row.vendorId, countryCode: row.countryCode, after, meta },
      tx,
    );
  }
}
