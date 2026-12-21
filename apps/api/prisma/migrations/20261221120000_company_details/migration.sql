-- More than one email address per company, and the ship types a company is registered for.
ALTER TABLE "gaf"."companies"
  ADD COLUMN "more_emails" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "more_invoice_emails" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "ship_types" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- A ship's own invoice addresses.
ALTER TABLE "gaf"."vessels" ADD COLUMN "invoice_emails" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- One name may be registered twice when the ship types differ (e.g. a manager with a tanker and a bulk carrier company).
DROP INDEX "gaf"."companies_own_name_key";
CREATE UNIQUE INDEX "companies_own_name_key" ON "gaf"."companies" ("scheme", "name", "ship_types") WHERE "external_ref" IS NULL;
