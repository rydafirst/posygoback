import { z } from "zod";

import { isoCountryCode } from "../country/country.schema";

export const SUPPLIER_PAYOUT_CURRENCIES = ["USD", "GBP", "EUR"] as const;
export type SupplierPayoutCurrency = (typeof SUPPLIER_PAYOUT_CURRENCIES)[number];

export const supplierPayoutAccountSchema = z.object({
  accountName: z.string().trim().min(2).max(120),
  bankName: z.string().trim().min(2).max(120),
  bankAddress: z.string().trim().min(5).max(300),
  swiftCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/, "Use the 8 or 11 character SWIFT/BIC code"),
  accountNumber: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{6,34}$/, "Use letters and numbers only"),
  currency: z.enum(SUPPLIER_PAYOUT_CURRENCIES),
});
export type SupplierPayoutAccountInput = z.infer<typeof supplierPayoutAccountSchema>;

export interface SupplierPayoutAccountView {
  accountName: string;
  bankName: string;
  bankAddress: string;
  swiftCode: string;
  accountLast4: string;
  currency: SupplierPayoutCurrency;
  holdUntil: string;
  changedAt: string;
}

export const SUPPLIER_ENTRY_TYPES = ["UNIT_SOLD", "RETURN_REVERSAL", "FAULTY_CHARGEBACK", "UNSOLD_BUYOUT", "PAYMENT", "ADJUSTMENT"] as const;
export type SupplierEntryType = (typeof SUPPLIER_ENTRY_TYPES)[number];

export interface SupplierEntryView {
  id: string;
  type: SupplierEntryType;
  amountMinor: number;
  quantity: number | null;
  productName: string | null;
  reference: string | null;
  note: string | null;
  createdAt: string;
}

export const SUPPLIER_STATEMENT_STATUSES = ["DRAFT", "APPROVED", "PAYING", "PAID", "VOID"] as const;
export type SupplierStatementStatus = (typeof SUPPLIER_STATEMENT_STATUSES)[number];

export interface SupplierStatementSummaryView {
  id: string;
  reference: string;
  vendorId: string;
  vendorName: string;
  countryCode: string;
  currency: string;
  periodEnd: string;
  totalMinor: number;
  status: SupplierStatementStatus;
  approvedAt: string | null;
  paidAt: string | null;
}

export const SUPPLIER_PAYOUT_METHODS = ["SWIFT", "LOCAL_BANK"] as const;
export type SupplierPayoutMethod = (typeof SUPPLIER_PAYOUT_METHODS)[number];

export const supplierPayoutMethodSchema = z.object({ method: z.enum(SUPPLIER_PAYOUT_METHODS) });
export type SupplierPayoutMethodInput = z.infer<typeof supplierPayoutMethodSchema>;

export const payStatementLocallySchema = z.object({ expectedDestinationMinor: z.number().int().positive() });
export type PayStatementLocallyInput = z.infer<typeof payStatementLocallySchema>;

export interface LocalPayoutQuoteView {
  sourceCurrency: string;
  sourceMinor: number;
  destinationCurrency: string;
  destinationMinor: number;
}

export interface SupplierStatementDetailView extends SupplierStatementSummaryView {
  payoutMethod: SupplierPayoutMethod;
  localBankSummary: string | null;
  paidAmountMinor: number | null;
  paidCurrency: string | null;
  paymentRail: string | null;
  paymentReference: string | null;
  exportReference: string | null;
  entries: SupplierEntryView[];
  payoutAccount: SupplierPayoutAccountView | null;
  payable: boolean;
  blocker: string | null;
}

export interface SettlementLotView {
  lotId: string;
  lotCode: string;
  vendorId: string;
  vendorName: string;
  productName: string;
  countryCode: string;
  unsold: number;
  unitCostMinor: number;
  currency: string;
  settleBy: string;
}

export interface SupplierSettlementView {
  countryCode: string;
  currency: string;
  owedMinor: number;
  nextPayoutOn: string | null;
  payoutAccount: SupplierPayoutAccountView | null;
  payoutMethod: SupplierPayoutMethod;
  localBankAvailable: boolean;
  localBankSummary: string | null;
  statements: SupplierStatementSummaryView[];
  lotsDue: SettlementLotView[];
}

export const SUPPLIER_PAYMENT_RAILS = ["BANK_TRANSFER", "WISE", "WORLDFIRST", "FLUTTERWAVE"] as const;
export type SupplierPaymentRail = (typeof SUPPLIER_PAYMENT_RAILS)[number];

export const recordSupplierPaymentSchema = z.object({
  rail: z.enum(SUPPLIER_PAYMENT_RAILS),
  paymentReference: z.string().trim().min(4).max(120),
  exportReference: z.string().trim().max(60).optional(),
});
export type RecordSupplierPaymentInput = z.infer<typeof recordSupplierPaymentSchema>;

export const SUPPLIER_ADJUSTMENT_TYPES = ["FAULTY_CHARGEBACK", "RETURN_REVERSAL", "ADJUSTMENT"] as const;

export const supplierAdjustmentSchema = z.object({
  vendorId: z.string().uuid(),
  countryCode: isoCountryCode,
  type: z.enum(SUPPLIER_ADJUSTMENT_TYPES),
  direction: z.enum(["OWE_MORE", "OWE_LESS"]),
  amountMinor: z.number().int().min(1).max(100_000_000),
  note: z.string().trim().min(10).max(500),
});
export type SupplierAdjustmentInput = z.infer<typeof supplierAdjustmentSchema>;

export const LOT_SETTLEMENT_DECISIONS = ["BUY_OUT", "RETURN"] as const;
export const lotSettlementSchema = z.object({ decision: z.enum(LOT_SETTLEMENT_DECISIONS) });
export type LotSettlementInput = z.infer<typeof lotSettlementSchema>;

export const SUPPLIER_BANK_HOLD_DAYS = 7;
export const SETTLEMENT_ALERT_DAYS = [30, 10] as const;
