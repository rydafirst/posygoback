ALTER TABLE "product_country_prices"
  ADD COLUMN "units_available" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "minimum_order_units" INTEGER,
  ADD COLUMN "ship_readiness" VARCHAR(20) NOT NULL DEFAULT 'READY_NOW',
  ADD COLUMN "offer_updated_at" TIMESTAMPTZ(6);

ALTER TABLE "product_country_prices"
  ADD CONSTRAINT "product_country_prices_units_available_check" CHECK ("units_available" >= 0),
  ADD CONSTRAINT "product_country_prices_minimum_order_check" CHECK ("minimum_order_units" IS NULL OR "minimum_order_units" >= 1),
  ADD CONSTRAINT "product_country_prices_ship_readiness_check" CHECK ("ship_readiness" IN ('READY_NOW', 'WITHIN_A_WEEK', 'WITHIN_A_MONTH', 'OVER_A_MONTH'));
