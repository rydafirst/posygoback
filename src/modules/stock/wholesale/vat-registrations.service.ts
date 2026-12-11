import { Injectable } from "@nestjs/common";

import type { AuthPrincipal, RequestMeta } from "../../../common/auth/auth-principal";
import type { SellerCountry } from "../../../common/auth/selected-country";
import { Errors } from "../../../common/http/app-exception";
import { type DatabaseClient, PrismaService } from "../../../database/prisma.service";
import type { Prisma } from "../../../generated/prisma/client";
import { AuditService } from "../../../infrastructure/audit/audit.service";
import type { DecideVatRegistrationInput, RequestVatRegistrationInput, VatRegistrationReviewView, VatRegistrationStatus, VatRegistrationView } from "../../../shared";
import { WalletAlertsService } from "../../finance/wallets/wallet-alerts.service";
import { StaffAlertsService } from "../../notifications/staff-alerts.service";
import { WholesaleCountriesService } from "./wholesale-countries.service";
import { WholesaleEmails } from "./wholesale-emails";

const VAT_KEY = "UK_VAT";
const RECHECK_AFTER_MS = 365 * 86_400_000;
const OPEN_PURCHASE_ORDERS = ["DRAFT", "SENT", "ACCEPTED"] as const;

type RegistrationRow = { vatRequestedAt: Date | null; vatVerifiedAt: Date | null; vatRejectedReason: string | null };

const REVIEW_INCLUDE = { vendor: { select: { businessName: true } }, requirements: { where: { key: VAT_KEY }, select: { value: true } } } satisfies Prisma.VendorCountryInclude;

type ReviewRow = Prisma.VendorCountryGetPayload<{ include: typeof REVIEW_INCLUDE }>;

function statusOf(row: RegistrationRow | null): VatRegistrationStatus {
  if (row?.vatVerifiedAt) {
    return "VERIFIED";
  }
  if (row?.vatRejectedReason) {
    return "REJECTED";
  }
  return row?.vatRequestedAt ? "PENDING" : "NONE";
}

function reviewView(row: ReviewRow, now: Date): VatRegistrationReviewView {
  return {
    vendorId: row.vendorId,
    vendorName: row.vendor.businessName,
    countryCode: row.countryCode,
    vatNumber: row.requirements[0]?.value ?? null,
    status: statusOf(row),
    requestedAt: row.vatRequestedAt!.toISOString(),
    verifiedAt: row.vatVerifiedAt?.toISOString() ?? null,
    recheckDue: row.vatVerifiedAt !== null && now.getTime() - row.vatVerifiedAt.getTime() > RECHECK_AFTER_MS,
    rejectedReason: row.vatRejectedReason,
  };
}

@Injectable()
export class VatRegistrationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly countries: WholesaleCountriesService,
    private readonly owners: WalletAlertsService,
    private readonly staffAlerts: StaffAlertsService,
    private readonly audit: AuditService,
  ) {}

  async view(vendorId: string, countryCode: string, client: DatabaseClient = this.prisma): Promise<VatRegistrationView> {
    const where = { vendorId_countryCode: { vendorId, countryCode } };
    const [row, vat] = await Promise.all([
      client.vendorCountry.findUnique({ where, select: { vatRequestedAt: true, vatVerifiedAt: true, vatRejectedReason: true } }),
      client.vendorCountryRequirement.findUnique({ where: { vendorId_countryCode_key: { vendorId, countryCode, key: VAT_KEY } }, select: { value: true } }),
    ]);
    const status = statusOf(row);
    return { status, vatNumber: status === "NONE" ? null : (vat?.value ?? null), rejectedReason: row?.vatRejectedReason ?? null };
  }

  async request(principal: AuthPrincipal, country: SellerCountry, input: RequestVatRegistrationInput, meta: RequestMeta): Promise<void> {
    const wholesale = await this.countries.find(country.countryCode);
    if (!wholesale?.settings.registeredSellersMayFulfil) {
      throw Errors.invalidTransition("Posygo isn't taking VAT-registered sellers in this country yet.");
    }
    const vatNumber = input.vatNumber.startsWith("GB") ? input.vatNumber : `GB${input.vatNumber}`;
    const vendor = await this.prisma.$transaction(async (tx) => {
      const current = await this.view(country.vendorId, country.countryCode, tx);
      if (current.status === "PENDING" || current.status === "VERIFIED") {
        throw Errors.invalidTransition(current.status === "PENDING" ? "We're already checking your VAT number." : "Your VAT number is already verified.");
      }
      await this.assertNoWholesaleTies(tx, country);
      await tx.vendorCountryRequirement.upsert({
        where: { vendorId_countryCode_key: { vendorId: country.vendorId, countryCode: country.countryCode, key: VAT_KEY } },
        create: { vendorId: country.vendorId, countryCode: country.countryCode, key: VAT_KEY, value: vatNumber, notRequired: false, updatedBy: principal.userId },
        update: { value: vatNumber, notRequired: false, updatedBy: principal.userId },
      });
      await tx.vendorCountry.update({
        where: { vendorId_countryCode: { vendorId: country.vendorId, countryCode: country.countryCode } },
        data: { vatRequestedAt: new Date(), vatRejectedReason: null },
      });
      await this.audit.record(
        {
          actor: { userId: principal.userId, role: principal.role },
          action: "vendor.vat_registration_requested",
          resourceType: "vendor",
          resourceId: country.vendorId,
          vendorId: country.vendorId,
          countryCode: country.countryCode,
          after: { vatNumber },
          meta,
        },
        tx,
      );
      return tx.vendor.findUniqueOrThrow({ where: { id: country.vendorId }, select: { businessName: true } });
    });
    await this.staffAlerts.raise("vatRegistrations", {
      countryCode: country.countryCode,
      title: `${vendor.businessName} says they're registered for VAT`,
      body: `Check ${vatNumber} on GOV.UK, then approve or reject it in Wholesale.`,
    });
  }

  async listForAdmin(): Promise<VatRegistrationReviewView[]> {
    const rows = await this.prisma.vendorCountry.findMany({ where: { vatRequestedAt: { not: null } }, include: REVIEW_INCLUDE, orderBy: { vatRequestedAt: "desc" }, take: 200 });
    const now = new Date();
    const order: Record<VatRegistrationStatus, number> = { PENDING: 0, VERIFIED: 1, REJECTED: 2, NONE: 3 };
    return rows.map((row) => reviewView(row, now)).sort((a, b) => order[a.status] - order[b.status] || Number(b.recheckDue) - Number(a.recheckDue));
  }

  async decide(principal: AuthPrincipal, vendorId: string, countryCode: string, input: DecideVatRegistrationInput, meta: RequestMeta): Promise<VatRegistrationReviewView> {
    const where = { vendorId_countryCode: { vendorId, countryCode } };
    const row = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.vendorCountry.findUnique({ where, select: { vatRequestedAt: true, vatVerifiedAt: true, vatRejectedReason: true } });
      const status = statusOf(existing);
      const allowed = input.approve ? status === "PENDING" || status === "VERIFIED" : status === "PENDING";
      if (!allowed) {
        throw Errors.invalidTransition(input.approve ? "There's no VAT number waiting to be checked." : "Only a VAT number waiting to be checked can be rejected.");
      }
      const updated = await tx.vendorCountry.update({
        where,
        data: input.approve ? { vatVerifiedAt: new Date(), vatVerifiedBy: principal.userId, vatRejectedReason: null } : { vatRejectedReason: input.reason!, vatVerifiedAt: null, vatVerifiedBy: null },
        include: REVIEW_INCLUDE,
      });
      await this.audit.record(
        {
          actor: { userId: principal.userId, role: principal.role },
          action: input.approve ? (status === "VERIFIED" ? "vendor.vat_registration_rechecked" : "vendor.vat_registration_verified") : "vendor.vat_registration_rejected",
          resourceType: "vendor",
          resourceId: vendorId,
          vendorId,
          countryCode,
          after: { vatNumber: updated.requirements[0]?.value ?? null, reason: input.reason ?? null },
          meta,
        },
        tx,
      );
      return { updated, firstDecision: status === "PENDING" };
    });
    if (row.firstDecision) {
      await this.owners.notifyOwner(vendorId, (to, webUrl) => WholesaleEmails.vatRegistrationDecided(to, input.approve, input.reason ?? null, webUrl), "/purchase-orders").catch(() => undefined);
    }
    return reviewView(row.updated, new Date());
  }

  private async assertNoWholesaleTies(tx: Prisma.TransactionClient, country: SellerCountry): Promise<void> {
    const [openOrders, ownedStock] = await Promise.all([
      tx.purchaseOrder.count({ where: { vendorId: country.vendorId, countryCode: country.countryCode, status: { in: [...OPEN_PURCHASE_ORDERS] } } }),
      tx.stockLot.count({
        where: {
          vendorId: country.vendorId,
          owner: "POSYGO",
          settledAt: null,
          warehouse: { countryCode: country.countryCode },
          OR: [{ quantityAvailable: { gt: 0 } }, { quantityReserved: { gt: 0 } }],
        },
      }),
    ]);
    if (openOrders > 0 || ownedStock > 0) {
      throw Errors.invalidTransition("Finish your open purchase orders, and wait until the stock Posygo bought from you has sold or been settled, before switching.");
    }
  }
}
