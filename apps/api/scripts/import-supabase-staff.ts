/**
 * One-time copy of the staff list from Supabase into the API database.
 *
 *   SOURCE_DATABASE_URL="<Supabase connection string>" npm run db:staff:import --workspace @gaf/api
 *
 * The connection string is on the Supabase dashboard: Connect > Connection string (use the session pooler).
 * Put it in apps/api/.env or the shell, never in Git. Safe to run again: copies are matched by email.
 */
import 'dotenv/config';
import pg from 'pg';
import { databaseUrl } from '../src/config/database-url';
import { connectionString, createPrismaClient } from '../src/database/client';
import { importStaff, SUPABASE_STAFF_QUERY, type SupabaseStaffRow } from '../src/database/import-staff';

async function main() {
  const source = process.env.SOURCE_DATABASE_URL;
  const target = databaseUrl();
  if (!source) throw new Error('SOURCE_DATABASE_URL (the Supabase database) is not set.');
  if (!target) throw new Error('DATABASE_URL (the API database) is not set.');

  const from = new pg.Client({ connectionString: connectionString(source) });
  await from.connect();
  const prisma = createPrismaClient(target, { max: 1 });
  try {
    const { rows } = await from.query<SupabaseStaffRow>(SUPABASE_STAFF_QUERY);
    const res = await importStaff(prisma, rows);
    console.log(`Staff copied from Supabase: ${res.added} added, ${res.updated} updated, ${res.skipped.length} skipped.`);
    for (const s of res.skipped) console.log(`  skipped ${s.email}: ${s.reason}`);
  } finally {
    await from.end();
    await prisma.$disconnect();
  }
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
