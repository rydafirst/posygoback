ALTER TABLE "vendor_countries"
  ADD COLUMN "vat_requested_at" TIMESTAMPTZ(6),
  ADD COLUMN "vat_verified_at" TIMESTAMPTZ(6),
  ADD COLUMN "vat_verified_by" UUID,
  ADD COLUMN "vat_rejected_reason" VARCHAR(500);

ALTER TABLE "vendor_countries"
  ADD CONSTRAINT "vendor_countries_vat_verifier_fk" FOREIGN KEY ("vat_verified_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

