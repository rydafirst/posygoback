CREATE TYPE "supplier_entry_type" AS ENUM ('UNIT_SOLD', 'RETURN_REVERSAL', 'FAULTY_CHARGEBACK', 'UNSOLD_BUYOUT', 'PAYMENT', 'ADJUSTMENT');
CREATE TYPE "supplier_statement_status" AS ENUM ('DRAFT', 'APPROVED', 'PAID', 'VOID');
CREATE TYPE "lot_settlement" AS ENUM ('BOUGHT_OUT', 'RETURNED');

ALTER TABLE "stock_lots" ADD COLUMN "settled_at" TIMESTAMPTZ(6);
ALTER TABLE "stock_lots" ADD COLUMN "settlement" "lot_settlement";
ALTER TABLE "stock_lots" ADD COLUMN "settlement_alerts" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "supplier_statements" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "reference" VARCHAR(24) NOT NULL,
    "vendor_id" UUID NOT NULL,
    "country_code" CHAR(2) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "period_end" TIMESTAMPTZ(6) NOT NULL,
    "total_minor" BIGINT NOT NULL,
    "status" "supplier_statement_status" NOT NULL DEFAULT 'DRAFT',
    "approved_by" UUID,
    "approved_at" TIMESTAMPTZ(6),
    "paid_by" UUID,
    "paid_at" TIMESTAMPTZ(6),
    "payment_rail" VARCHAR(20),
    "payment_reference" VARCHAR(120),
    "export_reference" VARCHAR(60),
    "account_fingerprint" VARCHAR(64),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_statements_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "supplier_statements_two_people_check" CHECK ("paid_by" IS NULL OR "approved_by" IS NULL OR "paid_by" <> "approved_by")
);

CREATE UNIQUE INDEX "supplier_statements_reference_unique" ON "supplier_statements"("reference");
CREATE INDEX "supplier_statements_status_idx" ON "supplier_statements"("status", "created_at");
CREATE INDEX "supplier_statements_vendor_idx" ON "supplier_statements"("vendor_id", "country_code", "created_at");
ALTER TABLE "supplier_statements" ADD CONSTRAINT "supplier_statements_vendor_fk" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "supplier_statements" ADD CONSTRAINT "supplier_statements_approver_fk" FOREIGN KEY ("approved_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "supplier_statements" ADD CONSTRAINT "supplier_statements_payer_fk" FOREIGN KEY ("paid_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

CREATE TABLE "supplier_ledger_entries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "vendor_id" UUID NOT NULL,
    "country_code" CHAR(2) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "type" "supplier_entry_type" NOT NULL,
    "amount_minor" BIGINT NOT NULL,
    "quantity" INTEGER,
    "product_id" UUID,
    "stock_lot_id" UUID,
    "storefront_order_id" UUID,
    "statement_id" UUID,
    "idempotency_key" VARCHAR(120) NOT NULL,
    "note" VARCHAR(500),
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_ledger_entries_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "supplier_ledger_entries_idempotency_unique" ON "supplier_ledger_entries"("idempotency_key");
CREATE INDEX "supplier_ledger_entries_open_idx" ON "supplier_ledger_entries"("vendor_id", "country_code", "statement_id");
ALTER TABLE "supplier_ledger_entries" ADD CONSTRAINT "supplier_ledger_entries_vendor_fk" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "supplier_ledger_entries" ADD CONSTRAINT "supplier_ledger_entries_lot_fk" FOREIGN KEY ("stock_lot_id") REFERENCES "stock_lots"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "supplier_ledger_entries" ADD CONSTRAINT "supplier_ledger_entries_order_fk" FOREIGN KEY ("storefront_order_id") REFERENCES "storefront_orders"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "supplier_ledger_entries" ADD CONSTRAINT "supplier_ledger_entries_statement_fk" FOREIGN KEY ("statement_id") REFERENCES "supplier_statements"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "supplier_ledger_entries" ADD CONSTRAINT "supplier_ledger_entries_creator_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

CREATE FUNCTION "supplier_ledger_entries_append_only"() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'supplier ledger entries cannot be deleted';
  END IF;
  IF NEW.amount_minor <> OLD.amount_minor OR NEW.type <> OLD.type OR NEW.vendor_id <> OLD.vendor_id OR NEW.idempotency_key <> OLD.idempotency_key THEN
    RAISE EXCEPTION 'supplier ledger entries cannot be changed';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "supplier_ledger_entries_append_only"
BEFORE UPDATE OR DELETE ON "supplier_ledger_entries"
FOR EACH ROW EXECUTE FUNCTION "supplier_ledger_entries_append_only"();

CREATE TABLE "supplier_payout_accounts" (
    "vendor_id" UUID NOT NULL,
    "account_name" VARCHAR(120) NOT NULL,
    "bank_name" VARCHAR(120) NOT NULL,
    "bank_address" VARCHAR(300) NOT NULL,
    "swift_code" VARCHAR(11) NOT NULL,
    "account_number_encrypted" TEXT NOT NULL,
    "account_last4" VARCHAR(4) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "fingerprint" VARCHAR(64) NOT NULL,
    "hold_until" TIMESTAMPTZ(6) NOT NULL,
    "changed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_payout_accounts_pkey" PRIMARY KEY ("vendor_id")
);

ALTER TABLE "supplier_payout_accounts" ADD CONSTRAINT "supplier_payout_accounts_vendor_fk" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
