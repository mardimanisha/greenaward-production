-- The Ship Waste module's steps after an application is accepted, or after staff start one for a certified ship.
-- AlterTable
ALTER TABLE "gaf"."ship_waste_verifications" ALTER COLUMN "issued_on" DROP NOT NULL,
ALTER COLUMN "valid_until" DROP NOT NULL,
ADD COLUMN     "na" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
ADD COLUMN     "remarks" TEXT,
ADD COLUMN     "application_id" UUID,
ADD COLUMN     "started_on" DATE,
ADD COLUMN     "visit_on" DATE,
ADD COLUMN     "port" TEXT,
ADD COLUMN     "verifier_id" UUID,
ADD COLUMN     "verified_on" DATE,
ADD COLUMN     "assessor_id" UUID,
ADD COLUMN     "assessed_on" DATE,
ADD COLUMN     "approver_id" UUID,
ADD COLUMN     "approved_on" DATE,
ADD COLUMN     "client_agrees" BOOLEAN,
ADD COLUMN     "client_on" DATE,
ADD COLUMN     "published_on" DATE,
ADD COLUMN     "closed_on" DATE,
ADD COLUMN     "closed_note" TEXT,
ADD COLUMN     "return_note" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "ship_waste_verifications_application_id_key" ON "gaf"."ship_waste_verifications"("application_id");

-- AddForeignKey
ALTER TABLE "gaf"."ship_waste_verifications" ADD CONSTRAINT "ship_waste_verifications_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "gaf"."applications"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Rules Prisma cannot express. A ship has one verification under way at a time, and a report has both its dates.
CREATE UNIQUE INDEX "ship_waste_verifications_open_key" ON "gaf"."ship_waste_verifications" ("imo") WHERE "issued_on" IS NULL AND "closed_on" IS NULL;
ALTER TABLE "gaf"."ship_waste_verifications" ADD CONSTRAINT "ship_waste_verifications_issued" CHECK (("issued_on" IS NULL) = ("valid_until" IS NULL) AND ("issued_on" IS NOT NULL OR "started_on" IS NOT NULL));

-- Applications accepted before these steps existed continue at the onboard verification.
INSERT INTO "gaf"."ship_waste_verifications" ("id", "imo", "name", "ship_type", "company_name", "company_id", "vessel_id", "met", "application_id", "started_on")
SELECT DISTINCT ON (v."ref") gen_random_uuid(), v."ref", v."name", t."code", c."name", c."id", v."id", ARRAY[]::INTEGER[], a."id", CURRENT_DATE
FROM "gaf"."applications" a
JOIN "gaf"."vessels" v ON v."id" = a."vessel_id"
JOIN "gaf"."ship_types" t ON t."id" = v."ship_type_id"
JOIN "gaf"."companies" c ON c."id" = a."company_id"
WHERE a."programme" = 'ship-waste' AND a."status" = 'In progress' AND a."stage" > 1
ORDER BY v."ref", a."submitted_at" DESC;
