-- Company-to-vessel access: a company contact covers all the company's vessels (as before) or only some of them.

-- AlterTable
ALTER TABLE "gaf"."client_contacts" ADD COLUMN "all_vessels" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "gaf"."client_contact_vessels" (
    "contact_id" UUID NOT NULL,
    "vessel_id" UUID NOT NULL,

    CONSTRAINT "client_contact_vessels_pkey" PRIMARY KEY ("contact_id","vessel_id")
);

-- CreateIndex
CREATE INDEX "client_contact_vessels_vessel_id_idx" ON "gaf"."client_contact_vessels"("vessel_id");

-- AddForeignKey
ALTER TABLE "gaf"."client_contact_vessels" ADD CONSTRAINT "client_contact_vessels_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "gaf"."client_contacts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "gaf"."client_contact_vessels" ADD CONSTRAINT "client_contact_vessels_vessel_id_fkey" FOREIGN KEY ("vessel_id") REFERENCES "gaf"."vessels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Rule Prisma cannot express: a contact can only be given vessels of its own company.
CREATE FUNCTION "gaf".client_contact_vessel_company() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "gaf"."client_contacts" c JOIN "gaf"."vessels" v ON v."company_id" = c."company_id"
    WHERE c."id" = NEW."contact_id" AND v."id" = NEW."vessel_id"
  ) THEN
    RAISE EXCEPTION 'client_contact_vessels: the vessel belongs to another company';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER client_contact_vessels_company BEFORE INSERT OR UPDATE ON "gaf"."client_contact_vessels" FOR EACH ROW EXECUTE FUNCTION "gaf".client_contact_vessel_company();
