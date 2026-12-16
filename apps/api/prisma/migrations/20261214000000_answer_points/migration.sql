-- Inland List B: the inspector enters points per question (0 to its maximum) instead of Yes/No.
ALTER TYPE "gaf"."AnswerValue" ADD VALUE IF NOT EXISTS 'pts';
ALTER TABLE "gaf"."answers" ADD COLUMN "pts" INTEGER;
