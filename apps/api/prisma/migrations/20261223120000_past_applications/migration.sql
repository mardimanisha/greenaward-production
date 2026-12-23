-- Applications from Green Award's Access databases (dates and remarks only), kept apart from the applications made in this system.
-- CreateTable
CREATE TABLE "gaf"."past_applications" (
    "id" UUID NOT NULL,
    "scheme" "gaf"."Scheme" NOT NULL,
    "external_ref" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "ga_code" TEXT,
    "vessel_id" UUID,
    "company_id" UUID,
    "ship_name" TEXT,
    "ship_ref" TEXT,
    "company_name" TEXT,
    "preliminary_on" DATE,
    "applied_on" DATE,
    "documents_received_on" DATE,
    "documents_checked_on" DATE,
    "documents_checked_by" TEXT,
    "documents_checked" BOOLEAN NOT NULL DEFAULT false,
    "invoice_on" DATE,
    "invoice_number" TEXT,
    "certified_on" DATE,
    "remark" TEXT,
    "source" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "past_applications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "past_applications_vessel_id_idx" ON "gaf"."past_applications"("vessel_id");

-- CreateIndex
CREATE INDEX "past_applications_company_id_idx" ON "gaf"."past_applications"("company_id");

-- CreateIndex
CREATE INDEX "past_applications_scheme_applied_on_idx" ON "gaf"."past_applications"("scheme", "applied_on");

-- CreateIndex
CREATE UNIQUE INDEX "past_applications_scheme_external_ref_key" ON "gaf"."past_applications"("scheme", "external_ref");

-- AddForeignKey
ALTER TABLE "gaf"."past_applications" ADD CONSTRAINT "past_applications_vessel_id_fkey" FOREIGN KEY ("vessel_id") REFERENCES "gaf"."vessels"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."past_applications" ADD CONSTRAINT "past_applications_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "gaf"."companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

