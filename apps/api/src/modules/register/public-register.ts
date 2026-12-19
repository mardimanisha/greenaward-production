import type { SchemeKey } from '@gaf/checklist-schema';
import type { PrismaClient } from '../../generated/prisma/client';

/**
 * The part of the register anyone may see: the role preview on the website shows it without signing in.
 * Only the fields named here leave the database. Never add contact people, email addresses, phone numbers, addresses,
 * VAT or registration numbers, owners, notes or invoicing details: whatever is returned here is public.
 */
export interface PublicRegister {
  companies: { id: string; name: string; country: string | null; ships: number }[];
  ships: { id: string; name: string; ref: string; type: string; flag: string | null; built: number | null; homePort: string | null; companyId: string; company: string }[];
  certificates: { number: string; kind: 'Ship' | 'Office'; ship: string | null; company: string; level: string | null; issued: string; expires: string }[];
}

export const PRIVATE_OWNER = 'Private owner';

/** Legal forms of limited companies. Partnerships and sole traders (VOF, CV, GbR, e.K., maatschap) usually carry people's names. */
const LIMITED = /(^|[^\p{L}])(b\.?\s?v\.?(\s?b\.?\s?a\.?)?|n\.?\s?v\.?|sprl|srl|gmbh|mbh|a\.?g\.?|s\.?\s?a\.?(\s?r\.?\s?l\.?|\s?s\.?)?|s\.?à\.?\s?r\.?\s?l\.?|s\.?p\.?a\.?|ltd|limited|llc|inc|plc|a\/s|lda|ead)(?=$|[^\p{L}])/iu;

/** Inland companies are often one skipper or family: a name is shown only when it is clearly a limited company. */
export const publicCompanyName = (scheme: SchemeKey, name: string) => (scheme === 'sea' || LIMITED.test(name) ? name : PRIVATE_OWNER);

const ymd = (d: Date) => d.toISOString().slice(0, 10);

export async function publicRegister(db: PrismaClient, scheme: SchemeKey): Promise<PublicRegister> {
  const [companies, ships, certificates] = await Promise.all([
    db.company.findMany({ where: { scheme, state: 'active' }, select: { id: true, name: true, country: true, _count: { select: { vessels: { where: { active: true } } } } } }),
    db.vessel.findMany({
      where: { scheme, active: true }, orderBy: { name: 'asc' },
      select: { id: true, name: true, ref: true, flag: true, built: true, homePort: true, shipType: { select: { name: true } }, company: { select: { id: true, name: true } } },
    }),
    // Withdrawn certificates are left out: the reason and the date are not public.
    db.certificate.findMany({
      where: { scheme, withdrawnAt: null }, orderBy: [{ issuedOn: 'desc' }, { number: 'asc' }],
      select: { number: true, scope: true, level: true, issuedOn: true, expiresOn: true, extendedTo: true, vessel: { select: { name: true } }, company: { select: { name: true } } },
    }),
  ]);
  const named = (n: string) => publicCompanyName(scheme, n);
  return {
    companies: companies.map((c) => ({ id: c.id, name: named(c.name), country: c.country, ships: c._count.vessels }))
      .sort((a, b) => Number(a.name === PRIVATE_OWNER) - Number(b.name === PRIVATE_OWNER) || a.name.localeCompare(b.name)),
    ships: ships.map((v) => ({ id: v.id, name: v.name, ref: v.ref, type: v.shipType.name, flag: v.flag, built: v.built, homePort: v.homePort, companyId: v.company.id, company: named(v.company.name) })),
    certificates: certificates.map((c) => ({
      number: c.number, kind: c.scope === 'office' ? 'Office' : 'Ship', ship: c.vessel?.name ?? null, company: named(c.company.name), level: c.level,
      issued: ymd(c.issuedOn), expires: ymd(c.extendedTo && c.extendedTo > c.expiresOn ? c.extendedTo : c.expiresOn),
    })),
  };
}
