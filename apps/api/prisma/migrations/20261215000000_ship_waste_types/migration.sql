-- Ship types on the Ship Waste module application form (greenaward.org) that the Seagoing register did not have yet.
-- Reference data. The seed keeps rows that are already there.
INSERT INTO "gaf"."ship_types" ("id", "scheme", "code", "name", "note") VALUES
  (gen_random_uuid(), 'sea', 'passenger', 'Passenger ship', 'Ship Waste module only'),
  (gen_random_uuid(), 'sea', 'other', 'Other', 'Ship Waste module only. Type written on the application')
ON CONFLICT ("scheme", "code") DO NOTHING;
