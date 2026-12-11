import { z } from "zod";

import { type CommercialModel, isoCountryCode, WHOLESALE_CATEGORIES, type WholesaleSettings } from "../country/country.schema";
import type { RequiredAgreementView } from "../onboarding/account.schema";

const amountMinor = z.number().int().min(1).max(100_000_000);

export const SHIP_READINESS = ["READY_NOW", "WITHIN_A_WEEK", "WITHIN_A_MONTH", "OVER_A_MONTH"] as const;
export type ShipReadiness = (typeof SHIP_READINESS)[number];

export const RETURN_WINDOW_DAYS = [14, 30, 60] as const;
export type ReturnWindowDays = (typeof RETURN_WINDOW_DAYS)[number];
export const MINIMUM_RETURN_WINDOW_DAYS: ReturnWindowDays = 14;

const stockOfferShape = {
  unitsAvailable: z.number().int("Use whole units").min(0).max(100_000),
  minimumOrderUnits: z.number().int("Use whole units").min(1).max(100_000).nullable(),
  shipReadiness: z.enum(SHIP_READINESS, "Choose when you can send it"),
  returnWindowDays: z.literal(RETURN_WINDOW_DAYS, "Choose how long shoppers have to return it"),
  hygieneSealed: z.boolean(),
};

function minimumWithinStock(offer: { unitsAvailable: number; minimumOrderUnits: number | null }): boolean {
  return offer.minimumOrderUnits === null || offer.unitsAvailable === 0 || offer.minimumOrderUnits <= offer.unitsAvailable;
}

const MINIMUM_ISSUE = { message: "The minimum order can't be more than the units you have", path: ["minimumOrderUnits"] };

export const stockOfferSchema = z.object(stockOfferShape).refine(minimumWithinStock, MINIMUM_ISSUE);
export type StockOfferInput = z.infer<typeof stockOfferSchema>;

export const productCountryPriceSchema = z
  .object({
    wholesaleMinor: amountMinor,
    rrpMinor: amountMinor,
    category: z.enum(WHOLESALE_CATEGORIES, "Choose a category"),
    commodityCode: z
      .string()
      .trim()
      .regex(/^\d{6,10}$/, "Use the 6 to 10 digit commodity code"),
    ...stockOfferShape,
  })
  .refine((price) => price.rrpMinor >= price.wholesaleMinor, { message: "The retail price can't be lower than the wholesale price", path: ["rrpMinor"] })
  .refine(minimumWithinStock, MINIMUM_ISSUE);
export type ProductCountryPriceInput = z.infer<typeof productCountryPriceSchema>;

export const approveProductPriceSchema = z.object({ sellingMinor: amountMinor });
export type ApproveProductPriceInput = z.infer<typeof approveProductPriceSchema>;

export const wholesaleReasonSchema = z.object({ reason: z.string().trim().min(10).max(1000) });
export type WholesaleReasonInput = z.infer<typeof wholesaleReasonSchema>;

export const PRODUCT_PRICE_STATUSES = ["PENDING", "APPROVED", "REJECTED"] as const;
export type ProductPriceStatus = (typeof PRODUCT_PRICE_STATUSES)[number];

export interface ProductCountryPriceView {
  productId: string;
  productCode: string;
  productName: string;
  category: string | null;
  vendorId: string;
  vendorName: string;
  countryCode: string;
  currency: string;
  wholesaleMinor: number;
  rrpMinor: number;
  sellingMinor: number | null;
  commodityCode: string;
  status: ProductPriceStatus;
  rejectedReason: string | null;
  updatedAt: string;
  unitsAvailable: number;
  minimumOrderUnits: number | null;
  shipReadiness: ShipReadiness;
  returnWindowDays: ReturnWindowDays;
  hygieneSealed: boolean;
  offerUpdatedAt: string | null;
}

export const PURCHASE_ORDER_STATUSES = ["DRAFT", "SENT", "ACCEPTED", "REJECTED", "RECEIVED", "CANCELLED"] as const;
export type PurchaseOrderStatus = (typeof PURCHASE_ORDER_STATUSES)[number];

export const PURCHASE_ORDER_ACTIONS = ["SEND", "ACCEPT", "REJECT", "CANCEL"] as const;
export type PurchaseOrderAction = (typeof PURCHASE_ORDER_ACTIONS)[number];

const PURCHASE_ORDER_TRANSITIONS: Record<PurchaseOrderAction, readonly PurchaseOrderStatus[]> = { SEND: ["DRAFT"], ACCEPT: ["SENT"], REJECT: ["SENT"], CANCEL: ["DRAFT", "SENT", "ACCEPTED"] };

export function canApplyPurchaseOrderAction(action: PurchaseOrderAction, status: PurchaseOrderStatus): boolean {
  return PURCHASE_ORDER_TRANSITIONS[action].includes(status);
}

export const VENDOR_PURCHASE_ORDER_ACTIONS: readonly PurchaseOrderAction[] = ["ACCEPT", "REJECT"];
export const ADMIN_PURCHASE_ORDER_ACTIONS: readonly PurchaseOrderAction[] = ["SEND", "CANCEL"];

const purchaseOrderLineSchema = z.object({ productId: z.string().uuid(), quantity: z.number().int().min(1).max(10_000) });

export const createPurchaseOrderSchema = z.object({
  vendorId: z.string().uuid(),
  countryCode: isoCountryCode,
  warehouseId: z.string().uuid().optional(),
  note: z.string().trim().max(1000).optional(),
  lines: z
    .array(purchaseOrderLineSchema)
    .min(1)
    .max(100)
    .refine((lines) => new Set(lines.map((line) => line.productId)).size === lines.length, "List each product once"),
});
export type CreatePurchaseOrderInput = z.infer<typeof createPurchaseOrderSchema>;

export const purchaseOrderActionSchema = z.object({ action: z.enum(PURCHASE_ORDER_ACTIONS), reason: z.string().trim().min(10).max(1000).optional() });
export type PurchaseOrderActionInput = z.infer<typeof purchaseOrderActionSchema>;

export interface PurchaseOrderLineView {
  productId: string;
  productCode: string;
  productName: string;
  quantity: number;
  unitCostMinor: number;
  lineTotalMinor: number;
  receivedQuantity: number;
}

export interface PurchaseOrderSummaryView {
  id: string;
  reference: string;
  vendorId: string;
  vendorName: string;
  countryCode: string;
  currency: string;
  status: PurchaseOrderStatus;
  units: number;
  totalMinor: number;
  createdAt: string;
  sentAt: string | null;
}

export interface PurchaseOrderHubView {
  warehouseId: string;
  name: string;
  addressLines: string[];
  city: string;
  postalCode: string;
}

export interface PurchaseOrderDetailView extends PurchaseOrderSummaryView {
  deliverTo: PurchaseOrderHubView | null;
  note: string | null;
  statusReason: string | null;
  respondedAt: string | null;
  receivedAt: string | null;
  cancelledAt: string | null;
  lines: PurchaseOrderLineView[];
  inboundIds: string[];
  actions: PurchaseOrderAction[];
}

export const VAT_REGISTRATION_STATUSES = ["NONE", "PENDING", "VERIFIED", "REJECTED"] as const;
export type VatRegistrationStatus = (typeof VAT_REGISTRATION_STATUSES)[number];

export interface VatRegistrationView {
  status: VatRegistrationStatus;
  vatNumber: string | null;
  rejectedReason: string | null;
}

export interface WholesaleProgrammeView {
  countryCode: string;
  commercialModel: CommercialModel;
  settings: Pick<WholesaleSettings, "settlementDays" | "payoutDayOfMonth" | "blockedCategories" | "registeredSellersMayFulfil">;
  agreement: RequiredAgreementView | null;
  vatRegistration: VatRegistrationView;
}

export const ukVatNumber = z
  .string()
  .trim()
  .toUpperCase()
  .transform((value) => value.replace(/\s/g, ""))
  .pipe(z.string().regex(/^(GB)?(\d{9}|\d{12})$/, "Use your 9-digit UK VAT number, for example GB123456789"));

export const requestVatRegistrationSchema = z.object({ vatNumber: ukVatNumber });
export type RequestVatRegistrationInput = z.infer<typeof requestVatRegistrationSchema>;

export const decideVatRegistrationSchema = z
  .object({ approve: z.boolean(), reason: z.string().trim().max(500).optional() })
  .refine((decision) => decision.approve || (decision.reason?.length ?? 0) >= 10, { message: "Tell the seller why, in at least 10 characters", path: ["reason"] });
export type DecideVatRegistrationInput = z.infer<typeof decideVatRegistrationSchema>;

export interface VatRegistrationReviewView {
  vendorId: string;
  vendorName: string;
  countryCode: string;
  vatNumber: string | null;
  status: VatRegistrationStatus;
  requestedAt: string;
  verifiedAt: string | null;
  recheckDue: boolean;
  rejectedReason: string | null;
}

export const PURCHASE_ORDER_LIST_LIMIT = 200;
