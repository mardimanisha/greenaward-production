-- Certificate extensions: when management decided on it, and what Finance did with it (invoiced, or no charge).
-- An invoice can now be for an extension.
ALTER TABLE "gaf"."certificate_events" ADD COLUMN     "billed_by" UUID,
ADD COLUMN     "billed_on" DATE,
ADD COLUMN     "billing" TEXT,
ADD COLUMN     "billing_note" TEXT,
ADD COLUMN     "decided_on" DATE;

ALTER TABLE "gaf"."certificate_events" ADD CONSTRAINT "certificate_events_billing_known" CHECK ("billing" IN ('Invoiced', 'No charge'));

ALTER TABLE "gaf"."invoices" ADD COLUMN     "certificate_event_id" UUID;

CREATE INDEX "invoices_certificate_event_id_idx" ON "gaf"."invoices"("certificate_event_id");

ALTER TABLE "gaf"."invoices" ADD CONSTRAINT "invoices_certificate_event_id_fkey" FOREIGN KEY ("certificate_event_id") REFERENCES "gaf"."certificate_events"("id") ON DELETE SET NULL ON UPDATE CASCADE;
