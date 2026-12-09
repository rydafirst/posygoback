ALTER TABLE "product_country_prices"
  ADD COLUMN "return_window_days" INTEGER NOT NULL DEFAULT 14,
  ADD COLUMN "hygiene_sealed" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "product_country_prices"
  ADD CONSTRAINT "product_country_prices_return_window_check" CHECK ("return_window_days" IN (14, 30, 60));

ALTER TABLE "supplier_ledger_entries" ADD COLUMN "payable_at" TIMESTAMPTZ(6);

UPDATE "supplier_ledger_entries" AS entry
SET "payable_at" = GREATEST(entry."created_at", COALESCE(o."returns_until", entry."created_at"))
FROM "storefront_orders" AS o
WHERE entry."storefront_order_id" = o."id" AND entry."type" = 'UNIT_SOLD' AND entry."statement_id" IS NULL;

UPDATE "supplier_ledger_entries" SET "payable_at" = "created_at" WHERE "payable_at" IS NULL;

ALTER TABLE "supplier_ledger_entries"
  ALTER COLUMN "payable_at" SET NOT NULL,
  ALTER COLUMN "payable_at" SET DEFAULT now();

DROP INDEX "supplier_ledger_entries_open_idx";
CREATE INDEX "supplier_ledger_entries_open_idx" ON "supplier_ledger_entries" ("vendor_id", "country_code", "statement_id", "payable_at");
