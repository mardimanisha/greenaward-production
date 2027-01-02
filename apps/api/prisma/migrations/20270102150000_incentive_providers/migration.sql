-- The ports and service providers that give certified ships an incentive, with the text of each incentive.
-- CreateTable
CREATE TABLE "gaf"."incentive_providers" (
    "id" UUID NOT NULL,
    "scheme" "gaf"."Scheme" NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "incentive" TEXT NOT NULL,
    "ship_types" TEXT[],
    "address" TEXT,
    "country" TEXT,
    "phone" TEXT,
    "website" TEXT,
    "contact" TEXT,
    "info" TEXT,
    "email" TEXT,
    "amendments" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "note" TEXT,
    "updated_on" DATE NOT NULL,
    "updated_by" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "incentive_providers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "incentive_providers_scheme_name_key" ON "gaf"."incentive_providers"("scheme", "name");
