import { Injectable } from "@nestjs/common";

import { AppException, Errors } from "../../../common/http/app-exception";
import { PrismaService } from "../../../database/prisma.service";
import type { Storefront, Warehouse } from "../../../generated/prisma/client";
import { type CountryConfig, type FeeSchedule, goodsTotal, prefixProblems, type QuoteInput, recipientProblems, type SellerOfRecord, storefrontRates, type TaxRules } from "../../../shared";
import { FeeSchedulesService } from "../../finance/fees/fee-schedules.service";
import { VendorStandingService } from "../../onboarding/vendor-standing.service";
import { WarehouseChooserService } from "../../orders/core/warehouse-chooser.service";
import { WholesaleCountriesService } from "../../stock/wholesale/wholesale-countries.service";
import { type DeliveryOption, DeliveryQuotesService, type QuoteLine } from "./delivery-quotes.service";
import { DiscountsService } from "./discounts.service";
import { WholesaleOffersService } from "./wholesale-offers.service";

const ALL_TO_POSYGO_BPS = 10_000;

export type PricedLine = QuoteLine & { unitPriceMinor: number };

export interface PreparedCheckout {
  store: Storefront;
  sellerOfRecord: SellerOfRecord;
  countryCode: string;
  currency: string;
  tax: TaxRules;
  commissionBps: number;
  minimumHoldHours: number;
  schedule: FeeSchedule;
  lines: PricedLine[];
  warehouse: Warehouse;
  goodsMinor: number;
  discount: { id: string; minor: number } | null;
  discountProblem: string | null;
  options: DeliveryOption[];
}

@Injectable()
export class CheckoutPreparationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly standing: VendorStandingService,
    private readonly chooser: WarehouseChooserService,
    private readonly fees: FeeSchedulesService,
    private readonly delivery: DeliveryQuotesService,
    private readonly discounts: DiscountsService,
    private readonly wholesale: WholesaleCountriesService,
    private readonly offers: WholesaleOffersService,
  ) {}

  async prepare(slug: string, input: QuoteInput): Promise<PreparedCheckout> {
    const store = await this.prisma.storefront.findFirst({ where: { slug, vendor: { status: "ACTIVE" } }, include: { vendor: { include: { country: true } } } });
    if (!store) {
      throw Errors.notFound();
    }
    if (await this.wholesale.isWholesale(input.shipTo.countryCode)) {
      return this.prepareWholesale(store, input);
    }
    if (store.status !== "LIVE") {
      throw Errors.notFound();
    }
    await this.standing.assertVendorCanTrade(store.vendorId).catch((error: unknown) => {
      throw error instanceof AppException ? Errors.notFound() : error;
    });
    const products = await this.prisma.product.findMany({ where: { vendorId: store.vendorId, id: { in: input.items.map((item) => item.productId) }, listed: true, status: "ACTIVE" } });
    if (products.length !== input.items.length) {
      throw Errors.validation({ items: ["Some items in your basket are no longer for sale. Remove them and try again"] });
    }
    const byId = new Map(products.map((product) => [product.id, product]));
    const lines = input.items.map((item) => {
      const product = byId.get(item.productId)!;
      return { product, quantity: item.quantity, unitPriceMinor: product.retailPriceMinor ?? 0 };
    });
    const choice = await this.chooser.choose(store.vendorId, store.vendor.countryCode, new Map(lines.map((line) => [line.product.id, line.quantity])));
    if (!choice.warehouse) {
      throw Errors.validation({ items: [`Not enough left of ${choice.shortProductIds.map((id) => byId.get(id)?.name ?? "an item").join(", ")}`] });
    }
    this.assertDeliverable(store.vendor.countryCode, store.vendor.country.config as unknown as CountryConfig, input);
    const active = await this.fees.active(choice.warehouse.countryCode);
    const rates = storefrontRates(active.schedule);
    const goodsMinor = goodsTotal(lines);
    const discount = input.discountCode ? await this.discounts.quote(store.vendorId, input.discountCode, goodsMinor) : null;
    const config = store.vendor.country.config as unknown as CountryConfig;
    return {
      store,
      sellerOfRecord: "VENDOR",
      countryCode: store.vendor.countryCode,
      currency: store.vendor.country.currency,
      tax: config.tax,
      commissionBps: rates.commissionBps,
      minimumHoldHours: rates.minimumHoldHours,
      schedule: active.schedule,
      lines,
      warehouse: choice.warehouse,
      goodsMinor,
      discount: discount?.ok ? { id: discount.id, minor: discount.discountMinor } : null,
      discountProblem: discount && !discount.ok ? discount.problem : null,
      options: await this.delivery.options(choice.warehouse, input.shipTo, lines, store.vendor.country.currency, active.schedule),
    };
  }

  private async prepareWholesale(store: Storefront, input: QuoteInput): Promise<PreparedCheckout> {
    const countryCode = input.shipTo.countryCode;
    const country = await this.prisma.country.findUniqueOrThrow({ where: { code: countryCode } });
    const offers = await this.offers.offers(countryCode, { vendorIds: [store.vendorId], productIds: input.items.map((item) => item.productId) });
    if (offers.length !== input.items.length) {
      throw Errors.validation({ items: ["Some items in your basket are no longer for sale. Remove them and try again"] });
    }
    const byId = new Map(offers.map((offer) => [offer.product.id, offer]));
    const lines = input.items.map((item) => ({ product: byId.get(item.productId)!.product, quantity: item.quantity, unitPriceMinor: byId.get(item.productId)!.sellingMinor }));
    const choice = await this.chooser.choose(store.vendorId, countryCode, new Map(lines.map((line) => [line.product.id, line.quantity])), undefined, "POSYGO");
    if (!choice.warehouse) {
      throw Errors.validation({ items: [`Not enough left of ${choice.shortProductIds.map((id) => byId.get(id)?.product.name ?? "an item").join(", ")}`] });
    }
    const config = country.config as unknown as CountryConfig;
    this.assertDeliverable(countryCode, config, input);
    const active = await this.fees.active(countryCode);
    return {
      store,
      sellerOfRecord: "POSYGO",
      countryCode,
      currency: country.currency,
      tax: config.tax,
      commissionBps: ALL_TO_POSYGO_BPS,
      minimumHoldHours: storefrontRates(active.schedule).minimumHoldHours,
      schedule: active.schedule,
      lines,
      warehouse: choice.warehouse,
      goodsMinor: goodsTotal(lines),
      discount: null,
      discountProblem: input.discountCode ? "Discount codes can't be used on this order" : null,
      options: await this.delivery.options(choice.warehouse, input.shipTo, lines, country.currency, active.schedule),
    };
  }

  private assertDeliverable(countryCode: string, config: CountryConfig, input: QuoteInput): void {
    if (input.shipTo.countryCode !== countryCode) {
      throw Errors.validation({ "shipTo.countryCode": ["This store only delivers within its own country"] });
    }
    const problems = prefixProblems(recipientProblems(input.shipTo, config.address), "shipTo");
    if (Object.keys(problems).length > 0) {
      throw Errors.validation(problems);
    }
  }
}
