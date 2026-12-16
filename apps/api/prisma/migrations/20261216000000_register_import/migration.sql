-- Room for Green Award's own register (companies, ships, owners, standing) and the ship waste register, which were
-- static files in the console until now. The records themselves come in with `npm run db:import:register`.

-- CreateEnum
CREATE TYPE "gaf"."CompanyState" AS ENUM ('active', 'inactive', 'withdrawn');

-- AlterTable
ALTER TABLE "gaf"."companies" ADD COLUMN "state" "gaf"."CompanyState" NOT NULL DEFAULT 'active', ADD COLUMN "external_ref" TEXT;
ALTER TABLE "gaf"."vessels" ADD COLUMN "owner" TEXT, ADD COLUMN "active" BOOLEAN NOT NULL DEFAULT true, ADD COLUMN "external_ref" TEXT;
ALTER TABLE "gaf"."client_contacts" ALTER COLUMN "email" DROP NOT NULL;

-- DropIndex
DROP INDEX "gaf"."companies_scheme_name_key";
DROP INDEX "gaf"."certificates_number_key";

-- CreateIndex
CREATE INDEX "companies_scheme_name_idx" ON "gaf"."companies"("scheme", "name");
CREATE UNIQUE INDEX "companies_scheme_external_ref_key" ON "gaf"."companies"("scheme", "external_ref");
CREATE UNIQUE INDEX "certificates_scheme_number_key" ON "gaf"."certificates"("scheme", "number");
CREATE UNIQUE INDEX "vessels_scheme_external_ref_key" ON "gaf"."vessels"("scheme", "external_ref");

-- CreateTable
CREATE TABLE "gaf"."ship_waste_criteria" (
    "number" INTEGER NOT NULL,
    "code" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "annex" TEXT NOT NULL,
    "mandatory" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "ship_waste_criteria_pkey" PRIMARY KEY ("number")
);

-- CreateTable
CREATE TABLE "gaf"."ship_waste_verifications" (
    "id" UUID NOT NULL,
    "imo" TEXT NOT NULL,
    "name" TEXT,
    "ship_type" TEXT,
    "company_name" TEXT,
    "company_id" UUID,
    "vessel_id" UUID,
    "issued_on" DATE NOT NULL,
    "valid_until" DATE NOT NULL,
    "met" INTEGER[],
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ship_waste_verifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ship_waste_criteria_code_key" ON "gaf"."ship_waste_criteria"("code");
CREATE UNIQUE INDEX "ship_waste_verifications_imo_issued_on_key" ON "gaf"."ship_waste_verifications"("imo", "issued_on");
CREATE INDEX "ship_waste_verifications_company_id_idx" ON "gaf"."ship_waste_verifications"("company_id");
CREATE INDEX "ship_waste_verifications_vessel_id_idx" ON "gaf"."ship_waste_verifications"("vessel_id");

-- AddForeignKey
ALTER TABLE "gaf"."ship_waste_verifications" ADD CONSTRAINT "ship_waste_verifications_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "gaf"."companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "gaf"."ship_waste_verifications" ADD CONSTRAINT "ship_waste_verifications_vessel_id_fkey" FOREIGN KEY ("vessel_id") REFERENCES "gaf"."vessels"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Rules Prisma cannot express. Company names stay unique among companies added here; imported ones may repeat.
CREATE UNIQUE INDEX "companies_own_name_key" ON "gaf"."companies" ("scheme", "name") WHERE "external_ref" IS NULL;
ALTER TABLE "gaf"."client_contacts" ADD CONSTRAINT "client_contacts_access_email" CHECK ("access" = 'None' OR "email" IS NOT NULL);
ALTER TABLE "gaf"."ship_waste_verifications" ADD CONSTRAINT "ship_waste_verifications_dates" CHECK ("valid_until" > "issued_on");
