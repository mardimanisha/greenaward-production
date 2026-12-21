import type { SchemeKey } from '@gaf/checklist-schema';
import type { PrismaClient } from '../../generated/prisma/client';

/**
 * The register as the role preview on the website shows it, without signing in. On 21 Dec 2026 Green Award asked for
 * its companies with addresses and contacts, and its ships with their contacts, in the preview while sign-in is still
 * being built (the preview link is shared only with Green Award). Only the fields named here leave the database:
 * never add notes, invoices, audits, findings or withdrawn records. Remove the contact and address fields again once
 * staff sign in to see the register.
 */
export interface PublicContact { id: string; name: string; role: string | null; email: string; phone: string | null; main: boolean }
export interface PublicRegister {
  companies: {
    id: string; name: string; country: string | null; ships: number;
    address: string | null; postalAddress: string | null; invoiceAddress: string | null; invoiceEmail: string | null; moreInvoiceEmails: string[];
    email: string | null; moreEmails: string[]; phone: string | null; website: string | null; vat: string | null; registration: string | null; imoNumber: string | null;
    contacts: PublicContact[];
  }[];
  ships: {
    id: string; name: string; ref: string; type: string; flag: string | null; built: number | null; homePort: string | null; companyId: string; company: string;
    owner: string | null; invoiceEmails: string[]; contacts: PublicContact[];
  }[];
  certificates: { number: string; kind: 'Ship' | 'Office'; ship: string | null; company: string; level: string | null; issued: string; expires: string }[];
}

const CONTACT = { select: { id: true, name: true, role: true, email: true, phone: true, main: true }, orderBy: [{ main: 'desc' as const }, { name: 'asc' as const }] };
const contact = (c: { id: string; name: string; role: string | null; email: string | null; phone: string | null; main: boolean }): PublicContact => ({ ...c, email: c.email ?? '' });
const ymd = (d: Date) => d.toISOString().slice(0, 10);

export async function publicRegister(db: PrismaClient, scheme: SchemeKey): Promise<PublicRegister> {
  const [companies, ships, certificates] = await Promise.all([
    db.company.findMany({
      where: { scheme, state: 'active' }, orderBy: { name: 'asc' },
      select: {
        id: true, name: true, country: true, address: true, postalAddress: true, invoiceAddress: true, invoiceEmail: true, moreInvoiceEmails: true,
        email: true, moreEmails: true, phone: true, website: true, vat: true, registration: true, imoNumber: true,
        contacts: CONTACT, _count: { select: { vessels: { where: { active: true } } } },
      },
    }),
    db.vessel.findMany({
      where: { scheme, active: true }, orderBy: { name: 'asc' },
      select: {
        id: true, name: true, ref: true, flag: true, built: true, homePort: true, owner: true, invoiceEmails: true,
        shipType: { select: { name: true } }, company: { select: { id: true, name: true } }, contacts: CONTACT,
      },
    }),
    // Withdrawn certificates are left out: the reason and the date are not shown.
    db.certificate.findMany({
      where: { scheme, withdrawnAt: null }, orderBy: [{ issuedOn: 'desc' }, { number: 'asc' }],
      select: { number: true, scope: true, level: true, issuedOn: true, expiresOn: true, extendedTo: true, vessel: { select: { name: true } }, company: { select: { name: true } } },
    }),
  ]);
  return {
    companies: companies.map(({ _count, contacts, ...c }) => ({ ...c, ships: _count.vessels, contacts: contacts.map(contact) })),
    ships: ships.map((v) => ({
      id: v.id, name: v.name, ref: v.ref, type: v.shipType.name, flag: v.flag, built: v.built, homePort: v.homePort, companyId: v.company.id, company: v.company.name,
      owner: v.owner, invoiceEmails: v.invoiceEmails, contacts: v.contacts.map(contact),
    })),
    certificates: certificates.map((c) => ({
      number: c.number, kind: c.scope === 'office' ? 'Office' : 'Ship', ship: c.vessel?.name ?? null, company: c.company.name, level: c.level,
      issued: ymd(c.issuedOn), expires: ymd(c.extendedTo && c.extendedTo > c.expiresOn ? c.extendedTo : c.expiresOn),
    })),
  };
}
