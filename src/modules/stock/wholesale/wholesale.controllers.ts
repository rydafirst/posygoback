import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put, Query } from "@nestjs/common";
import { z } from "zod";

import type { AuthPrincipal, RequestMeta } from "../../../common/auth/auth-principal";
import { CurrentPrincipal, Meta, RequirePermission } from "../../../common/auth/decorators";
import { type SellerCountry, SelectedCountry } from "../../../common/auth/selected-country";
import { ZodValidationPipe } from "../../../common/http/zod-validation.pipe";
import {
  type AcceptAgreementInput,
  acceptAgreementSchema,
  type ApproveProductPriceInput,
  approveProductPriceSchema,
  type CreatePurchaseOrderInput,
  createPurchaseOrderSchema,
  type DecideVatRegistrationInput,
  decideVatRegistrationSchema,
  isoCountryCode,
  PRODUCT_PRICE_STATUSES,
  type ProductCountryPriceInput,
  productCountryPriceSchema,
  PURCHASE_ORDER_STATUSES,
  type PurchaseOrderActionInput,
  type StockOfferInput,
  stockOfferSchema,
  purchaseOrderActionSchema,
  type RequestVatRegistrationInput,
  requestVatRegistrationSchema,
  type WholesaleReasonInput,
  wholesaleReasonSchema,
} from "../../../shared";
import { ProductPricesService } from "./product-prices.service";
import { type PurchaseOrderFilter, PurchaseOrdersService } from "./purchase-orders.service";
import { SupplyAgreementService } from "./supply-agreement.service";
import { VatRegistrationsService } from "./vat-registrations.service";

const uuid = new ParseUUIDPipe({ version: "4" });
const countryParam = new ZodValidationPipe(isoCountryCode);
const priceReviewQuery = new ZodValidationPipe(z.object({ country: isoCountryCode.optional(), status: z.enum(PRODUCT_PRICE_STATUSES).default("PENDING") }));
const purchaseOrderQuery = new ZodValidationPipe(z.object({ status: z.enum(PURCHASE_ORDER_STATUSES).optional(), vendorId: z.string().uuid().optional(), countryCode: isoCountryCode.optional() }));

@Controller({ path: "vendor/wholesale", version: "1" })
export class VendorWholesaleController {
  constructor(
    private readonly agreements: SupplyAgreementService,
    private readonly productPrices: ProductPricesService,
    private readonly purchaseOrders: PurchaseOrdersService,
    private readonly registrations: VatRegistrationsService,
  ) {}

  @RequirePermission("vendor.markets.manage")
  @Post("vat-registration")
  @HttpCode(HttpStatus.OK)
  async requestVatRegistration(
    @Body(new ZodValidationPipe(requestVatRegistrationSchema)) input: RequestVatRegistrationInput,
    @SelectedCountry() country: SellerCountry,
    @CurrentPrincipal() principal: AuthPrincipal,
    @Meta() meta: RequestMeta,
  ) {
    await this.registrations.request(principal, country, input, meta);
    return this.agreements.programme(country);
  }

  @RequirePermission("vendor.stock.read")
  @Get()
  programme(@SelectedCountry() country: SellerCountry) {
    return this.agreements.programme(country);
  }

  @RequirePermission("vendor.markets.manage")
  @Post("agreement/:documentId/accept")
  @HttpCode(HttpStatus.OK)
  acceptAgreement(
    @Param("documentId", uuid) documentId: string,
    @Body(new ZodValidationPipe(acceptAgreementSchema)) input: AcceptAgreementInput,
    @SelectedCountry() country: SellerCountry,
    @CurrentPrincipal() principal: AuthPrincipal,
    @Meta() meta: RequestMeta,
  ) {
    return this.agreements.accept(principal, country, documentId, input, meta);
  }

  @RequirePermission("vendor.stock.read")
  @Get("prices")
  priceList(@SelectedCountry() country: SellerCountry) {
    return this.productPrices.listForVendor(country);
  }

  @RequirePermission("vendor.stock.manage")
  @Put("prices/:productId")
  setPrice(
    @Param("productId", uuid) productId: string,
    @Body(new ZodValidationPipe(productCountryPriceSchema)) input: ProductCountryPriceInput,
    @SelectedCountry() country: SellerCountry,
    @CurrentPrincipal() principal: AuthPrincipal,
    @Meta() meta: RequestMeta,
  ) {
    return this.productPrices.setForVendor(principal, country, productId, input, meta);
  }

  @RequirePermission("vendor.stock.manage")
  @Put("prices/:productId/offer")
  setOffer(
    @Param("productId", uuid) productId: string,
    @Body(new ZodValidationPipe(stockOfferSchema)) input: StockOfferInput,
    @SelectedCountry() country: SellerCountry,
    @CurrentPrincipal() principal: AuthPrincipal,
    @Meta() meta: RequestMeta,
  ) {
    return this.productPrices.setOfferForVendor(principal, country, productId, input, meta);
  }

  @RequirePermission("vendor.stock.read")
  @Get("purchase-orders")
  purchaseOrderList(@SelectedCountry() country: SellerCountry) {
    return this.purchaseOrders.listForVendor(country);
  }

  @RequirePermission("vendor.stock.read")
  @Get("purchase-orders/:id")
  purchaseOrder(@Param("id", uuid) id: string, @CurrentPrincipal() principal: AuthPrincipal) {
    return this.purchaseOrders.detailForVendor(principal, id);
  }

  @RequirePermission("vendor.stock.manage")
  @Post("purchase-orders/:id/actions")
  @HttpCode(HttpStatus.OK)
  respond(
    @Param("id", uuid) id: string,
    @Body(new ZodValidationPipe(purchaseOrderActionSchema)) input: PurchaseOrderActionInput,
    @CurrentPrincipal() principal: AuthPrincipal,
    @Meta() meta: RequestMeta,
  ) {
    return this.purchaseOrders.applyAsVendor(principal, id, input, meta);
  }
}

@Controller({ path: "admin/wholesale", version: "1" })
export class AdminWholesaleController {
  constructor(
    private readonly productPrices: ProductPricesService,
    private readonly purchaseOrders: PurchaseOrdersService,
    private readonly registrations: VatRegistrationsService,
  ) {}

  @RequirePermission("wholesale.read")
  @Get("vat-registrations")
  vatRegistrations() {
    return this.registrations.listForAdmin();
  }

  @RequirePermission("wholesale.manage")
  @Post("vat-registrations/:vendorId/:country/decision")
  @HttpCode(HttpStatus.OK)
  decideVatRegistration(
    @Param("vendorId", uuid) vendorId: string,
    @Param("country", countryParam) country: string,
    @Body(new ZodValidationPipe(decideVatRegistrationSchema)) input: DecideVatRegistrationInput,
    @CurrentPrincipal() principal: AuthPrincipal,
    @Meta() meta: RequestMeta,
  ) {
    return this.registrations.decide(principal, vendorId, country, input, meta);
  }

  @RequirePermission("wholesale.read")
  @Get("prices")
  priceReview(@Query(priceReviewQuery) query: { country?: string; status: (typeof PRODUCT_PRICE_STATUSES)[number] }) {
    return this.productPrices.listForReview(query.country, query.status);
  }

  @RequirePermission("wholesale.manage")
  @Post("prices/:productId/:country/approve")
  @HttpCode(HttpStatus.OK)
  approve(
    @Param("productId", uuid) productId: string,
    @Param("country", countryParam) country: string,
    @Body(new ZodValidationPipe(approveProductPriceSchema)) input: ApproveProductPriceInput,
    @CurrentPrincipal() principal: AuthPrincipal,
    @Meta() meta: RequestMeta,
  ) {
    return this.productPrices.approve(principal, productId, country, input, meta);
  }

  @RequirePermission("wholesale.manage")
  @Post("prices/:productId/:country/reject")
  @HttpCode(HttpStatus.OK)
  reject(
    @Param("productId", uuid) productId: string,
    @Param("country", countryParam) country: string,
    @Body(new ZodValidationPipe(wholesaleReasonSchema)) input: WholesaleReasonInput,
    @CurrentPrincipal() principal: AuthPrincipal,
    @Meta() meta: RequestMeta,
  ) {
    return this.productPrices.reject(principal, productId, country, input, meta);
  }

  @RequirePermission("wholesale.read")
  @Get("purchase-orders")
  purchaseOrderList(@Query(purchaseOrderQuery) query: PurchaseOrderFilter) {
    return this.purchaseOrders.listForAdmin(query);
  }

  @RequirePermission("wholesale.read")
  @Get("purchase-orders/:id")
  purchaseOrder(@Param("id", uuid) id: string) {
    return this.purchaseOrders.detailForAdmin(id);
  }

  @RequirePermission("wholesale.manage")
  @Post("purchase-orders")
  create(@Body(new ZodValidationPipe(createPurchaseOrderSchema)) input: CreatePurchaseOrderInput, @CurrentPrincipal() principal: AuthPrincipal, @Meta() meta: RequestMeta) {
    return this.purchaseOrders.create(principal, input, meta);
  }

  @RequirePermission("wholesale.manage")
  @Post("purchase-orders/:id/actions")
  @HttpCode(HttpStatus.OK)
  apply(
    @Param("id", uuid) id: string,
    @Body(new ZodValidationPipe(purchaseOrderActionSchema)) input: PurchaseOrderActionInput,
    @CurrentPrincipal() principal: AuthPrincipal,
    @Meta() meta: RequestMeta,
  ) {
    return this.purchaseOrders.applyAsAdmin(principal, id, input, meta);
  }
}
