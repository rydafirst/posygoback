import type { TaxCadence, TaxStage } from "../../shared";

export interface ChecklistItem {
  title: string;
  authority: string;
  description: string;
  stage: TaxStage;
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

const LOCAL_ADVISER = "A local tax adviser";

const UK: readonly ChecklistItem[] = [
  {
    title: "HMRC warehouse approval (FHDDS)",
    authority: "HMRC",
    description: "A free approval from HMRC. Posygo needs it before storing goods in the UK for any seller based outside the UK.",
    stage: "BEFORE_TRADING",
    cadence: "ONCE",
    dueRule: "Before storing goods for sellers based outside the UK",
    guidanceUrl: "https://www.gov.uk/guidance/fulfilment-house-due-diligence-scheme",
  },
  {
    title: "Overseas seller checks",
    authority: "HMRC",
    description: "Once HMRC approves Posygo, check each overseas seller's identity and VAT number before taking their goods, and keep a record. The seller requirements step collects this, so mark it done once that is in place.",
    stage: "BEFORE_TRADING",
    cadence: "ONCE",
    dueRule: "Before taking goods from the first overseas seller",
    guidanceUrl: "https://www.gov.uk/guidance/fulfilment-house-due-diligence-scheme",
  },
  {
    title: "Data protection fee",
    authority: "Information Commissioner's Office",
    description: "A small yearly fee (£52 for most small companies, £47 by direct debit) because Posygo stores people's names, emails and addresses.",
    stage: "BEFORE_TRADING",
    cadence: "YEARLY",
    dueRule: "Pay before trading, then once a year",
    guidanceUrl: "https://ico.org.uk/for-organisations/data-protection-fee/",
  },
  {
    title: "Confirmation statement",
    authority: "Companies House",
    description: "Once a year, confirm to Companies House that the company's address, director and shareholders are still correct. It takes about 10 minutes online and costs £50.",
    stage: "ONGOING",
    cadence: "YEARLY",
    dueRule: "Every year, within 2 weeks of the date the company was set up",
    guidanceUrl: "https://www.gov.uk/file-your-confirmation-statement-with-companies-house",
  },
  {
    title: "Annual accounts",
    authority: "Companies House",
    description: "Send the company's yearly accounts to Companies House. An accountant usually prepares them. The first accounts are due 21 months after the company was set up.",
    stage: "ONGOING",
    cadence: "YEARLY",
    dueRule: "9 months after the company's year end",
    guidanceUrl: "https://www.gov.uk/annual-accounts",
  },
  {
    title: "Corporation Tax payment",
    authority: "HMRC",
    description: "Pay tax on the company's profit for the year. If there is no profit, there is nothing to pay.",
    stage: "ONGOING",
    cadence: "YEARLY",
    dueRule: "9 months and 1 day after the company's year end",
    guidanceUrl: "https://www.gov.uk/pay-corporation-tax",
  },
  {
    title: "Company Tax Return",
    authority: "HMRC",
    description: "Send HMRC the yearly company tax return with the accounts. It is needed every year, even with no profit. An accountant usually files it.",
    stage: "ONGOING",
    cadence: "YEARLY",
    dueRule: "12 months after the company's year end",
    guidanceUrl: "https://www.gov.uk/company-tax-returns",
  },
  {
    title: "VAT return",
    authority: "HMRC",
    description: "Only once Posygo is registered for VAT. Registering becomes compulsory when Posygo's fees pass £90,000 in any 12 months; the limit tracker shows how close that is.",
    stage: "ONGOING",
    cadence: "QUARTERLY",
    dueRule: "Every 3 months, 1 month and 7 days after each quarter ends",
    guidanceUrl: "https://www.gov.uk/vat-returns",
  },
  {
    title: "Digital platform report",
    authority: "HMRC",
    description: "Each January, tell HMRC what each seller earned through Posygo the year before, and send each seller a copy.",
    stage: "ONGOING",
    cadence: "YEARLY",
    dueRule: "31 January every year",
    guidanceUrl: "https://www.gov.uk/guidance/reporting-rules-for-digital-platforms",
    firstDueOn: next31January,
  },
];

const CUSTOMS: ChecklistItem = {
  title: "Customs for each shipment",
  authority: "The seller or their shipping agent",
  description: "Before a seller sends stock, agree who takes it through customs and pays the import duty and tax. This is usually the seller or their shipping agent, not Posygo.",
  stage: "BEFORE_TRADING",
  cadence: "ONCE",
  dueRule: "Before a seller's first shipment here",
};

const EU_SAFETY_CONTACT: ChecklistItem = {
  title: "EU safety contact for each seller's products",
  authority: "EU product safety rules",
  description: "Every product sold in the EU needs a named contact based in the EU who answers for its safety. Ask each seller who theirs is. If a seller has none, the warehouse holding the stock can be treated as that contact, so don't accept stock without one.",
  stage: "BEFORE_TRADING",
  cadence: "ONCE",
  dueRule: "Before accepting a seller's stock into an EU hub",
  guidanceUrl: "https://eur-lex.europa.eu/eli/C/2025/6233/oj/eng",
};

const GERMANY: readonly ChecklistItem[] = [
  {
    title: "Sellers' German packaging registration (LUCID)",
    authority: "German Packaging Register",
    description: "In Germany, a warehouse may only handle goods for sellers who are on the German packaging register (LUCID) and pay into a recycling scheme. Get each seller's LUCID number and recycling scheme proof before taking their stock.",
    stage: "BEFORE_TRADING",
    cadence: "ONCE",
    dueRule: "Before handling any seller's goods in Germany",
    guidanceUrl: "https://www.verpackungsregister.org/en/foundation-authority/packaging-act/overview-of-the-amendments",
  },
  EU_SAFETY_CONTACT,
];

const EU_MEMBER: readonly ChecklistItem[] = [
  EU_SAFETY_CONTACT,
  {
    title: "Packaging rules check",
    authority: LOCAL_ADVISER,
    description: "Ask whether this country, like Germany, requires sellers to register their packaging before a warehouse can handle their goods.",
    stage: "BEFORE_TRADING",
    cadence: "ONCE",
    dueRule: "Before opening a hub here",
  },
];

const CANADA: readonly ChecklistItem[] = [
  {
    title: "Tell the CRA about the Canadian warehouse",
    authority: "Canada Revenue Agency",
    description: "Tell the Canada Revenue Agency that Posygo stores goods in Canada for overseas sellers, with the warehouse addresses, and keep a record of each seller and their stock.",
    stage: "BEFORE_TRADING",
    cadence: "ONCE",
    dueRule: "Before storing goods for overseas sellers in Canada",
    guidanceUrl: "https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/gst-hst-businesses/digital-economy-gsthst/notification-information-reporting.html",
  },
  {
    title: "Sellers' GST/HST registration",
    authority: "Canada Revenue Agency",
    description: "Overseas sellers with stock in a Canadian warehouse must register for Canadian sales tax (GST/HST). Get each seller's GST/HST number.",
    stage: "BEFORE_TRADING",
    cadence: "ONCE",
    dueRule: "Before a seller's stock goes into a Canadian hub",
    guidanceUrl: "https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/gst-hst-businesses/digital-economy.html",
  },
];

const UNITED_STATES: readonly ChecklistItem[] = [
  {
    title: "Sellers' state sales tax",
    authority: "State tax departments",
    description: "In most US states, keeping stock in a warehouse there means the seller must register for that state's sales tax and charge it. Ask each seller to register in the state where their stock is kept.",
    stage: "BEFORE_TRADING",
    cadence: "ONCE",
    dueRule: "Before a seller's stock goes into a US hub",
    guidanceUrl: "https://www.avalara.com/us/en/learn/guides/state-by-state-physical-presence-nexus-guide.html",
  },
];

const AUSTRALIA: readonly ChecklistItem[] = [
  {
    title: "Sellers' GST registration",
    authority: "Australian Taxation Office",
    description: "Sellers who sell A$75,000 or more a year to Australian customers must register for Australian GST and charge it. Ask each seller whether they are registered.",
    stage: "BEFORE_TRADING",
    cadence: "ONCE",
    dueRule: "Before a seller's stock goes into an Australian hub",
    guidanceUrl: "https://www.ato.gov.au/businesses-and-organisations/gst-excise-and-indirect-taxes/gst/in-detail/rules-for-specific-transactions/international-transactions/common-gst-errors-importing-or-exporting",
  },
];

const ELSEWHERE: readonly ChecklistItem[] = [
  {
    title: "Sales tax registration check",
    authority: LOCAL_ADVISER,
    description: "Ask whether Posygo must charge VAT or sales tax on its fees here, and from what amount.",
    stage: "BEFORE_TRADING",
    cadence: "ONCE",
    dueRule: "Before charging sellers fees here",
  },
  {
    title: "Seller and partner income reporting check",
    authority: LOCAL_ADVISER,
    description: "Ask whether Posygo must tell the tax office what sellers and partners earn here each year.",
    stage: "BEFORE_TRADING",
    cadence: "ONCE",
    dueRule: "Before the first full year of trading here",
  },
  {
    title: "Local presence review",
    authority: LOCAL_ADVISER,
    description: "Ask whether having a hub, staff or an office here means the company owes tax here.",
    stage: "BEFORE_TRADING",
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
  return [...specific, CUSTOMS, ...ELSEWHERE];
}
