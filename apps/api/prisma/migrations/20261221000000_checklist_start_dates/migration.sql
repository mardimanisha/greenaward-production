-- A new checklist version replaces the old one on a date, instead of as soon as it is published.
-- Until that date the matrix cell keeps the checklist in "assignments".
CREATE TABLE "gaf"."assignment_changes" (
    "scheme" "gaf"."Scheme" NOT NULL,
    "ship_type_id" UUID NOT NULL,
    "audit_type_id" UUID NOT NULL,
    "starts_on" DATE NOT NULL,
    "checklist_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assignment_changes_pkey" PRIMARY KEY ("ship_type_id", "audit_type_id", "starts_on")
);

CREATE INDEX "assignment_changes_checklist_id_idx" ON "gaf"."assignment_changes"("checklist_id");

ALTER TABLE "gaf"."assignment_changes" ADD CONSTRAINT "assignment_changes_ship_type_id_fkey" FOREIGN KEY ("ship_type_id") REFERENCES "gaf"."ship_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "gaf"."assignment_changes" ADD CONSTRAINT "assignment_changes_audit_type_id_fkey" FOREIGN KEY ("audit_type_id") REFERENCES "gaf"."audit_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "gaf"."assignment_changes" ADD CONSTRAINT "assignment_changes_checklist_id_fkey" FOREIGN KEY ("checklist_id") REFERENCES "gaf"."checklists"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
