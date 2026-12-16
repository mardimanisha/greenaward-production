-- Contacts for one ship or vessel, on top of the company's contacts.

-- CreateTable
CREATE TABLE "gaf"."vessel_contacts" (
    "id" UUID NOT NULL,
    "scheme" "gaf"."Scheme" NOT NULL,
    "vessel_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "main" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "vessel_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "vessel_contacts_vessel_id_email_key" ON "gaf"."vessel_contacts"("vessel_id", "email");

-- AddForeignKey
ALTER TABLE "gaf"."vessel_contacts" ADD CONSTRAINT "vessel_contacts_vessel_id_fkey" FOREIGN KEY ("vessel_id") REFERENCES "gaf"."vessels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Rules Prisma cannot express: lower-case emails, one main contact per ship, and the contact stays in its ship's workspace.
ALTER TABLE "gaf"."vessel_contacts" ADD CONSTRAINT "vessel_contacts_email_lower" CHECK ("email" = lower("email"));
CREATE UNIQUE INDEX "vessel_contacts_one_main" ON "gaf"."vessel_contacts" ("vessel_id") WHERE "main";
CREATE FUNCTION "gaf".vessel_contact_scheme() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "gaf"."vessels" WHERE "id" = NEW."vessel_id" AND "scheme" = NEW."scheme") THEN
    RAISE EXCEPTION 'vessel_contacts record and its vessel are in different workspaces';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER vessel_contacts_scheme BEFORE INSERT OR UPDATE ON "gaf"."vessel_contacts" FOR EACH ROW EXECUTE FUNCTION "gaf".vessel_contact_scheme();
