ALTER TYPE "supplier_statement_status" ADD VALUE 'PAYING';

ALTER TABLE "vendors"
  ADD COLUMN "supplier_payout_method" VARCHAR(20) NOT NULL DEFAULT 'SWIFT',
  ADD CONSTRAINT "vendors_supplier_payout_method_check" CHECK ("supplier_payout_method" IN ('SWIFT', 'LOCAL_BANK'));

ALTER TABLE "supplier_statements"
  ADD COLUMN "paid_amount_minor" BIGINT,
  ADD COLUMN "paid_currency" CHAR(3),
  ADD CONSTRAINT "supplier_statements_paid_amount_check" CHECK (("paid_amount_minor" IS NULL) = ("paid_currency" IS NULL) AND ("paid_amount_minor" IS NULL OR "paid_amount_minor" > 0));
