import { z } from "zod";

import { type AddressRules, COMMERCIAL_MODELS, type CommercialModel } from "../country/country.schema";

export const MAX_VENDOR_COUNTRIES = 30;

export const SELECTED_COUNTRY_PARAM = "country";

export const sellingModelSchema = z.enum(COMMERCIAL_MODELS, { message: "Choose how you want to sell" });

export function offersWholesale(countryModel: CommercialModel): boolean {
  return countryModel === "WHOLESALE";
}

export function effectiveSellingModel(chosen: CommercialModel, countryModel: CommercialModel): CommercialModel {
  return chosen === "WHOLESALE" && offersWholesale(countryModel) ? "WHOLESALE" : "FULFILMENT";
}

export const changeSellingModelSchema = z.object({ model: sellingModelSchema, reason: z.string().trim().min(3, "Say why you're changing it").max(500) });
export type ChangeSellingModelInput = z.infer<typeof changeSellingModelSchema>;

export interface VendorSellingModelView {
  countryCode: string;
  model: CommercialModel;
  wholesaleOffered: boolean;
}

export const addVendorCountrySchema = z.object({ countryCode: z.string().regex(/^[A-Z]{2}$/, "Choose a country"), sellingModel: sellingModelSchema });
export type AddVendorCountryInput = z.infer<typeof addVendorCountrySchema>;

export interface VendorCountryView {
  code: string;
  name: string;
  currency: string;
  home: boolean;
  addedAt: string;
  address: AddressRules;
  sellingModel: CommercialModel;
}

export interface VendorCountryFiguresView {
  code: string;
  currency: string;
  balanceMinor: number | null;
  unitsInStorage: number | null;
  ordersToday: number | null;
}

export function withCountry(path: string, countryCode: string): string {
  return `${path}${path.includes("?") ? "&" : "?"}${SELECTED_COUNTRY_PARAM}=${encodeURIComponent(countryCode)}`;
}
