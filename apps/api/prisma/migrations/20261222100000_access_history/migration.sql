-- Surveys, office audits, findings and incidents from Green Award's Access databases, kept apart from the audits done in this system.
-- CreateTable
CREATE TABLE "gaf"."past_audits" (
    "id" UUID NOT NULL,
    "scheme" "gaf"."Scheme" NOT NULL,
    "scope" "gaf"."Scope" NOT NULL,
    "external_ref" TEXT NOT NULL,
    "kind" TEXT,
    "kind_note" TEXT,
    "vessel_id" UUID,
    "company_id" UUID,
    "ship_name" TEXT,
    "ship_ref" TEXT,
    "company_name" TEXT,
    "started_on" DATE,
    "finished_on" DATE,
    "auditor" TEXT,
    "second_auditor" TEXT,
    "port" TEXT,
    "country" TEXT,
    "decision" TEXT,
    "points" INTEGER,
    "completed" BOOLEAN NOT NULL DEFAULT false,
    "report_on" DATE,
    "report_sent_on" DATE,
    "verified_on" DATE,
    "verified_by" TEXT,
    "certificate_sent_on" DATE,
    "note" TEXT,
    "source" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "past_audits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gaf"."past_findings" (
    "id" UUID NOT NULL,
    "scheme" "gaf"."Scheme" NOT NULL,
    "external_ref" TEXT NOT NULL,
    "past_audit_id" UUID,
    "kind" TEXT NOT NULL,
    "item_number" TEXT,
    "item" TEXT,
    "text" TEXT,
    "root_cause" TEXT,
    "corrective_action" TEXT,
    "auditee" TEXT,
    "time_limit" TEXT,
    "action_received_on" DATE,
    "action_approved_on" DATE,
    "verified_on" DATE,
    "closed" BOOLEAN NOT NULL DEFAULT false,
    "closed_on" DATE,
    "remarks" TEXT,
    "source" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "past_findings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gaf"."incidents" (
    "id" UUID NOT NULL,
    "scheme" "gaf"."Scheme" NOT NULL,
    "external_ref" TEXT NOT NULL,
    "vessel_id" UUID,
    "ship_name" TEXT,
    "ship_ref" TEXT,
    "happened_on" DATE,
    "summary" TEXT,
    "details" TEXT,
    "severity" TEXT,
    "root_cause" TEXT,
    "responsible" TEXT,
    "reported_by" TEXT,
    "reported_on" DATE,
    "follow_up" TEXT,
    "closed" BOOLEAN NOT NULL DEFAULT false,
    "closed_on" DATE,
    "closed_note" TEXT,
    "source" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "incidents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "past_audits_vessel_id_idx" ON "gaf"."past_audits"("vessel_id");

-- CreateIndex
CREATE INDEX "past_audits_company_id_idx" ON "gaf"."past_audits"("company_id");

-- CreateIndex
CREATE INDEX "past_audits_scheme_finished_on_idx" ON "gaf"."past_audits"("scheme", "finished_on");

-- CreateIndex
CREATE UNIQUE INDEX "past_audits_scheme_external_ref_key" ON "gaf"."past_audits"("scheme", "external_ref");

-- CreateIndex
CREATE INDEX "past_findings_past_audit_id_idx" ON "gaf"."past_findings"("past_audit_id");

-- CreateIndex
CREATE UNIQUE INDEX "past_findings_scheme_external_ref_key" ON "gaf"."past_findings"("scheme", "external_ref");

-- CreateIndex
CREATE INDEX "incidents_vessel_id_idx" ON "gaf"."incidents"("vessel_id");

-- CreateIndex
CREATE UNIQUE INDEX "incidents_scheme_external_ref_key" ON "gaf"."incidents"("scheme", "external_ref");

-- AddForeignKey
ALTER TABLE "gaf"."past_audits" ADD CONSTRAINT "past_audits_vessel_id_fkey" FOREIGN KEY ("vessel_id") REFERENCES "gaf"."vessels"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."past_audits" ADD CONSTRAINT "past_audits_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "gaf"."companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."past_findings" ADD CONSTRAINT "past_findings_past_audit_id_fkey" FOREIGN KEY ("past_audit_id") REFERENCES "gaf"."past_audits"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."incidents" ADD CONSTRAINT "incidents_vessel_id_fkey" FOREIGN KEY ("vessel_id") REFERENCES "gaf"."vessels"("id") ON DELETE SET NULL ON UPDATE CASCADE;
