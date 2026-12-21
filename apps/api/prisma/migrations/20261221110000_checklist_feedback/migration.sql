-- A finding can also be an improvement note: advice, not a shortcoming.
ALTER TYPE "gaf"."Severity" ADD VALUE 'ImprovementNote';

-- Who the surveyor asked a question to (crew roles or office departments).
ALTER TABLE "gaf"."answers" ADD COLUMN "asked" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
