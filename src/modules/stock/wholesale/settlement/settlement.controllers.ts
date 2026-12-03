import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put, Query } from "@nestjs/common";
import { z } from "zod";

import type { AuthPrincipal, RequestMeta } from "../../../../common/auth/auth-principal";
import { CurrentPrincipal, Meta, RequirePermission } from "../../../../common/auth/decorators";
import { type SellerCountry, SelectedCountry } from "../../../../common/auth/selected-country";
import { ZodValidationPipe } from "../../../../common/http/zod-validation.pipe";
import {
  isoCountryCode,
  type LotSettlementInput,
  lotSettlementSchema,
  type RecordSupplierPaymentInput,
  recordSupplierPaymentSchema,
  type SupplierAdjustmentInput,
  supplierAdjustmentSchema,
  type PayStatementLocallyInput,
  payStatementLocallySchema,
  type SupplierPayoutAccountInput,
  supplierPayoutAccountSchema,
  type SupplierPayoutMethodInput,
  supplierPayoutMethodSchema,
  SUPPLIER_STATEMENT_STATUSES,
  type SupplierSettlementView,
  type SupplierStatementStatus,
} from "../../../../shared";
import { SettlementDeadlinesService } from "./settlement-deadlines.service";
import { SupplierLedgerService } from "./supplier-ledger.service";
import { SupplierLocalPayoutsService } from "./supplier-local-payouts.service";
import { SupplierPayoutAccountsService } from "./supplier-payout-accounts.service";
import { SupplierStatementsService } from "./supplier-statements.service";
import { WholesaleCountriesService } from "../wholesale-countries.service";

const uuid = new ParseUUIDPipe({ version: "4" });
const statusQuery = new ZodValidationPipe(z.enum(SUPPLIER_STATEMENT_STATUSES).optional());
const lotsQuery = new ZodValidationPipe(z.object({ countryCode: isoCountryCode.optional(), vendorId: z.string().uuid().optional(), withinDays: z.coerce.number().int().min(0).max(365).default(30) }));
const VENDOR_LOT_WINDOW_DAYS = 60;

function nextPayoutOn(payoutDay: number, now = new Date()): string {
  const thisMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), payoutDay));
  const next = thisMonth > now ? thisMonth : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, payoutDay));
  return next.toISOString().slice(0, 10);
}

@Controller({ path: "vendor/wholesale", version: "1" })
export class VendorSettlementController {
  constructor(
    private readonly countries: WholesaleCountriesService,
    private readonly ledger: SupplierLedgerService,
    private readonly statements: SupplierStatementsService,
    private readonly accounts: SupplierPayoutAccountsService,
    private readonly deadlines: SettlementDeadlinesService,
  ) {}

  @RequirePermission("vendor.wallet.read")
  @Get("settlement")
  async settlement(@SelectedCountry() country: SellerCountry): Promise<SupplierSettlementView> {
    const wholesale = await this.countries.require(country.countryCode);
    return {
      countryCode: wholesale.code,
      currency: wholesale.currency,
      owedMinor: Math.max(await this.ledger.openBalance(country.vendorId, wholesale.code), 0),
      nextPayoutOn: nextPayoutOn(wholesale.settings.payoutDayOfMonth),
      payoutAccount: await this.accounts.view(country.vendorId),
      ...(await this.accounts.method(country.vendorId)),
      statements: await this.statements.listForVendor(country.vendorId, wholesale.code),
      lotsDue: await this.deadlines.lotsDue({ vendorId: country.vendorId, countryCode: wholesale.code, withinDays: VENDOR_LOT_WINDOW_DAYS }),
    };
  }

  @RequirePermission("vendor.wallet.read")
  @Get("statements/:id")
  statement(@Param("id", uuid) id: string, @CurrentPrincipal() principal: AuthPrincipal) {
    return this.statements.detailForVendor(principal, id);
  }

  @RequirePermission("vendor.wallet.manage")
  @Put("payout-method")
  @HttpCode(HttpStatus.NO_CONTENT)
  setPayoutMethod(@Body(new ZodValidationPipe(supplierPayoutMethodSchema)) input: SupplierPayoutMethodInput, @CurrentPrincipal() principal: AuthPrincipal, @Meta() meta: RequestMeta) {
    return this.accounts.setMethod(principal, input, meta);
  }

  @RequirePermission("vendor.wallet.manage")
  @Put("payout-account")
  setPayoutAccount(@Body(new ZodValidationPipe(supplierPayoutAccountSchema)) input: SupplierPayoutAccountInput, @CurrentPrincipal() principal: AuthPrincipal, @Meta() meta: RequestMeta) {
    return this.accounts.set(principal, input, meta);
  }
}

@Controller({ path: "admin/wholesale", version: "1" })
export class AdminSettlementController {
  constructor(
    private readonly ledger: SupplierLedgerService,
    private readonly statements: SupplierStatementsService,
    private readonly accounts: SupplierPayoutAccountsService,
    private readonly deadlines: SettlementDeadlinesService,
    private readonly localPayouts: SupplierLocalPayoutsService,
  ) {}

  @RequirePermission("wholesale.read")
  @Get("statements")
  statementList(@Query("status", statusQuery) status?: SupplierStatementStatus) {
    return this.statements.listForAdmin(status);
  }

  @RequirePermission("wholesale.read")
  @Get("statements/:id")
  statement(@Param("id", uuid) id: string) {
    return this.statements.detailForAdmin(id);
  }

  @RequirePermission("finance.approve")
  @Post("statements/:id/approve")
  @HttpCode(HttpStatus.OK)
  approve(@Param("id", uuid) id: string, @CurrentPrincipal() principal: AuthPrincipal, @Meta() meta: RequestMeta) {
    return this.statements.approve(principal, id, meta);
  }

  @RequirePermission("wholesale.manage")
  @Post("statements/:id/payment")
  @HttpCode(HttpStatus.OK)
  recordPayment(
    @Param("id", uuid) id: string,
    @Body(new ZodValidationPipe(recordSupplierPaymentSchema)) input: RecordSupplierPaymentInput,
    @CurrentPrincipal() principal: AuthPrincipal,
    @Meta() meta: RequestMeta,
  ) {
    return this.statements.recordPayment(principal, id, input, meta);
  }

  @RequirePermission("wholesale.manage")
  @Get("statements/:id/local-quote")
  localQuote(@Param("id", uuid) id: string) {
    return this.localPayouts.quote(id);
  }

  @RequirePermission("wholesale.manage")
  @Post("statements/:id/local-payment")
  @HttpCode(HttpStatus.OK)
  payLocally(
    @Param("id", uuid) id: string,
    @Body(new ZodValidationPipe(payStatementLocallySchema)) input: PayStatementLocallyInput,
    @CurrentPrincipal() principal: AuthPrincipal,
    @Meta() meta: RequestMeta,
  ) {
    return this.localPayouts.pay(principal, id, input, meta);
  }

  @RequirePermission("finance.approve")
  @Post("payout-accounts/:vendorId/reveal")
  @HttpCode(HttpStatus.OK)
  reveal(@Param("vendorId", uuid) vendorId: string, @CurrentPrincipal() principal: AuthPrincipal, @Meta() meta: RequestMeta) {
    return this.accounts.reveal(principal, vendorId, meta);
  }

  @RequirePermission("finance.adjust")
  @Post("adjustments")
  @HttpCode(HttpStatus.NO_CONTENT)
  adjust(@Body(new ZodValidationPipe(supplierAdjustmentSchema)) input: SupplierAdjustmentInput, @CurrentPrincipal() principal: AuthPrincipal, @Meta() meta: RequestMeta) {
    return this.ledger.adjust(principal, input, meta);
  }

  @RequirePermission("wholesale.read")
  @Get("settlement-lots")
  lots(@Query(lotsQuery) query: { countryCode?: string; vendorId?: string; withinDays: number }) {
    return this.deadlines.lotsDue(query);
  }

  @RequirePermission("wholesale.manage")
  @Post("settlement-lots/:lotId/decision")
  @HttpCode(HttpStatus.NO_CONTENT)
  decide(@Param("lotId", uuid) lotId: string, @Body(new ZodValidationPipe(lotSettlementSchema)) input: LotSettlementInput, @CurrentPrincipal() principal: AuthPrincipal, @Meta() meta: RequestMeta) {
    return this.deadlines.decide(principal, lotId, input, meta);
  }
}
