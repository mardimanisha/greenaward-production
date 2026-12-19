import { permissionsFor, type Permission } from '@gaf/access';
import type { SchemeKey } from '@gaf/checklist-schema';
import type { PrismaClient } from '../generated/prisma/client';

/** Someone at the client an email can go to. */
export interface Recipient { email: string; name: string; role: string; main: boolean }

/**
 * The client people Green Award can email about a vessel: the vessel's contacts, the company's contacts who cover it
 * (all of the company's vessels, or this one among those Green Award listed for them) and the
 * company's general address. Emails from the console only go to addresses on this list, so a report can never be
 * sent to an address typed by mistake; add a contact in the register first.
 */
export async function vesselRecipients(db: PrismaClient, vesselId: string): Promise<Recipient[]> {
  const v = await db.vessel.findUnique({
    where: { id: vesselId },
    select: { contacts: true, company: { select: { name: true, email: true, invoiceEmail: true, contacts: { where: { OR: [{ allVessels: true }, { vessels: { some: { vesselId } } }] } } } } },
  });
  if (!v) return [];
  const list = [
    ...v.contacts.map((c) => ({ email: c.email, name: c.name, role: c.role ? `Vessel: ${c.role}` : 'Vessel contact', main: c.main })),
    ...v.company.contacts.map((c) => ({ email: c.email, name: c.name, role: c.role ?? (c.main ? 'Main contact' : 'Company contact'), main: c.main })),
    ...(v.company.email ? [{ email: v.company.email, name: v.company.name, role: 'Company address', main: false }] : []),
  ];
  return dedupe(list);
}

/** People for a company-level email: contacts who cover all of the company's vessels. For invoices, the invoice address alone when the company has one. */
export async function companyRecipients(db: PrismaClient, companyId: string, opts: { invoice?: boolean } = {}): Promise<Recipient[]> {
  const c = await db.company.findUnique({ where: { id: companyId }, select: { name: true, email: true, invoiceEmail: true, contacts: { where: { allVessels: true } } } });
  if (!c) return [];
  if (opts.invoice && c.invoiceEmail) return [{ email: c.invoiceEmail.trim().toLowerCase(), name: `${c.name} (accounts)`, role: 'Invoice address', main: true }];
  return dedupe([
    ...c.contacts.map((x) => ({ email: x.email, name: x.name, role: x.role ?? (x.main ? 'Main contact' : 'Company contact'), main: x.main })),
    ...(c.email ? [{ email: c.email, name: c.name, role: 'Company address', main: false }] : []),
  ]);
}

/** Who an automatic email goes to: every main contact (the vessel's and the company's), or the first address when nobody is marked main. */
export const defaultTo = (list: Recipient[]) => {
  const main = list.filter((r) => r.main).map((r) => r.email);
  return main.length ? main : list.slice(0, 1).map((r) => r.email);
};

/** The name for "Dear …": only when the email goes to one person we know by name, not to a shared address. */
export const nameFor = (list: Recipient[], to: string[]): string | undefined => {
  const one = to.length === 1 ? list.find((r) => r.email === to[0]) : undefined;
  return one && one.role !== 'Company address' && one.role !== 'Invoice address' ? one.name : undefined;
};

/** One entry per address. People the register only has a phone number for cannot be emailed and are left out. */
function dedupe(list: (Omit<Recipient, 'email'> & { email: string | null })[]) {
  const seen = new Map<string, Recipient>();
  for (const r of list) {
    if (!r.email) continue;
    const k = r.email.trim().toLowerCase();
    const had = seen.get(k);
    if (!had) seen.set(k, { ...r, email: k });
    else if (r.main && !had.main) had.main = true;
  }
  return [...seen.values()];
}

/** Who hears about something to invoice: Finance, or else Business Support, or else whoever may raise invoices in the workspace. */
export async function financeStaff(db: PrismaClient, scheme: SchemeKey): Promise<{ email: string; name: string }[]> {
  for (const role of ['finance', 'business']) {
    const rows = await db.staff.findMany({ where: { status: 'Active', schemes: { has: scheme }, roles: { has: role } }, select: { email: true, name: true }, orderBy: { name: 'asc' } });
    if (rows.length) return rows;
  }
  return staffWith(db, scheme, 'invoices.manage');
}

/** Active staff in a workspace whose roles give a permission, e.g. who decides applications or reviews audits. */
export async function staffWith(db: PrismaClient, scheme: SchemeKey, permission: Permission, opts: { except?: string | null } = {}): Promise<{ email: string; name: string }[]> {
  const rows = await db.staff.findMany({ where: { status: 'Active', schemes: { has: scheme } }, select: { userId: true, email: true, name: true, roles: true }, orderBy: { name: 'asc' } });
  return rows.filter((s) => s.userId !== opts.except && permissionsFor(s.roles).includes(permission)).map((s) => ({ email: s.email, name: s.name }));
}
