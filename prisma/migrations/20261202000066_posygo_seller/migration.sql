CREATE TYPE "seller_of_record" AS ENUM ('VENDOR', 'POSYGO');

ALTER TABLE "storefront_orders" ADD COLUMN "seller_of_record" "seller_of_record" NOT NULL DEFAULT 'VENDOR';

ALTER TABLE "orders" ADD COLUMN "stock_owner" "stock_owner" NOT NULL DEFAULT 'VENDOR';
