import { type LegalDocumentKind, wholesaleSettingsSchema, type WholesaleSettings } from "../../shared";
import { legalProfileFor } from "./legal-profiles";
import { PARTNER_AGREEMENT_TITLE, partnerAgreementBody } from "./partner-agreement";
import { PRIVACY_TITLE, privacyPolicyBody } from "./privacy-policy";
import { SUPPLY_AGREEMENT_TITLE, supplyAgreementBody } from "./supply-agreement";
import { TERMS_OF_SALE_TITLE, termsOfSaleBody } from "./terms-of-sale";
import { TERMS_TITLE, termsOfServiceBody } from "./terms-of-service";
import { VENDOR_AGREEMENT_TITLE, vendorAgreementBody } from "./vendor-agreement";

export const STANDARD_AGREEMENT_VERSION = "2026.11";
export const PARTNER_AGREEMENT_VERSION = "2026.11.1";
export const PRIVACY_VERSION = "2026.11.1";
export const SUPPLY_AGREEMENT_VERSION = "2026.12.2";
export const TERMS_OF_SALE_VERSION = "2026.12.2";
export const WHOLESALE_TERMS_VERSION = "2026.12";

export interface StandardAgreement {
  countryCode: string;
  kind: LegalDocumentKind;
  version: string;
  title: string;
  body: string;
}

export function standardAgreementsFor(countryCode: string): StandardAgreement[] {
  const profile = legalProfileFor(countryCode);
  if (!profile) {
    return [];
  }
  return [
    { countryCode, kind: "VENDOR_AGREEMENT", version: STANDARD_AGREEMENT_VERSION, title: VENDOR_AGREEMENT_TITLE, body: vendorAgreementBody(profile) },
    { countryCode, kind: "PARTNER_AGREEMENT", version: PARTNER_AGREEMENT_VERSION, title: PARTNER_AGREEMENT_TITLE, body: partnerAgreementBody(profile) },
    { countryCode, kind: "TERMS", version: STANDARD_AGREEMENT_VERSION, title: TERMS_TITLE, body: termsOfServiceBody(profile) },
    { countryCode, kind: "PRIVACY", version: PRIVACY_VERSION, title: PRIVACY_TITLE, body: privacyPolicyBody(profile) },
  ];
}

export function programmeAgreementsFor(countryCode: string, settings: WholesaleSettings = wholesaleSettingsSchema.parse({})): StandardAgreement[] {
  const profile = legalProfileFor(countryCode);
  if (!profile) {
    return [];
  }
  return [
    { countryCode, kind: "SUPPLY_AGREEMENT", version: SUPPLY_AGREEMENT_VERSION, title: SUPPLY_AGREEMENT_TITLE, body: supplyAgreementBody(profile, settings) },
    { countryCode, kind: "TERMS_OF_SALE", version: TERMS_OF_SALE_VERSION, title: TERMS_OF_SALE_TITLE, body: termsOfSaleBody(profile) },
    { countryCode, kind: "TERMS", version: WHOLESALE_TERMS_VERSION, title: TERMS_TITLE, body: termsOfServiceBody(profile, "WHOLESALE") },
  ];
}
