/**
 * Gives a person Client Portal access to a company: adds them as a contact (or finds them) and marks them Invited.
 * Their next portal sign-in with this email links the sign-in and makes the access Active.
 * Until the staff console has a screen for this, this is how a client gets portal access.
 *
 *   npm run db:client --workspace @gaf/api -- --scheme sea --company "Meridian Gas Carriers" --email you@example.org --name "Your Name"
 */
import 'dotenv/config';
import { parseArgs } from 'node:util';
import { databaseUrl } from '../src/config/database-url';
import { createPrismaClient } from '../src/database/client';

const { values } = parseArgs({
  options: { scheme: { type: 'string' }, company: { type: 'string' }, email: { type: 'string' }, name: { type: 'string' }, role: { type: 'string' } },
});

async function main() {
  const scheme = values.scheme;
  if (scheme !== 'sea' && scheme !== 'inland') throw new Error('--scheme takes sea or inland.');
  const email = values.email?.trim().toLowerCase();
  if (!email || !email.includes('@')) throw new Error('--email is required.');
  if (!values.company) throw new Error('--company is required: the company name as in the register.');

  const url = databaseUrl();
  if (!url) throw new Error('DATABASE_URL is not set.');
  const prisma = createPrismaClient(url, { max: 1 });
  try {
    const company = await prisma.company.findFirst({ where: { scheme, name: values.company }, orderBy: { state: 'asc' } });
    if (!company) throw new Error(`No ${scheme} company named "${values.company}".`);
    const existing = await prisma.clientContact.findUnique({ where: { companyId_email: { companyId: company.id, email } } });
    const row = existing
      ? await prisma.clientContact.update({ where: { id: existing.id }, data: { access: existing.access === 'Active' ? 'Active' : 'Invited', invitedAt: new Date() } })
      : await prisma.clientContact.create({ data: { scheme, companyId: company.id, email, name: values.name ?? email.split('@')[0], role: values.role, access: 'Invited', invitedAt: new Date() } });
    await prisma.auditLog.create({ data: { action: 'invite', entity: 'client_contact', entityId: row.id, scheme, after: { email, company: company.name, via: 'scripts/client.ts' } } });
    console.log(`${row.name} <${row.email}> is ${row.access} for ${company.name} (${scheme}).${row.access === 'Invited' ? ' Access becomes Active at their next portal sign-in.' : ''}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
