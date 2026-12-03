CREATE TABLE "publishable_keys" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "vendor_id" UUID NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "key_id" CHAR(24) NOT NULL,
    "allowed_origins" TEXT[],
    "created_by" UUID NOT NULL,
    "last_used_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "publishable_keys_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "publishable_keys_key_id_unique" ON "publishable_keys"("key_id");
CREATE INDEX "publishable_keys_vendor_idx" ON "publishable_keys"("vendor_id", "revoked_at");
ALTER TABLE "publishable_keys" ADD CONSTRAINT "publishable_keys_vendor_fk" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "publishable_keys" ADD CONSTRAINT "publishable_keys_creator_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
