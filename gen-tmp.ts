import { checklistFor } from "./src/modules/tax/tax-checklists";
const renames: Record<string, string> = {
  "Fulfilment house approval (FHDDS)": "HMRC warehouse approval (FHDDS)",
  "Overseas seller checks (FHDDS)": "Overseas seller checks",
  "Customs clearance for bulk shipments": "Customs for each shipment",
  "EU responsible person for each seller's products": "EU safety contact for each seller's products",
  "Packaging register (LUCID) check for sellers": "Sellers' German packaging registration (LUCID)",
  "Packaging and product rules check": "Packaging rules check",
  "Fulfilment business notification": "Tell the CRA about the Canadian warehouse",
};
const q = (v: string | undefined) => (v === undefined ? "NULL" : `'${v.replace(/'/g, "''")}'`);
const items = new Map<string, ReturnType<typeof checklistFor>[number]>();
for (const code of ["GB", "DE", "FR", "CA", "US", "AU", "NG"]) for (const item of checklistFor(code)) items.set(item.title, item);
const oldOf = Object.fromEntries(Object.entries(renames).map(([o, n]) => [n, o]));
const lines = ['CREATE TYPE "tax_stage" AS ENUM (\'BEFORE_TRADING\', \'ONGOING\');', "", 'ALTER TABLE "tax_obligations" ADD COLUMN "stage" "tax_stage" NOT NULL DEFAULT \'ONGOING\';', ""];
for (const item of items.values()) {
  const titles = [item.title, oldOf[item.title]].filter(Boolean).map((t) => q(t)).join(", ");
  lines.push(`UPDATE "tax_obligations" SET "title" = ${q(item.title)}, "authority" = ${q(item.authority)}, "description" = ${q(item.description)}, "stage" = '${item.stage}', "due_rule" = ${q(item.dueRule)}, "guidance_url" = ${q(item.guidanceUrl)}, "updated_at" = now() WHERE "title" IN (${titles});`);
}
console.log(lines.join("\n"));
