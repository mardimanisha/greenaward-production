-- The GHG label of a Seagoing ship per year (fuel data, decision, steps with the client), and the share from which Level 2 is given.
-- CreateTable
CREATE TABLE "gaf"."ghg_records" (
    "id" UUID NOT NULL,
    "scheme" "gaf"."Scheme" NOT NULL,
    "vessel_id" UUID NOT NULL,
    "year" INTEGER NOT NULL,
    "engine" TEXT,
    "new_ship" BOOLEAN NOT NULL DEFAULT false,
    "dogo" DECIMAL(12,3),
    "lfo" DECIMAL(12,3),
    "hfo" DECIMAL(12,3),
    "lpg_propane" DECIMAL(12,3),
    "lpg_butane" DECIMAL(12,3),
    "lng" DECIMAL(12,3),
    "methanol" DECIMAL(12,3),
    "ethanol" DECIMAL(12,3),
    "method" TEXT,
    "verifier" TEXT,
    "period_from" DATE,
    "period_to" DATE,
    "cii" DECIMAL(8,3),
    "other_source" TEXT,
    "other_share" DECIMAL(5,2),
    "methane" TEXT,
    "requested_on" DATE,
    "received_on" DATE,
    "refused_on" DATE,
    "excluded_on" DATE,
    "assessed_on" DATE,
    "assessed_by" TEXT,
    "label" TEXT,
    "suggested" TEXT,
    "level2_from" DECIMAL(5,2),
    "reason" TEXT,
    "informed_on" DATE,
    "consent_asked_on" DATE,
    "consent" TEXT,
    "consent_on" DATE,
    "published_on" DATE,
    "note" TEXT,
    "updated_on" DATE NOT NULL,
    "updated_by" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ghg_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gaf"."ghg_settings" (
    "scheme" "gaf"."Scheme" NOT NULL,
    "level2_from" DECIMAL(5,2) NOT NULL,
    "updated_by" UUID,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ghg_settings_pkey" PRIMARY KEY ("scheme")
);

-- CreateIndex
CREATE INDEX "ghg_records_scheme_year_idx" ON "gaf"."ghg_records"("scheme", "year");

-- CreateIndex
CREATE UNIQUE INDEX "ghg_records_vessel_id_year_key" ON "gaf"."ghg_records"("vessel_id", "year");

-- AddForeignKey
ALTER TABLE "gaf"."ghg_records" ADD CONSTRAINT "ghg_records_vessel_id_fkey" FOREIGN KEY ("vessel_id") REFERENCES "gaf"."vessels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

