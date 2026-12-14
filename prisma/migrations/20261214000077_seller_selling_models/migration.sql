ALTER TABLE "vendor_countries" ADD COLUMN "commercial_model" "commercial_model" NOT NULL DEFAULT 'FULFILMENT';

UPDATE "vendor_countries" AS vc
SET "commercial_model" = 'WHOLESALE'
FROM "countries" AS c
WHERE c."code" = vc."country_code"
  AND c."commercial_model" = 'WHOLESALE'
  AND vc."vat_verified_at" IS NULL
  AND (
    EXISTS (SELECT 1 FROM "product_country_prices" AS p WHERE p."vendor_id" = vc."vendor_id" AND p."country_code" = vc."country_code")
    OR EXISTS (SELECT 1 FROM "purchase_orders" AS po WHERE po."vendor_id" = vc."vendor_id" AND po."country_code" = vc."country_code")
    OR EXISTS (
      SELECT 1 FROM "stock_lots" AS sl JOIN "warehouses" AS w ON w."id" = sl."warehouse_id"
      WHERE sl."vendor_id" = vc."vendor_id" AND sl."owner" = 'POSYGO' AND w."country_code" = vc."country_code"
    )
  );

ALTER TABLE "vendor_countries" ALTER COLUMN "commercial_model" DROP DEFAULT;
