ALTER TABLE "shopify_shops" ADD COLUMN "refresh_token_encrypted" TEXT,
ADD COLUMN "access_token_expires_at" TIMESTAMPTZ(6),
ADD COLUMN "refresh_token_expires_at" TIMESTAMPTZ(6);
