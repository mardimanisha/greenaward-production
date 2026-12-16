-- Certificates in the staff console: level, GHG label, versions, extensions, review and send dates, and the events
-- (issued, extension, date change, revoked) the monthly amendment list is made of.

-- AlterTable
ALTER TABLE "gaf"."certificates"
  ADD COLUMN "level" TEXT,
  ADD COLUMN "ghg_label" TEXT,
  ADD COLUMN "intermediate" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "extended_to" DATE,
  ADD COLUMN "reviewed_on" DATE,
  ADD COLUMN "sent_on" DATE;

-- CreateTable
CREATE TABLE "gaf"."certificate_events" (
    "id" UUID NOT NULL,
    "certificate_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "happened_on" DATE NOT NULL,
    "from_on" DATE,
    "to_on" DATE,
    "note" TEXT,
    "user_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "certificate_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gaf"."amendment_dispatches" (
    "scheme" "gaf"."Scheme" NOT NULL,
    "month" TEXT NOT NULL,
    "sent_on" DATE NOT NULL,
    "user_id" UUID,

    CONSTRAINT "amendment_dispatches_pkey" PRIMARY KEY ("scheme","month")
);

-- CreateIndex
CREATE INDEX "certificate_events_certificate_id_idx" ON "gaf"."certificate_events"("certificate_id");

-- CreateIndex
CREATE INDEX "certificate_events_happened_on_idx" ON "gaf"."certificate_events"("happened_on");

-- AddForeignKey
ALTER TABLE "gaf"."certificate_events" ADD CONSTRAINT "certificate_events_certificate_id_fkey" FOREIGN KEY ("certificate_id") REFERENCES "gaf"."certificates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
