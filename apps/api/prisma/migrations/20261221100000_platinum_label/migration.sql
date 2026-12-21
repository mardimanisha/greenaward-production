-- The Platinum label (Propulsion, Operations) gets its own field: a ship has a level and, sometimes, a Platinum label.
ALTER TABLE "gaf"."certificates" ADD COLUMN "platinum" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- "Platinum" was recorded as a level: it becomes the label. The ship's own level is not known, so staff choose it.
UPDATE "gaf"."certificates"
SET "platinum" = CASE
      WHEN "level" ~* 'prop' AND "level" ~* 'op(s|eration)' THEN ARRAY['Propulsion', 'Operations']
      WHEN "level" ~* 'op(s|eration)' THEN ARRAY['Operations']
      ELSE ARRAY['Propulsion'] END,
    "level" = NULL
WHERE "scheme" = 'inland' AND "level" ~* '^platinum';
