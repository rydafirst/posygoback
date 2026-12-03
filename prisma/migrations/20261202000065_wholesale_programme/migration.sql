CREATE TYPE "commercial_model" AS ENUM ('FULFILMENT', 'WHOLESALE');
CREATE TYPE "stock_owner" AS ENUM ('VENDOR', 'POSYGO');
CREATE TYPE "purchase_order_status" AS ENUM ('DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'RECEIVED', 'CANCELLED');
ALTER TYPE "legal_document_kind" ADD VALUE 'SUPPLY_AGREEMENT';

ALTER TABLE "countries" ADD COLUMN "commercial_model" "commercial_model" NOT NULL DEFAULT 'FULFILMENT';

ALTER TABLE "stock_lots" ADD COLUMN "owner" "stock_owner" NOT NULL DEFAULT 'VENDOR';
ALTER TABLE "stock_lots" ADD COLUMN "settle_by" TIMESTAMPTZ(6);
CREATE INDEX "stock_lots_owner_settle_idx" ON "stock_lots"("owner", "settle_by");

CREATE TABLE "product_country_prices" (
    "product_id" UUID NOT NULL,
    "country_code" CHAR(2) NOT NULL,
    "vendor_id" UUID NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "wholesale_minor" INTEGER NOT NULL,
    "rrp_minor" INTEGER NOT NULL,
    "selling_minor" INTEGER,
    "commodity_code" VARCHAR(10) NOT NULL,
    "approved_at" TIMESTAMPTZ(6),
    "approved_by" UUID,
    "rejected_reason" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_country_prices_pk" PRIMARY KEY ("product_id","country_code"),
    CONSTRAINT "product_country_prices_amounts_check" CHECK ("wholesale_minor" > 0 AND "rrp_minor" >= "wholesale_minor" AND ("selling_minor" IS NULL OR "selling_minor" > 0))
);

CREATE INDEX "product_country_prices_review_idx" ON "product_country_prices"("country_code", "approved_at");
CREATE INDEX "product_country_prices_vendor_idx" ON "product_country_prices"("vendor_id", "country_code");

ALTER TABLE "product_country_prices" ADD CONSTRAINT "product_country_prices_product_fk" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
ALTER TABLE "product_country_prices" ADD CONSTRAINT "product_country_prices_country_fk" FOREIGN KEY ("country_code") REFERENCES "countries"("code") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "product_country_prices" ADD CONSTRAINT "product_country_prices_vendor_fk" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "product_country_prices" ADD CONSTRAINT "product_country_prices_approver_fk" FOREIGN KEY ("approved_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

CREATE TABLE "purchase_orders" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "reference" VARCHAR(20) NOT NULL,
    "vendor_id" UUID NOT NULL,
    "country_code" CHAR(2) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "status" "purchase_order_status" NOT NULL DEFAULT 'DRAFT',
    "note" VARCHAR(1000),
    "status_reason" VARCHAR(1000),
    "created_by" UUID NOT NULL,
    "responded_by" UUID,
    "sent_at" TIMESTAMPTZ(6),
    "responded_at" TIMESTAMPTZ(6),
    "received_at" TIMESTAMPTZ(6),
    "cancelled_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_orders_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "purchase_orders_reference_unique" ON "purchase_orders"("reference");
CREATE INDEX "purchase_orders_vendor_idx" ON "purchase_orders"("vendor_id", "country_code", "created_at");
CREATE INDEX "purchase_orders_status_idx" ON "purchase_orders"("status", "created_at");

ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_vendor_fk" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_country_fk" FOREIGN KEY ("country_code") REFERENCES "countries"("code") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_creator_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_responder_fk" FOREIGN KEY ("responded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

CREATE TABLE "purchase_order_lines" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "purchase_order_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_cost_minor" INTEGER NOT NULL,

    CONSTRAINT "purchase_order_lines_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "purchase_order_lines_amounts_check" CHECK ("quantity" > 0 AND "unit_cost_minor" > 0)
);

CREATE UNIQUE INDEX "purchase_order_lines_product_unique" ON "purchase_order_lines"("purchase_order_id", "product_id");

ALTER TABLE "purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_order_fk" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
ALTER TABLE "purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_product_fk" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

ALTER TABLE "inbound_shipments" ADD COLUMN "purchase_order_id" UUID;
CREATE INDEX "inbound_purchase_order_idx" ON "inbound_shipments"("purchase_order_id");
ALTER TABLE "inbound_shipments" ADD CONSTRAINT "inbound_shipments_purchase_order_id_fk" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
