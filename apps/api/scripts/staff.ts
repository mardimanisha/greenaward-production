/**
 * Adds or updates a staff member in the API database, linked to their Supabase sign-in user id.
 * Until staff records move from Supabase to the API, this is how a person gets access to the API.
 *
 *   npm run db:staff --workspace @gaf/api -- --user-id <uuid> --email a@b.org --name "A B" --roles admin --schemes sea,inland
 *
 * The user id is on the Supabase dashboard under Authentication > Users.
 */
import 'dotenv/config';
import { parseArgs } from 'node:util';
import { isRoleId } from '@gaf/access';
import { databaseUrl } from '../src/config/database-url';
import { createPrismaClient } from '../src/database/client';

const { values } = parseArgs({
  options: {
    'user-id': { type: 'string' }, email: { type: 'string' }, name: { type: 'string' },
    roles: { type: 'string', default: 'viewer' }, schemes: { type: 'string', default: 'sea' },
    status: { type: 'string', default: 'Active' },
  },
});

async function main() {
  const userId = values['user-id'];
  const email = values.email?.trim().toLowerCase();
  if (!userId || !/^[0-9a-f-]{36}$/i.test(userId)) throw new Error('--user-id must be the Supabase user id (a UUID).');
  if (!email || !email.includes('@')) throw new Error('--email is required.');
  const roles = values.roles.split(',').map((r) => r.trim());
  const bad = roles.filter((r) => !isRoleId(r));
  if (bad.length) throw new Error(`Unknown role: ${bad.join(', ')}`);
  const schemes = values.schemes.split(',').map((s) => s.trim());
  if (!schemes.every((s) => s === 'sea' || s === 'inland')) throw new Error('--schemes takes sea, inland or sea,inland.');
  const status = values.status as 'Active' | 'Requested' | 'Invited' | 'Declined' | 'Deactivated';
  if (!['Active', 'Requested', 'Invited', 'Declined', 'Deactivated'].includes(status)) throw new Error('Unknown --status.');

  const url = databaseUrl();
  if (!url) throw new Error('DATABASE_URL is not set.');
  const prisma = createPrismaClient(url, { max: 1 });
  try {
    const data = { userId, email, name: values.name ?? email.split('@')[0], roles, schemes: schemes as ('sea' | 'inland')[], status };
    const row = await prisma.staff.upsert({ where: { email }, create: data, update: data });
    await prisma.auditLog.create({ data: { action: 'upsert', entity: 'staff', entityId: row.id, after: { email, roles, schemes, status, via: 'scripts/staff.ts' } } });
    console.log(`Saved ${row.name} <${row.email}>: ${row.roles.join(', ')} on ${row.schemes.join(', ')} (${row.status}).`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
