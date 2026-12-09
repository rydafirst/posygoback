ALTER TABLE "purchase_orders" ADD COLUMN "warehouse_id" UUID;

ALTER TABLE "purchase_orders"
  ADD CONSTRAINT "purchase_orders_warehouse_fk" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

UPDATE "purchase_orders" po
SET "warehouse_id" = linked."warehouse_id"
FROM (
  SELECT DISTINCT ON ("purchase_order_id") "purchase_order_id", "warehouse_id"
  FROM "inbound_shipments"
  WHERE "purchase_order_id" IS NOT NULL AND "status" <> 'CANCELLED'
  ORDER BY "purchase_order_id", "created_at"
) linked
WHERE po."id" = linked."purchase_order_id" AND po."warehouse_id" IS NULL;

UPDATE "purchase_orders" po
SET "warehouse_id" = only_hub."id"
FROM (
  SELECT "country_code", (array_agg("id"))[1] AS "id"
  FROM "warehouses"
  WHERE "active"
  GROUP BY "country_code"
  HAVING count(*) = 1
) only_hub
WHERE po."country_code" = only_hub."country_code" AND po."warehouse_id" IS NULL;
