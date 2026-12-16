import 'dotenv/config';
import { defineConfig } from 'prisma/config';
import { databaseUrl } from './src/config/database-url';

/**
 * Prisma's own migration record goes in the "gaf" schema with the API tables, so migrations only look at that
 * schema. Without this, Prisma refuses a database whose public schema already has tables, like Supabase's.
 */
function migrationUrl(raw: string | undefined): string {
  if (!raw) return '';
  const url = new URL(raw);
  if (!url.searchParams.has('schema')) url.searchParams.set('schema', 'gaf');
  return url.toString();
}

// DATABASE_URL comes from apps/api/.env locally and from the environment elsewhere.
// `prisma generate` and `migrate diff` work without it; `migrate deploy` needs it.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'tsx prisma/seed.ts' },
  datasource: { url: migrationUrl(databaseUrl()) },
});
