import { Injectable } from "@nestjs/common";

import type { AuthPrincipal, RequestMeta } from "../../../common/auth/auth-principal";
import type { SellerCountry } from "../../../common/auth/selected-country";
import { Errors } from "../../../common/http/app-exception";
import { PrismaService } from "../../../database/prisma.service";
import type { Prisma } from "../../../generated/prisma/client";
import { AuditService } from "../../../infrastructure/audit/audit.service";
import {
  type ApproveProductPriceInput,
  isBlockedCategory,
  type ProductCountryPriceInput,
  type ProductCountryPriceView,
  type ProductPriceStatus,
  type ReturnWindowDays,
  type ShipReadiness,
  type StockOfferInput,
  type WholesaleReasonInput,
} from "../../../shared";
import { StaffAlertsService } from "../../notifications/staff-alerts.service";
import { vendorIdOf } from "../../onboarding/scope";
import { ensureBrandPage } from "./brand-page";
import { WholesaleCountriesService } from "./wholesale-countries.service";

const PRICE_INCLUDE = { product: { select: { code: true, name: true, category: true } }, vendor: { select: { businessName: true } } } satisfies Prisma.ProductCountryPriceInclude;
type PriceRow = Prisma.ProductCountryPriceGetPayload<{ include: typeof PRICE_INCLUDE }>;

const REVIEW_LIMIT = 200;

export function priceStatus(row: { approvedAt: Date | null; rejectedReason: string | null }): ProductPriceStatus {
  if (row.approvedAt) {
    return "APPROVED";
  }
  return row.rejectedReason ? "REJECTED" : "PENDING";
}

function statusFilter(status: ProductPriceStatus): Prisma.ProductCountryPriceWhereInput {
  if (status === "APPROVED") {
    return { approvedAt: { not: null } };
  }
  return status === "REJECTED" ? { approvedAt: null, rejectedReason: { not: null } } : { approvedAt: null, rejectedReason: null };
}

function toView(row: PriceRow): ProductCountryPriceView {
  return {
    productId: row.productId,
    productCode: row.product.code,
    productName: row.product.name,
    category: row.product.category,
    vendorId: row.vendorId,
    vendorName: row.vendor.businessName,
    countryCode: row.countryCode,
    currency: row.currency,
    wholesaleMinor: row.wholesaleMinor,
    rrpMinor: row.rrpMinor,
    sellingMinor: row.sellingMinor,
    commodityCode: row.commodityCode,
    status: priceStatus(row),
    rejectedReason: row.rejectedReason,
    updatedAt: row.updatedAt.toISOString(),
    unitsAvailable: row.unitsAvailable,
    minimumOrderUnits: row.minimumOrderUnits,
    shipReadiness: row.shipReadiness as ShipReadiness,
    returnWindowDays: row.returnWindowDays as ReturnWindowDays,
    hygieneSealed: row.hygieneSealed,
    offerUpdatedAt: row.offerUpdatedAt?.toISOString() ?? null,
  };
}

function offerColumns(input: StockOfferInput) {
  return {
    unitsAvailable: input.unitsAvailable,
    minimumOrderUnits: input.minimumOrderUnits,
    shipReadiness: input.shipReadiness,
    returnWindowDays: input.returnWindowDays,
    hygieneSealed: input.hygieneSealed,
    offerUpdatedAt: new Date(),
  };
}

@Injectable()
export class ProductPricesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly countries: WholesaleCountriesService,
    private readonly audit: AuditService,
    private readonly staffAlerts: StaffAlertsService,
  ) {}

  async listForVendor(country: SellerCountry): Promise<ProductCountryPriceView[]> {
    const rows = await this.prisma.productCountryPrice.findMany({ where: { vendorId: country.vendorId, countryCode: country.countryCode }, include: PRICE_INCLUDE, orderBy: { updatedAt: "desc" } });
    return rows.map(toView);
  }

  async setForVendor(principal: AuthPrincipal, country: SellerCountry, productId: string, input: ProductCountryPriceInput, meta: RequestMeta): Promise<ProductCountryPriceView> {
    const vendorId = vendorIdOf(principal);
    const wholesale = await this.countries.requireFor(vendorId, country.countryCode);
    const product = await this.prisma.product.findFirst({ where: { id: productId, vendorId, status: "ACTIVE" }, select: { id: true } });
    if (!product) {
      throw Errors.notFound("Product not found.");
    }
    if (isBlockedCategory(wholesale.settings, input.category)) {
      throw Errors.validation({ category: [`We don't accept ${input.category} in this country yet.`] });
    }
    const values = {
      wholesaleMinor: input.wholesaleMinor,
      rrpMinor: input.rrpMinor,
      commodityCode: input.commodityCode,
      currency: wholesale.currency,
      sellingMinor: null,
      approvedAt: null,
      approvedBy: null,
      rejectedReason: null,
      ...offerColumns(input),
    };
    const row = await this.prisma.$transaction(async (tx) => {
      await tx.product.update({ where: { id: productId }, data: { category: input.category } });
      const saved = await tx.productCountryPrice.upsert({
        where: { productId_countryCode: { productId, countryCode: wholesale.code } },
        create: { productId, countryCode: wholesale.code, vendorId, ...values },
        update: values,
        include: PRICE_INCLUDE,
      });
      await this.record(tx, principal, saved, "wholesale.price_submitted", meta);
      return saved;
    });
    await this.staffAlerts.raise("wholesalePrices", { countryCode: wholesale.code, title: "Wholesale price to review", body: `${row.vendor.businessName} sent a price for ${row.product.name}.` });
    return toView(row);
  }

  async setOfferForVendor(principal: AuthPrincipal, country: SellerCountry, productId: string, input: StockOfferInput, meta: RequestMeta): Promise<ProductCountryPriceView> {
    const vendorId = vendorIdOf(principal);
    const row = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.productCountryPrice.findFirst({ where: { productId, countryCode: country.countryCode, vendorId }, select: { productId: true } });
      if (!existing) {
        throw Errors.notFound("Send a wholesale price for this product first.");
      }
      const saved = await tx.productCountryPrice.update({ where: { productId_countryCode: { productId, countryCode: country.countryCode } }, data: offerColumns(input), include: PRICE_INCLUDE });
      await this.record(tx, principal, saved, "wholesale.offer_updated", meta);
      return saved;
    });
    return toView(row);
  }

  async listForReview(countryCode: string | undefined, status: ProductPriceStatus): Promise<ProductCountryPriceView[]> {
    const rows = await this.prisma.productCountryPrice.findMany({
      where: { ...(countryCode ? { countryCode } : {}), ...statusFilter(status) },
      include: PRICE_INCLUDE,
      orderBy: { updatedAt: "asc" },
      take: REVIEW_LIMIT,
    });
    return rows.map(toView);
  }

  approve(principal: AuthPrincipal, productId: string, countryCode: string, input: ApproveProductPriceInput, meta: RequestMeta): Promise<ProductCountryPriceView> {
    return this.decide(
      principal,
      productId,
      countryCode,
      { sellingMinor: input.sellingMinor, approvedAt: new Date(), approvedBy: principal.userId, rejectedReason: null },
      "wholesale.price_approved",
      meta,
    );
  }

  reject(principal: AuthPrincipal, productId: string, countryCode: string, input: WholesaleReasonInput, meta: RequestMeta): Promise<ProductCountryPriceView> {
    return this.decide(principal, productId, countryCode, { sellingMinor: null, approvedAt: null, approvedBy: null, rejectedReason: input.reason }, "wholesale.price_rejected", meta);
  }

  private async decide(
    principal: AuthPrincipal,
    productId: string,
    countryCode: string,
    changes: Prisma.ProductCountryPriceUncheckedUpdateInput,
    action: string,
    meta: RequestMeta,
  ): Promise<ProductCountryPriceView> {
    const row = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.productCountryPrice.findUnique({ where: { productId_countryCode: { productId, countryCode } } });
      if (!existing) {
        throw Errors.notFound("Price not found.");
      }
      const updated = await tx.productCountryPrice.update({ where: { productId_countryCode: { productId, countryCode } }, data: changes, include: PRICE_INCLUDE });
      if (updated.approvedAt) {
        await ensureBrandPage(tx, updated.vendorId);
      }
      await this.record(tx, principal, updated, action, meta);
      return updated;
    });
    return toView(row);
  }

  private record(tx: Prisma.TransactionClient, principal: AuthPrincipal, row: PriceRow, action: string, meta: RequestMeta): Promise<void> {
    return this.audit.record(
      {
        actor: { userId: principal.userId, role: principal.role },
        action,
        resourceType: "product",
        resourceId: row.productId,
        vendorId: row.vendorId,
        countryCode: row.countryCode,
        after: {
          wholesaleMinor: row.wholesaleMinor,
          rrpMinor: row.rrpMinor,
          sellingMinor: row.sellingMinor,
          status: priceStatus(row),
          reason: row.rejectedReason,
          unitsAvailable: row.unitsAvailable,
          minimumOrderUnits: row.minimumOrderUnits,
          shipReadiness: row.shipReadiness,
          returnWindowDays: row.returnWindowDays,
          hygieneSealed: row.hygieneSealed,
        },
        meta,
      },
      tx,
    );
  }
}
