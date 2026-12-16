-- Client Portal records: client contacts and portal access, applications and their steps, certificates, invoices,
-- CO2 reports and documents; client-facing fields on audits and findings.

-- CreateEnum
CREATE TYPE "gaf"."PortalAccess" AS ENUM ('None', 'Invited', 'Active', 'Deactivated');

-- CreateEnum
CREATE TYPE "gaf"."ApplicationStatus" AS ENUM ('Submitted', 'In progress', 'Action needed', 'Certified', 'Withdrawn', 'Declined');

-- CreateEnum
CREATE TYPE "gaf"."AuditConfirmation" AS ENUM ('Proposed', 'Confirmed', 'Change requested');

-- CreateEnum
CREATE TYPE "gaf"."InvoiceStatus" AS ENUM ('Open', 'Paid', 'Cancelled');

-- CreateEnum
CREATE TYPE "gaf"."Co2Status" AS ENUM ('Submitted', 'Verified');

-- AlterEnum
ALTER TYPE "gaf"."FindingStatus" ADD VALUE 'Responded';

-- AlterTable
ALTER TABLE "gaf"."companies" ADD COLUMN     "address" TEXT,
ADD COLUMN     "email" TEXT,
ADD COLUMN     "imo_number" TEXT,
ADD COLUMN     "invoice_address" TEXT,
ADD COLUMN     "invoice_email" TEXT,
ADD COLUMN     "phone" TEXT,
ADD COLUMN     "postal_address" TEXT,
ADD COLUMN     "registration" TEXT,
ADD COLUMN     "vat" TEXT,
ADD COLUMN     "website" TEXT;

-- AlterTable
ALTER TABLE "gaf"."vessels" ADD COLUMN     "built" INTEGER,
ADD COLUMN     "details" JSONB,
ADD COLUMN     "home_port" TEXT;

-- AlterTable
ALTER TABLE "gaf"."audits" ADD COLUMN     "application_id" UUID,
ADD COLUMN     "confirmation" "gaf"."AuditConfirmation" NOT NULL DEFAULT 'Proposed',
ADD COLUMN     "confirmed_at" TIMESTAMPTZ,
ADD COLUMN     "days" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "place" TEXT,
ADD COLUMN     "request_note" TEXT,
ADD COLUMN     "requested_date" DATE;

-- AlterTable
ALTER TABLE "gaf"."findings" ADD COLUMN     "closed_note" TEXT,
ADD COLUMN     "responded_at" TIMESTAMPTZ,
ADD COLUMN     "responded_by" UUID,
ADD COLUMN     "response" TEXT;

-- CreateTable
CREATE TABLE "gaf"."client_contacts" (
    "id" UUID NOT NULL,
    "scheme" "gaf"."Scheme" NOT NULL,
    "company_id" UUID NOT NULL,
    "user_id" UUID,
    "name" TEXT NOT NULL,
    "role" TEXT,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "main" BOOLEAN NOT NULL DEFAULT false,
    "access" "gaf"."PortalAccess" NOT NULL DEFAULT 'None',
    "invited_at" TIMESTAMPTZ,
    "last_sign_in" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "client_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gaf"."applications" (
    "id" UUID NOT NULL,
    "scheme" "gaf"."Scheme" NOT NULL,
    "ref" TEXT NOT NULL,
    "company_id" UUID NOT NULL,
    "vessel_id" UUID NOT NULL,
    "programme" TEXT NOT NULL,
    "status" "gaf"."ApplicationStatus" NOT NULL DEFAULT 'Submitted',
    "stage" INTEGER NOT NULL DEFAULT 0,
    "office_needed" BOOLEAN NOT NULL DEFAULT false,
    "answers" JSONB NOT NULL,
    "form" JSONB NOT NULL,
    "contact_name" TEXT,
    "submitted_by" UUID,
    "submitted_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gaf"."application_steps" (
    "application_id" UUID NOT NULL,
    "step" INTEGER NOT NULL,
    "done_on" DATE NOT NULL,
    "note" TEXT,
    "done_by" UUID,

    CONSTRAINT "application_steps_pkey" PRIMARY KEY ("application_id","step")
);

-- CreateTable
CREATE TABLE "gaf"."certificates" (
    "id" UUID NOT NULL,
    "scheme" "gaf"."Scheme" NOT NULL,
    "number" TEXT NOT NULL,
    "scope" "gaf"."Scope" NOT NULL,
    "company_id" UUID NOT NULL,
    "vessel_id" UUID,
    "application_id" UUID,
    "audit_id" UUID,
    "issued_on" DATE NOT NULL,
    "expires_on" DATE NOT NULL,
    "next_survey_on" DATE,
    "withdrawn_at" TIMESTAMPTZ,
    "withdrawn_note" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "certificates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gaf"."invoices" (
    "id" UUID NOT NULL,
    "scheme" "gaf"."Scheme" NOT NULL,
    "number" TEXT NOT NULL,
    "company_id" UUID NOT NULL,
    "vessel_id" UUID,
    "application_id" UUID,
    "issued_on" DATE NOT NULL,
    "due_on" DATE NOT NULL,
    "description" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'EUR',
    "status" "gaf"."InvoiceStatus" NOT NULL DEFAULT 'Open',
    "paid_on" DATE,
    "reminded_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gaf"."co2_reports" (
    "id" UUID NOT NULL,
    "scheme" "gaf"."Scheme" NOT NULL,
    "company_id" UUID NOT NULL,
    "vessel_id" UUID NOT NULL,
    "period" TEXT NOT NULL,
    "fuel" TEXT NOT NULL,
    "fuel_tonnes" DECIMAL(12,3) NOT NULL,
    "distance" DECIMAL(12,1) NOT NULL,
    "co2_tonnes" DECIMAL(12,3) NOT NULL,
    "status" "gaf"."Co2Status" NOT NULL DEFAULT 'Submitted',
    "label" TEXT,
    "submitted_by" UUID,
    "verified_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "co2_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gaf"."documents" (
    "id" UUID NOT NULL,
    "scheme" "gaf"."Scheme" NOT NULL,
    "company_id" UUID NOT NULL,
    "application_id" UUID,
    "finding_id" UUID,
    "name" TEXT NOT NULL,
    "content_type" TEXT,
    "size" INTEGER,
    "storage_key" TEXT,
    "uploaded_by" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "documents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "client_contacts_user_id_idx" ON "gaf"."client_contacts"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "client_contacts_company_id_email_key" ON "gaf"."client_contacts"("company_id", "email");

-- CreateIndex
CREATE UNIQUE INDEX "client_contacts_scheme_user_id_key" ON "gaf"."client_contacts"("scheme", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "applications_ref_key" ON "gaf"."applications"("ref");

-- CreateIndex
CREATE INDEX "applications_scheme_status_idx" ON "gaf"."applications"("scheme", "status");

-- CreateIndex
CREATE INDEX "applications_company_id_idx" ON "gaf"."applications"("company_id");

-- CreateIndex
CREATE INDEX "applications_vessel_id_idx" ON "gaf"."applications"("vessel_id");

-- CreateIndex
CREATE UNIQUE INDEX "certificates_number_key" ON "gaf"."certificates"("number");

-- CreateIndex
CREATE INDEX "certificates_company_id_idx" ON "gaf"."certificates"("company_id");

-- CreateIndex
CREATE INDEX "certificates_vessel_id_idx" ON "gaf"."certificates"("vessel_id");

-- CreateIndex
CREATE INDEX "certificates_scheme_expires_on_idx" ON "gaf"."certificates"("scheme", "expires_on");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_number_key" ON "gaf"."invoices"("number");

-- CreateIndex
CREATE INDEX "invoices_company_id_idx" ON "gaf"."invoices"("company_id");

-- CreateIndex
CREATE INDEX "invoices_scheme_status_idx" ON "gaf"."invoices"("scheme", "status");

-- CreateIndex
CREATE INDEX "co2_reports_company_id_idx" ON "gaf"."co2_reports"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "co2_reports_vessel_id_period_key" ON "gaf"."co2_reports"("vessel_id", "period");

-- CreateIndex
CREATE UNIQUE INDEX "documents_storage_key_key" ON "gaf"."documents"("storage_key");

-- CreateIndex
CREATE INDEX "documents_application_id_idx" ON "gaf"."documents"("application_id");

-- CreateIndex
CREATE INDEX "documents_finding_id_idx" ON "gaf"."documents"("finding_id");

-- CreateIndex
CREATE INDEX "audits_application_id_idx" ON "gaf"."audits"("application_id");

-- AddForeignKey
ALTER TABLE "gaf"."audits" ADD CONSTRAINT "audits_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "gaf"."applications"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."client_contacts" ADD CONSTRAINT "client_contacts_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "gaf"."companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."applications" ADD CONSTRAINT "applications_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "gaf"."companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."applications" ADD CONSTRAINT "applications_vessel_id_fkey" FOREIGN KEY ("vessel_id") REFERENCES "gaf"."vessels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."application_steps" ADD CONSTRAINT "application_steps_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "gaf"."applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."certificates" ADD CONSTRAINT "certificates_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "gaf"."companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."certificates" ADD CONSTRAINT "certificates_vessel_id_fkey" FOREIGN KEY ("vessel_id") REFERENCES "gaf"."vessels"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."certificates" ADD CONSTRAINT "certificates_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "gaf"."applications"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."certificates" ADD CONSTRAINT "certificates_audit_id_fkey" FOREIGN KEY ("audit_id") REFERENCES "gaf"."audits"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."invoices" ADD CONSTRAINT "invoices_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "gaf"."companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."invoices" ADD CONSTRAINT "invoices_vessel_id_fkey" FOREIGN KEY ("vessel_id") REFERENCES "gaf"."vessels"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."invoices" ADD CONSTRAINT "invoices_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "gaf"."applications"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."co2_reports" ADD CONSTRAINT "co2_reports_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "gaf"."companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."co2_reports" ADD CONSTRAINT "co2_reports_vessel_id_fkey" FOREIGN KEY ("vessel_id") REFERENCES "gaf"."vessels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."documents" ADD CONSTRAINT "documents_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "gaf"."companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."documents" ADD CONSTRAINT "documents_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "gaf"."applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."documents" ADD CONSTRAINT "documents_finding_id_fkey" FOREIGN KEY ("finding_id") REFERENCES "gaf"."findings"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------------------------------
-- Rules Prisma cannot express. Written by hand; keep them when the schema changes.
-- ---------------------------------------------------------------------------------------------------

-- Contact emails are stored in lower case; a company has at most one main contact.
ALTER TABLE "gaf"."client_contacts" ADD CONSTRAINT "client_contacts_email_lower" CHECK ("email" = lower("email"));
CREATE UNIQUE INDEX "client_contacts_one_main" ON "gaf"."client_contacts" ("company_id") WHERE "main";
-- A contact who can sign in, or has been invited, needs a sign-in user id once Active.
ALTER TABLE "gaf"."client_contacts" ADD CONSTRAINT "client_contacts_active_user" CHECK ("access" <> 'Active' OR "user_id" IS NOT NULL);

-- Steps, days and amounts are never negative; dates come in the right order.
ALTER TABLE "gaf"."applications" ADD CONSTRAINT "applications_stage" CHECK ("stage" >= 0);
ALTER TABLE "gaf"."application_steps" ADD CONSTRAINT "application_steps_step" CHECK ("step" >= 0);
ALTER TABLE "gaf"."audits" ADD CONSTRAINT "audits_days" CHECK ("days" >= 1);
ALTER TABLE "gaf"."audits" ADD CONSTRAINT "audits_change_request" CHECK ("confirmation" <> 'Change requested' OR "requested_date" IS NOT NULL);
ALTER TABLE "gaf"."certificates" ADD CONSTRAINT "certificates_dates" CHECK ("expires_on" > "issued_on");
-- An office certificate has no vessel; a ship certificate has one.
ALTER TABLE "gaf"."certificates" ADD CONSTRAINT "certificates_scope_vessel" CHECK (("scope" = 'office') = ("vessel_id" IS NULL));
ALTER TABLE "gaf"."invoices" ADD CONSTRAINT "invoices_amount" CHECK ("amount" >= 0);
ALTER TABLE "gaf"."invoices" ADD CONSTRAINT "invoices_dates" CHECK ("due_on" >= "issued_on");
ALTER TABLE "gaf"."invoices" ADD CONSTRAINT "invoices_paid" CHECK (("status" = 'Paid') = ("paid_on" IS NOT NULL));
ALTER TABLE "gaf"."co2_reports" ADD CONSTRAINT "co2_reports_figures" CHECK ("fuel_tonnes" >= 0 AND "distance" >= 0 AND "co2_tonnes" >= 0);
ALTER TABLE "gaf"."documents" ADD CONSTRAINT "documents_size" CHECK ("size" IS NULL OR "size" >= 0);

-- A client record stays in its company's workspace: the company, and the vessel if there is one, have the same scheme.
-- This keeps Seagoing and Inland apart even if the API has a mistake.
CREATE FUNCTION "gaf".client_record_scheme() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  rec jsonb := to_jsonb(NEW);
  vid uuid := (rec ->> 'vessel_id')::uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "gaf"."companies" WHERE "id" = NEW."company_id" AND "scheme" = NEW."scheme") THEN
    RAISE EXCEPTION '% record and its company are in different workspaces', TG_TABLE_NAME;
  END IF;
  IF vid IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "gaf"."vessels" WHERE "id" = vid AND "scheme" = NEW."scheme") THEN
    RAISE EXCEPTION '% record and its vessel are in different workspaces', TG_TABLE_NAME;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER client_contacts_scheme BEFORE INSERT OR UPDATE ON "gaf"."client_contacts" FOR EACH ROW EXECUTE FUNCTION "gaf".client_record_scheme();
CREATE TRIGGER applications_scheme BEFORE INSERT OR UPDATE ON "gaf"."applications" FOR EACH ROW EXECUTE FUNCTION "gaf".client_record_scheme();
CREATE TRIGGER certificates_scheme BEFORE INSERT OR UPDATE ON "gaf"."certificates" FOR EACH ROW EXECUTE FUNCTION "gaf".client_record_scheme();
CREATE TRIGGER invoices_scheme BEFORE INSERT OR UPDATE ON "gaf"."invoices" FOR EACH ROW EXECUTE FUNCTION "gaf".client_record_scheme();
CREATE TRIGGER co2_reports_scheme BEFORE INSERT OR UPDATE ON "gaf"."co2_reports" FOR EACH ROW EXECUTE FUNCTION "gaf".client_record_scheme();
CREATE TRIGGER documents_scheme BEFORE INSERT OR UPDATE ON "gaf"."documents" FOR EACH ROW EXECUTE FUNCTION "gaf".client_record_scheme();
