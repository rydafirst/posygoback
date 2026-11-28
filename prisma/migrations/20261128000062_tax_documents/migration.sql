ALTER TYPE "file_purpose" ADD VALUE 'COMPLIANCE_DOCUMENT';

CREATE TABLE "tax_documents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "obligation_id" UUID NOT NULL,
    "file_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "uploaded_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tax_documents_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "tax_documents_file_id_unique" ON "tax_documents"("file_id");
CREATE INDEX "tax_documents_obligation_idx" ON "tax_documents"("obligation_id");

ALTER TABLE "tax_documents" ADD CONSTRAINT "tax_documents_obligation_fk" FOREIGN KEY ("obligation_id") REFERENCES "tax_obligations"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
ALTER TABLE "tax_documents" ADD CONSTRAINT "tax_documents_file_fk" FOREIGN KEY ("file_id") REFERENCES "stored_files"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
