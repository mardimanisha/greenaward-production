import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';

/**
 * Prisma's migration tool reads `sslmode` the way PostgreSQL's own tools do (require = encrypted).
 * node-postgres reads `sslmode=require` more strictly (also verify the certificate), which fails with
 * Supabase's own certificate authority. This gives the API's connection the same meaning, so one
 * DATABASE_URL works for both. Use sslmode=verify-full with the provider's CA certificate for the stricter check.
 */
export function connectionString(raw: string): string {
  const url = new URL(raw);
  const mode = url.searchParams.get('sslmode');
  if ((mode === 'require' || mode === 'prefer') && !url.searchParams.has('uselibpqcompat')) url.searchParams.set('uselibpqcompat', 'true');
  // `schema` is only for Prisma's migration tool (see prisma.config.ts); the tables are named with their schema anyway.
  url.searchParams.delete('schema');
  return url.toString();
}

/** A Prisma client over node-postgres. `max` limits the connection pool (1 for the built-in development database). */
export function createPrismaClient(raw: string, opts: { max?: number } = {}): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: connectionString(raw), max: opts.max }) });
}
