import { z } from "zod";

import type { CommercialModel } from "../country/country.schema";

export const SELLER_REQUIREMENT_KEYS = ["UK_VAT", "LUCID_NUMBER", "EU_RESPONSIBLE_PERSON", "CA_GST_HST", "US_SALES_TAX", "AU_GST", "CUSTOMS_IMPORTER"] as const;
export type SellerRequirementKey = (typeof SELLER_REQUIREMENT_KEYS)[number];

export interface SellerRequirementDefinition {
  key: SellerRequirementKey;
  label: string;
  help: string;
  placeholder: string;
  notRequiredLabel?: string;
}

export const SELLER_REQUIREMENTS: Readonly<Record<SellerRequirementKey, SellerRequirementDefinition>> = {
  UK_VAT: {
    key: "UK_VAT",
    label: "UK VAT number",
    help: "We check this before taking in goods from sellers based outside the UK.",
    placeholder: "GB123456789",
    notRequiredLabel: "I'm not registered for UK VAT",
  },
  LUCID_NUMBER: {
    key: "LUCID_NUMBER",
    label: "German packaging register (LUCID) number",
    help: "German law only lets us store, pack or ship for sellers registered in the LUCID Packaging Register and signed up to a packaging scheme.",
    placeholder: "DE1234567890123",
  },
  EU_RESPONSIBLE_PERSON: {
    key: "EU_RESPONSIBLE_PERSON",
    label: "EU responsible person",
    help: "Products sold in the EU need a responsible person based in the EU. Give their name and address.",
    placeholder: "Name, street, city, country",
  },
  CA_GST_HST: {
    key: "CA_GST_HST",
    label: "Canadian GST/HST number",
    help: "Sellers whose goods are stored in Canada usually need to register for GST/HST and charge it on sales.",
    placeholder: "123456789RT0001",
    notRequiredLabel: "My Canadian sales are under CA$30,000 a year",
  },
  US_SALES_TAX: {
    key: "US_SALES_TAX",
    label: "US sales tax permit",
    help: "Stock held in a US state usually means you collect that state's sales tax. Give the state and your permit number.",
    placeholder: "State and permit number",
  },
  AU_GST: {
    key: "AU_GST",
    label: "Australian GST registration (ABN or ARN)",
    help: "Goods held in Australia and sold to Australian customers are subject to GST once your Australian sales reach A$75,000 a year.",
    placeholder: "ABN or ARN",
    notRequiredLabel: "My Australian sales are under A$75,000 a year",
  },
  CUSTOMS_IMPORTER: {
    key: "CUSTOMS_IMPORTER",
    label: "Who clears your shipments through customs",
    help: "The person or company named as importer, who clears your bulk shipments and pays the import duty and tax.",
    placeholder: "Your business or your freight forwarder's name",
  },
};

const EU_MEMBERS = new Set(["AT", "BE", "BG", "HR", "CY", "CZ", "DE", "DK", "EE", "ES", "FI", "FR", "GR", "HU", "IE", "IT", "LT", "LU", "LV", "MT", "NL", "PL", "PT", "RO", "SE", "SI", "SK"]);

const COUNTRY_REQUIREMENTS: Readonly<Record<string, readonly SellerRequirementKey[]>> = {
  GB: ["UK_VAT"],
  DE: ["LUCID_NUMBER", "EU_RESPONSIBLE_PERSON"],
  CA: ["CA_GST_HST"],
  US: ["US_SALES_TAX"],
  AU: ["AU_GST"],
};

export function sellerRequirementsFor(countryCode: string, model: CommercialModel = "FULFILMENT"): readonly SellerRequirementKey[] {
  if (model === "WHOLESALE") {
    return [];
  }
  const specific = COUNTRY_REQUIREMENTS[countryCode] ?? (EU_MEMBERS.has(countryCode) ? ["EU_RESPONSIBLE_PERSON"] : []);
  return [...specific, "CUSTOMS_IMPORTER"];
}

export const sellerRequirementAnswerSchema = z
  .object({ key: z.enum(SELLER_REQUIREMENT_KEYS), value: z.string().trim().max(200).optional(), notRequired: z.boolean().default(false) })
  .refine((answer) => answer.notRequired || (answer.value?.length ?? 0) >= 2, { message: "Fill this in", path: ["value"] })
  .refine((answer) => !answer.notRequired || SELLER_REQUIREMENTS[answer.key].notRequiredLabel !== undefined, { message: "This one is always needed", path: ["notRequired"] });

export const saveSellerRequirementsSchema = z.object({ answers: z.array(sellerRequirementAnswerSchema).min(1).max(SELLER_REQUIREMENT_KEYS.length) });
export type SaveSellerRequirementsInput = z.infer<typeof saveSellerRequirementsSchema>;

export interface SellerRequirementView extends SellerRequirementDefinition {
  value: string | null;
  notRequired: boolean;
  provided: boolean;
}

export interface SellerRequirementsView {
  countryCode: string;
  requirements: SellerRequirementView[];
  complete: boolean;
}

export interface StoredSellerRequirement {
  key: string;
  value: string | null;
  notRequired: boolean;
}

export function sellerRequirementsView(countryCode: string, stored: readonly StoredSellerRequirement[], model: CommercialModel = "FULFILMENT"): SellerRequirementsView {
  const answers = new Map(stored.map((answer) => [answer.key, answer]));
  const requirements = sellerRequirementsFor(countryCode, model).map((key) => {
    const answer = answers.get(key);
    const notRequired = answer?.notRequired ?? false;
    const value = answer?.value ?? null;
    return { ...SELLER_REQUIREMENTS[key], value, notRequired, provided: notRequired || Boolean(value) };
  });
  return { countryCode, requirements, complete: requirements.every((requirement) => requirement.provided) };
}
