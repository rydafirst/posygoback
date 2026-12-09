INSERT INTO "storefronts" ("vendor_id", "slug", "display_name")
SELECT
  v."id",
  rtrim(left(coalesce(nullif(trim(BOTH '-' FROM regexp_replace(lower(v."business_name"), '[^a-z0-9]+', '-', 'g')), ''), 'brand'), 33), '-') || '-' || left(v."id"::text, 6),
  left(v."business_name", 80)
FROM "vendors" v
WHERE NOT EXISTS (SELECT 1 FROM "storefronts" s WHERE s."vendor_id" = v."id")
  AND EXISTS (SELECT 1 FROM "product_country_prices" p WHERE p."vendor_id" = v."id" AND p."approved_at" IS NOT NULL);
