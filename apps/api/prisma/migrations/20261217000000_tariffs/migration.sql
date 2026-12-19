-- The tariffs (fee schedule) of both workspaces, until now fixed in the code. Finance and administrators change them in
-- the console; a new invoice takes the amount from here. Invoices raised already keep their own amount.

-- CreateTable
CREATE TABLE "gaf"."tariffs" (
    "scheme" "gaf"."Scheme" NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "amount" DECIMAL(12,2),
    "note" TEXT,
    "updated_by" UUID,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tariffs_pkey" PRIMARY KEY ("scheme", "key"),
    CONSTRAINT "tariffs_amount_positive" CHECK ("amount" > 0)
);

-- The amounts the API used until now.
INSERT INTO "gaf"."tariffs" ("scheme", "key", "name", "position", "amount", "note") VALUES
  ('sea', 'application', 'Application fee', 1, 1250, NULL),
  ('sea', 'office', 'Office audit fee', 2, 3400, NULL),
  ('sea', 'annual', 'Annual fee', 3, 1850, NULL),
  ('sea', 'renewal', 'Renewal fee', 4, 2950, NULL),
  ('sea', 'cluster', 'Cluster surveys (e.g. Qatar)', 5, NULL, 'Per ship fee, 5 % surcharge shown on the client copy'),
  ('inland', 'push', 'Push boat / barge', 1, 620, NULL),
  ('inland', 'below-1250', 'Vessel below 1,250 t', 2, 745, NULL),
  ('inland', 'below-2500', 'Vessel below 2,500 t', 3, 885, NULL),
  ('inland', 'cruise', 'River cruise vessel', 4, 1925, NULL),
  ('inland', 'pre-inspection', 'Pre-inspection and travel', 5, NULL, 'Charged at cost');
