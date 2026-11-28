CREATE TABLE "vendor_country_requirements" (
    "vendor_id" UUID NOT NULL,
    "country_code" CHAR(2) NOT NULL,
    "key" VARCHAR(40) NOT NULL,
    "value" VARCHAR(200),
    "not_required" BOOLEAN NOT NULL DEFAULT false,
    "updated_by" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vendor_country_requirements_pk" PRIMARY KEY ("vendor_id","country_code","key")
);

ALTER TABLE "vendor_country_requirements" ADD CONSTRAINT "vendor_country_requirements_vendor_country_fk" FOREIGN KEY ("vendor_id", "country_code") REFERENCES "vendor_countries"("vendor_id", "country_code") ON DELETE CASCADE ON UPDATE NO ACTION;
