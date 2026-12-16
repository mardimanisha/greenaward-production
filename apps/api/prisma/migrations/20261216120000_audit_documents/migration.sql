-- The audit's documents (agenda, note, report, letter) and the notes of the person doing it.
-- These were kept in the browser before.
ALTER TABLE "gaf"."audits" ADD COLUMN     "agenda_on" DATE,
ADD COLUMN     "letter_on" DATE,
ADD COLUMN     "note_on" DATE,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "report_on" DATE;
