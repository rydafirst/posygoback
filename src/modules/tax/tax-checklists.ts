import type { TaxCadence } from "../../shared";

export interface ChecklistItem {
  title: string;
  authority: string;
  description: string;
  cadence: TaxCadence;
  dueRule: string;
  guidanceUrl?: string;
  firstDueOn?: (today: string) => string;
}

function next31January(today: string): string {
  const year = Number(today.slice(0, 4));
  const thisYear = `${year}-01-31`;
  return today <= thisYear ? thisYear : `${year + 1}-01-31`;
}

const UK: readonly ChecklistItem[] = [
  {
    title: "Confirmation statement",
    authority: "Companies House",
    description: "Confirm the company's details, officers and shareholders are up to date.",
    cadence: "YEARLY",
    dueRule: "Within 14 days of the review date",
    guidanceUrl: "https://www.gov.uk/file-your-confirmation-statement-with-companies-house",
  },
  {
    title: "Annual accounts",
    authority: "Companies House",
    description: "File the company's accounts. First accounts are due 21 months after the company was set up.",
    cadence: "YEARLY",
    dueRule: "9 months after the end of the financial year",
    guidanceUrl: "https://www.gov.uk/annual-accounts",
  },
  {
    title: "Corporation Tax payment",
    authority: "HMRC",
    description: "Pay Corporation Tax on the year's profit.",
    cadence: "YEARLY",
    dueRule: "9 months and 1 day after the end of the accounting period",
    guidanceUrl: "https://www.gov.uk/pay-corporation-tax",
  },
  {
    title: "Company Tax Return",
    authority: "HMRC",
    description: "File the CT600 return with the accounts and tax calculations.",
    cadence: "YEARLY",
    dueRule: "12 months after the end of the accounting period",
    guidanceUrl: "https://www.gov.uk/company-tax-returns",
  },
  {
    title: "VAT return",
    authority: "HMRC",
    description: "Applies once registered for VAT. Registration is required when fees pass £90,000 in any 12 months.",
    cadence: "QUARTERLY",
    dueRule: "1 month and 7 days after the end of each VAT period",
    guidanceUrl: "https://www.gov.uk/vat-returns",
  },
  {
    title: "Digital platform report",
    authority: "HMRC",
    description: "Report sellers' income and details for the last calendar year, and send each seller a copy.",
    cadence: "YEARLY",
    dueRule: "31 January after each calendar year",
    guidanceUrl: "https://www.gov.uk/guidance/reporting-rules-for-digital-platforms",
    firstDueOn: next31January,
  },
  {
    title: "Fulfilment house approval (FHDDS)",
    authority: "HMRC",
    description: "Needed before storing imported goods for sellers established outside the UK.",
    cadence: "ONCE",
    dueRule: "Before storing goods for non-UK sellers",
    guidanceUrl: "https://www.gov.uk/guidance/fulfilment-house-due-diligence-scheme",
  },
  {
    title: "Overseas seller checks (FHDDS)",
    authority: "HMRC",
    description: "Once approved, check each overseas seller's identity and VAT position before storing their goods, keep the records, and tell HMRC about sellers who don't comply.",
    cadence: "ONCE",
    dueRule: "Before storing each new overseas seller's goods",
    guidanceUrl: "https://www.gov.uk/guidance/fulfilment-house-due-diligence-scheme",
  },
  {
    title: "Data protection fee",
    authority: "Information Commissioner's Office",
    description: "Pay the yearly ICO fee as a company that holds sellers', partners' and customers' personal data. Micro companies pay the tier 1 fee.",
    cadence: "YEARLY",
    dueRule: "Every year on the anniversary of registering",
    guidanceUrl: "https://www.gov.uk/data-protection-register-notify-ico-personal-data",
  },
];

const CUSTOMS_CLEARANCE: ChecklistItem = {
  title: "Customs clearance for bulk shipments",
  authority: "Seller or their freight forwarder",
  description: "Agree with each seller who acts as importer and clears their bulk shipment through customs, and who pays the import duty and tax, before the stock leaves their country.",
  cadence: "ONCE",
  dueRule: "Before a seller's first shipment to a hub here",
};

const EU_RESPONSIBLE_PERSON: ChecklistItem = {
  title: "EU responsible person for each seller's products",
  authority: "EU product safety rules (GPSR)",
  description: "Every product sold in the EU needs a responsible person based in the EU. If a seller has none, the fulfilment provider holding the stock can become responsible for it. Ask each seller for their EU responsible person before accepting stock.",
  cadence: "ONCE",
  dueRule: "Before a seller's stock goes into an EU hub",
  guidanceUrl: "https://eur-lex.europa.eu/eli/C/2025/6233/oj/eng",
};

const GERMANY: readonly ChecklistItem[] = [
  {
    title: "Packaging register (LUCID) check for sellers",
    authority: "Zentrale Stelle Verpackungsregister",
    description: "A fulfilment provider may only store, pack or ship for sellers registered in the LUCID Packaging Register and signed up to a packaging scheme. Collect each seller's LUCID number and scheme proof first, and give them the shipment packaging amounts they need to report.",
    cadence: "ONCE",
    dueRule: "Before storing, packing or shipping for a seller in Germany",
    guidanceUrl: "https://www.verpackungsregister.org/en/foundation-authority/packaging-act/overview-of-the-amendments",
  },
  EU_RESPONSIBLE_PERSON,
];

const EU_MEMBER: readonly ChecklistItem[] = [
  EU_RESPONSIBLE_PERSON,
  {
    title: "Packaging and product rules check",
    authority: "Your tax adviser",
    description: "Check whether sellers must register their packaging here before a fulfilment provider can handle their goods, as Germany requires.",
    cadence: "ONCE",
    dueRule: "Before opening a hub here",
  },
];

const CANADA: readonly ChecklistItem[] = [
  {
    title: "Fulfilment business notification",
    authority: "Canada Revenue Agency",
    description: "Tell the CRA that Posygo runs a fulfilment business in Canada, with the business details and the places goods are stored, and keep records of each non-resident seller and the goods stored for them.",
    cadence: "ONCE",
    dueRule: "Before storing goods for non-resident sellers in Canada",
    guidanceUrl: "https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/gst-hst-businesses/digital-economy-gsthst/notification-information-reporting.html",
  },
  {
    title: "Sellers' GST/HST registration",
    authority: "Canada Revenue Agency",
    description: "Non-resident sellers whose goods are stored in Canada must register for GST/HST and charge it on their sales. Ask each seller for their GST/HST number.",
    cadence: "ONCE",
    dueRule: "Before a seller's stock goes into a Canadian hub",
    guidanceUrl: "https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/gst-hst-businesses/digital-economy.html",
  },
];

const UNITED_STATES: readonly ChecklistItem[] = [
  {
    title: "Sellers' state sales tax",
    authority: "State tax departments",
    description: "In many states, stock held in a warehouse gives the seller sales tax obligations from the first sale. Ask each seller to register in the state where their stock is held and to collect sales tax there.",
    cadence: "ONCE",
    dueRule: "Before a seller's stock goes into a US hub",
    guidanceUrl: "https://www.avalara.com/us/en/learn/guides/state-by-state-physical-presence-nexus-guide.html",
  },
];

const AUSTRALIA: readonly ChecklistItem[] = [
  {
    title: "Sellers' GST registration",
    authority: "Australian Taxation Office",
    description: "Goods held in an Australian warehouse and sold to Australian customers are subject to GST. Sellers with A$75,000 or more in Australian sales a year must register and charge GST.",
    cadence: "ONCE",
    dueRule: "Before a seller's stock goes into an Australian hub",
    guidanceUrl: "https://www.ato.gov.au/businesses-and-organisations/gst-excise-and-indirect-taxes/gst/in-detail/rules-for-specific-transactions/international-transactions/common-gst-errors-importing-or-exporting",
  },
];

const ELSEWHERE: readonly ChecklistItem[] = [
  {
    title: "Sales tax registration check",
    authority: "Your tax adviser",
    description: "Check whether the fees charged to sellers here need VAT, GST or sales tax registration, and from what level of sales.",
    cadence: "ONCE",
    dueRule: "Before taking fees from sellers here",
  },
  {
    title: "Seller and partner income reporting check",
    authority: "Your tax adviser",
    description: "Check whether the platform must report what sellers and partners earn here, and the yearly deadline.",
    cadence: "ONCE",
    dueRule: "Before the first full year of trading here",
  },
  {
    title: "Local presence review",
    authority: "Your tax adviser",
    description: "Check whether hubs, staff or offices here make the company taxable here.",
    cadence: "ONCE",
    dueRule: "Before opening a hub or hiring here",
  },
];

const EU_MEMBERS = new Set(["AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE"]);

const COUNTRY_SPECIFIC: Readonly<Record<string, readonly ChecklistItem[]>> = { DE: GERMANY, CA: CANADA, US: UNITED_STATES, AU: AUSTRALIA };

export function checklistFor(countryCode: string): readonly ChecklistItem[] {
  if (countryCode === "GB") {
    return UK;
  }
  const specific = COUNTRY_SPECIFIC[countryCode] ?? (EU_MEMBERS.has(countryCode) ? EU_MEMBER : []);
  return [...specific, CUSTOMS_CLEARANCE, ...ELSEWHERE];
}
