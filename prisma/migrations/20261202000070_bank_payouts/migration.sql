ALTER TABLE "vendor_payout_accounts"
  ADD COLUMN "bank_code" VARCHAR(20),
  ADD COLUMN "bank_name" VARCHAR(120),
  ADD COLUMN "account_name" VARCHAR(120),
  ADD COLUMN "account_number_encrypted" TEXT;

ALTER TABLE "vendor_payout_accounts"
  ADD CONSTRAINT "vendor_payout_accounts_bank_details_complete" CHECK (
    ("bank_code" IS NULL AND "bank_name" IS NULL AND "account_name" IS NULL AND "account_number_encrypted" IS NULL)
    OR ("bank_code" IS NOT NULL AND "bank_name" IS NOT NULL AND "account_name" IS NOT NULL AND "account_number_encrypted" IS NOT NULL)
  );

ALTER TABLE "storefront_orders" ADD COLUMN "payout_attempt" INTEGER NOT NULL DEFAULT 0;
