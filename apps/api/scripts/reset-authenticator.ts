/**
 * Removes a staff member's authenticator app, so their next sign-in shows a QR code to connect a new one (a new
 * phone, or a switch to another authenticator app). For the administrator's own account,
 * or when nobody who can use Users and roles is able to sign in. Other staff: Users and roles > Reset 2FA.
 *
 *   npm run db:staff:reset-2fa --workspace @gaf/api -- --email a@b.org
 *
 * Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (Supabase: Project Settings > API keys) and DATABASE_URL in .env.
 */
import 'dotenv/config';
import { parseArgs } from 'node:util';
import { removeAuthenticators } from '../src/auth/authenticators';
import { databaseUrl } from '../src/config/database-url';
import { createPrismaClient } from '../src/database/client';

const { values } = parseArgs({ options: { email: { type: 'string' }, 'user-id': { type: 'string' } } });

async function main() {
  const supabaseUrl = process.env.SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceKey) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in apps/api/.env first (Supabase: Project Settings > API keys, the service_role / secret key).');
  const email = values.email?.trim().toLowerCase();
  let userId = values['user-id']?.trim();
  if (!email && !userId) throw new Error('Give --email (of a staff member) or --user-id (the Supabase user id).');

  const url = databaseUrl();
  const prisma = url ? createPrismaClient(url, { max: 1 }) : null;
  try {
    const row = email && prisma ? await prisma.staff.findUnique({ where: { email } }) : null;
    if (email && !userId) {
      if (!prisma) throw new Error('DATABASE_URL is not set, so the staff list cannot be read. Give --user-id instead.');
      if (!row?.userId) throw new Error(`No staff member with a sign-in has the email ${email}. Give --user-id instead (Supabase: Authentication > Users).`);
      userId = row.userId;
    }
    if (!userId || !/^[0-9a-f-]{36}$/i.test(userId)) throw new Error('--user-id must be the Supabase user id (a UUID).');

    const removed = await removeAuthenticators(supabaseUrl, serviceKey, userId);
    if (prisma && row) {
      await prisma.auditLog.create({ data: { action: 'reset-2fa', entity: 'staff', entityId: row.id, after: { email: row.email, authenticatorsRemoved: removed, via: 'scripts/reset-authenticator.ts' } } });
    }
    console.log(removed
      ? `Removed ${removed} authenticator app${removed === 1 ? '' : 's'} from ${email ?? userId}. At the next sign-in, scan the new QR code with Google Authenticator.`
      : `${email ?? userId} had no authenticator app connected. The next sign-in shows the QR code to connect one.`);
  } finally {
    await prisma?.$disconnect();
  }
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
