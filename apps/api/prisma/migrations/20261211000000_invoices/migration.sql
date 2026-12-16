-- Invoices in the staff console: net and VAT apart (amount stays the total), the audit the fee is for, and the day an
-- invoice went to finance in a batch.

-- AlterTable
ALTER TABLE "gaf"."invoices"
  ADD COLUMN "audit_id" UUID,
  ADD COLUMN "net" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "vat" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "exported_on" DATE;

-- Invoices that exist already had no VAT split: all of the amount is net.
UPDATE "gaf"."invoices" SET "net" = "amount";

-- CreateIndex
CREATE INDEX "invoices_audit_id_idx" ON "gaf"."invoices"("audit_id");

-- AddForeignKey
ALTER TABLE "gaf"."invoices" ADD CONSTRAINT "invoices_audit_id_fkey" FOREIGN KEY ("audit_id") REFERENCES "gaf"."audits"("id") ON DELETE SET NULL ON UPDATE CASCADE;
