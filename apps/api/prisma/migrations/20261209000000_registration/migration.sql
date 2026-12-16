-- Client registration on the portal: a registration under a company that is already registered waits for Green Award
-- (portal access Requested); ship types from the greenaward.org application forms that the register did not have yet.

-- AlterEnum
ALTER TYPE "gaf"."PortalAccess" ADD VALUE 'Requested' BEFORE 'Invited';

-- Reference data. The seed keeps rows that are already there.
INSERT INTO "gaf"."ship_types" ("id", "scheme", "code", "name", "note") VALUES
  (gen_random_uuid(), 'sea', 'oilchem', 'Oil/chemical tanker', NULL),
  (gen_random_uuid(), 'inland', 'barge', 'Barge', NULL),
  (gen_random_uuid(), 'inland', 'vehicle', 'Vehicle carrier', NULL),
  (gen_random_uuid(), 'inland', 'daypass', 'Day passenger vessel', 'River cruise programme'),
  (gen_random_uuid(), 'inland', 'other', 'Other', 'Type written on the application')
ON CONFLICT ("scheme", "code") DO NOTHING;
