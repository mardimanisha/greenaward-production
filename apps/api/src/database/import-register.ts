import { randomUUID } from 'node:crypto';
import { importHistory, type HistoryFile } from './import-history';
import { splitLevel, type PlatinumLabel, type SchemeKey } from '@gaf/checklist-schema';
import type { PrismaClient, Prisma } from '../generated/prisma/client';

/** The files exported from Green Award's databases: sea.json, inland.json and ship-waste.json. */
export interface SourceContact { name: string; role: string | null; email: string | null; phone: string | null; main: boolean }
export interface SourceCompany {
  id: string; name: string; country: string | null; address: string | null; postalAddress: string | null; invoiceAddress: string | null; invoiceEmail: string | null;
  vat: string | null; registration: string | null; imoNumber: string | null; website: string | null; phone: string | null; email: string | null;
  state?: 'active' | 'inactive' | 'withdrawn'; contacts: SourceContact[];
}
export interface SourceShip {
  id: string; companyId: string; name: string; ref: string; type: string; owner: string | null; active: boolean; level?: string;
  certNo?: string; certDate?: string; certExpiry?: string; contacts: SourceContact[];
  /** Inland: the Platinum label, when the source keeps it apart from the level. */
  platinum?: PlatinumLabel[];
  flag?: string | null; built?: number | null;
}
/** Flag and year built of a ship that was imported before. They only fill what is still empty. */
export interface SourceFacts { id: string; ref: string; flag: string | null; built: number | null }
export interface SourceRegister { companies: SourceCompany[]; ships: SourceShip[]; facts?: SourceFacts[] }
export interface SourceShipWaste {
  criteria: { n: number; code: string; text: string; annex: string; mandatory: boolean }[];
  ships: { imo: string; name: string | null; type: string | null; company: string | null; companyId: string | null; issued: string; validUntil: string; criteria: ('Y' | 'N')[] }[];
}
export interface RegisterFiles { sea?: SourceRegister; inland?: SourceRegister; shipWaste?: SourceShipWaste; history?: HistoryFile }

export interface ImportReport {
  added: Record<string, number>;
  /** Records that were there already (an earlier run); they are left as staff have them now. */
  alreadyThere: number;
  /** What a person should look at. Record numbers only, no names or addresses, so it can stay in the server's log. */
  check: { what: string; refs: string[] }[];
}

/** The register's ship type names, as our ship type codes. */
const SEA_TYPES: Record<string, string> = {
  'oil tanker': 'oil', 'oil/chemical tanker': 'oilchem', 'chemical tanker': 'chem', 'lng carrier': 'lng', 'lpg carrier': 'lpg', 'dry bulk carrier': 'bulk',
  'bulk carrier (cement carrier)': 'cement', 'container carrier': 'cont', 'offshore supply ship': 'off', 'ro-ro cargo ship': 'roro',
};
/** The inland register uses short Dutch codes. Only those with a certain meaning are matched to a type that has checklists. */
const INLAND_TYPES: Record<string, string> = { 'rcr.': 'cruise', 'ms.': 'dry', 'mts.': 'tanker', 'mcs.': 'container', '--': 'other' };
/** Codes that get a type of their own. Without a checklist in the matrix no inspection can be planned for them, until GAF says which one applies. */
const INLAND_OWN_TYPES: Record<string, string> = { 'dbk.': 'Push barge', 'slb.': 'Tug' };

const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const text = (v: string | null | undefined) => v?.trim() || null;
const lower = (v: string | null | undefined) => text(v)?.toLowerCase() ?? null;
const day = (s: string) => new Date(`${s}T00:00:00Z`);

/** ENI numbers have 8 digits and nearly all start with 0, which the export lost (it was kept as a number). */
export const shipRef = (scheme: SchemeKey, ref: string) => (scheme === 'inland' && /^\d{7}$/.test(ref.trim()) ? `0${ref.trim()}` : ref.trim());
const usualRef = (scheme: SchemeKey, ref: string) => (scheme === 'sea' ? /^\d{7}$/ : /^\d{8}$/).test(ref);

/**
 * One row per address: people sharing a mailbox become one contact with both names. An address that cannot be one
 * is left empty and reported. The first one marked main stays main.
 */
export function tidyContacts(list: SourceContact[], bad: () => void): SourceContact[] {
  const out: SourceContact[] = [];
  for (const c of list) {
    let email = lower(c.email);
    if (email && !EMAIL.test(email)) { bad(); email = null; }
    const had = email ? out.find((x) => x.email === email) : undefined;
    if (!had) { out.push({ name: c.name.trim(), role: text(c.role), email, phone: text(c.phone), main: c.main && !out.some((x) => x.main) }); continue; }
    if (!had.name.split(', ').includes(c.name.trim())) had.name = `${had.name}, ${c.name.trim()}`;
    const phone = text(c.phone);
    if (phone && !had.phone?.split(', ').includes(phone)) had.phone = had.phone ? `${had.phone}, ${phone}` : phone;
    if (c.main && !out.some((x) => x.main)) had.main = true;
  }
  return out;
}

/**
 * Puts Green Award's register into the database, in one transaction: all of it or nothing. Safe to repeat: a record
 * that came in before is recognised by its id in the source and left alone, so changes made by staff are kept.
 * `facts` fill an empty flag or year built and never replace one. With dryRun everything is tried and then undone.
 */
export async function importRegister(prisma: PrismaClient, files: RegisterFiles, today = new Date(), { dryRun = false } = {}): Promise<ImportReport> {
  const added: Record<string, number> = {};
  const checks = new Map<string, string[]>();
  let alreadyThere = 0;
  const add = (k: string, n: number) => { added[k] = (added[k] ?? 0) + n; };
  const check = (what: string, ref: string) => { checks.set(what, [...(checks.get(what) ?? []), ref]); };

  const work = prisma.$transaction(async (tx) => {
    for (const scheme of ['sea', 'inland'] as const) {
      const src = files[scheme];
      if (!src) continue;
      const typeId = await shipTypes(tx, scheme, src.ships, add);

      // Companies and their contacts
      const companyId = new Map((await tx.company.findMany({ where: { scheme, externalRef: { not: null } }, select: { id: true, externalRef: true } })).map((c) => [c.externalRef!, c.id]));
      const newCompanies = src.companies.filter((c) => !companyId.has(c.id));
      alreadyThere += src.companies.length - newCompanies.length;
      for (const c of newCompanies) companyId.set(c.id, randomUUID());
      add('companies', (await tx.company.createMany({
        data: newCompanies.map((c) => ({
          id: companyId.get(c.id)!, scheme, externalRef: c.id, name: c.name.trim(), state: c.state ?? 'active', country: text(c.country), address: text(c.address),
          postalAddress: text(c.postalAddress), invoiceAddress: text(c.invoiceAddress), invoiceEmail: lower(c.invoiceEmail), vat: text(c.vat), registration: text(c.registration),
          imoNumber: text(c.imoNumber), website: text(c.website), phone: text(c.phone), email: lower(c.email),
        })),
      })).count);
      add('companyContacts', (await tx.clientContact.createMany({
        data: newCompanies.flatMap((c) => tidyContacts(c.contacts, () => check('Company contact with an unusable email address (left empty)', c.id))
          .map((x) => ({ ...x, scheme, companyId: companyId.get(c.id)! }))),
      })).count);

      // Ships and their contacts
      const known = await tx.vessel.findMany({ where: { scheme }, select: { ref: true, externalRef: true } });
      const knownIds = new Set(known.map((v) => v.externalRef));
      const knownRefs = new Set(known.map((v) => v.ref));
      const ships: (SourceShip & { dbId: string; number: string })[] = [];
      for (const s of src.ships) {
        const number = shipRef(scheme, s.ref);
        if (knownIds.has(s.id)) { alreadyThere += 1; continue; }
        if (knownRefs.has(number)) { check('Ship number already in the database under another record (not imported)', number); continue; }
        if (!companyId.has(s.companyId)) throw new Error(`Ship ${number} names company ${s.companyId}, which is not in the ${scheme} file.`);
        if (!usualRef(scheme, number)) check(scheme === 'sea' ? 'IMO number without 7 digits (imported as it is; may be a test record)' : 'ENI number without 8 digits (imported as it is)', number);
        knownRefs.add(number);
        ships.push({ ...s, dbId: randomUUID(), number });
      }
      add('ships', (await tx.vessel.createMany({
        data: ships.map((s) => ({ id: s.dbId, scheme, externalRef: s.id, name: s.name.trim(), ref: s.number, shipTypeId: typeId(s.type), companyId: companyId.get(s.companyId)!, owner: text(s.owner), active: s.active, flag: text(s.flag), built: s.built ?? null })),
      })).count);
      add('shipContacts', (await tx.vesselContact.createMany({
        data: ships.flatMap((s) => tidyContacts(s.contacts, () => check('Ship contact with an unusable email address (not imported)', s.number))
          .filter((x): x is SourceContact & { email: string } => !!x.email).map((x) => ({ ...x, scheme, vesselId: s.dbId }))),
      })).count);

      await certificates(tx, scheme, ships, companyId, today, add, check);
      if (src.facts?.length) await fillFacts(tx, scheme, src.facts, add, check);
    }
    if (files.shipWaste) await shipWaste(tx, files.shipWaste, add);
    if (files.history) alreadyThere += await importHistory(tx, files.history, add, check);
    await tx.auditLog.create({ data: { action: 'import', entity: 'register', after: { added, alreadyThere } } });
    if (dryRun) throw new DryRun();
  }, { timeout: 300_000, maxWait: 30_000 });
  await work.catch((e: unknown) => { if (!(e instanceof DryRun)) throw e; });

  return { added, alreadyThere, check: [...checks].map(([what, refs]) => ({ what, refs })) };
}

/** Ends a dry run: the transaction is rolled back. */
class DryRun extends Error {}

type Tx = Prisma.TransactionClient;
type Add = (k: string, n: number) => void;

/** Finds our ship type for each name in the file, and adds the inland codes that have none. */
async function shipTypes(tx: Tx, scheme: SchemeKey, ships: SourceShip[], add: Add) {
  const ids = new Map((await tx.shipType.findMany({ where: { scheme } })).map((t) => [t.code, t.id]));
  if (!ids.size) throw new Error('The database has no ship types yet. Run the seed first (npm run db:seed).');
  const codeOf = (raw: string) => {
    const k = raw.trim().toLowerCase();
    if (scheme === 'sea') {
      if (!SEA_TYPES[k]) throw new Error(`Unknown ship type "${raw}" in the seagoing file. Add it to SEA_TYPES in import-register.ts.`);
      return SEA_TYPES[k];
    }
    return INLAND_TYPES[k] ?? k.replace(/\W/g, '');
  };
  const extra = new Map<string, { name: string; note: string }>();
  for (const s of ships) {
    const code = codeOf(s.type);
    if (ids.has(code) || extra.has(code)) continue;
    const name = INLAND_OWN_TYPES[s.type.trim().toLowerCase()];
    extra.set(code, { name: name ?? code.toUpperCase(), note: `Code "${s.type.trim()}" in the inland register. ${name ? 'No checklist chosen yet' : 'Meaning to be confirmed by Green Award'}` });
  }
  for (const [code, t] of extra) ids.set(code, (await tx.shipType.create({ data: { scheme, code, ...t } })).id);
  if (extra.size) add('shipTypes', extra.size);
  return (raw: string) => ids.get(codeOf(raw))!;
}

/** Fills an empty flag or year built of ships already in the register. What is there, from staff or an earlier run, stays. */
async function fillFacts(tx: Tx, scheme: SchemeKey, facts: SourceFacts[], add: Add, check: (what: string, ref: string) => void) {
  const ships = new Map((await tx.vessel.findMany({ where: { scheme, externalRef: { not: null } }, select: { id: true, ref: true, externalRef: true, flag: true, built: true } })).map((v) => [v.externalRef!, v]));
  // Ships with the same values are updated together: a few hundred statements instead of thousands.
  const flags = new Map<string, string[]>();
  const years = new Map<number, string[]>();
  for (const f of facts) {
    const number = shipRef(scheme, f.ref);
    const v = ships.get(f.id);
    if (!v) { check('Ship for a flag or year built is not in the database (skipped)', number); continue; }
    if (v.ref !== number) { check('Ship number was changed since the import (flag and year built not filled)', number); continue; }
    const flag = text(f.flag);
    if (flag && !v.flag?.trim()) flags.set(flag, [...(flags.get(flag) ?? []), v.id]);
    if (f.built && v.built == null) years.set(f.built, [...(years.get(f.built) ?? []), v.id]);
  }
  let n = 0;
  for (const [flag, ids] of flags) n += (await tx.vessel.updateMany({ where: { id: { in: ids } }, data: { flag } })).count;
  add('flagsFilled', n);
  n = 0;
  for (const [built, ids] of years) n += (await tx.vessel.updateMany({ where: { id: { in: ids } }, data: { built } })).count;
  add('yearsBuiltFilled', n);
}

async function certificates(tx: Tx, scheme: SchemeKey, ships: (SourceShip & { dbId: string; number: string })[], companyId: Map<string, string>, today: Date, add: Add, check: (what: string, ref: string) => void) {
  const taken = new Set((await tx.certificate.findMany({ where: { scheme }, select: { number: true } })).map((c) => c.number));
  const certs: Prisma.CertificateCreateManyInput[] = [];
  const events: Prisma.CertificateEventCreateManyInput[] = [];
  for (const s of ships) {
    if (!s.certNo || !s.certDate) continue;
    if (taken.has(s.certNo)) { check('Certificate number already in the database (not imported)', s.certNo); continue; }
    const issuedOn = day(s.certDate);
    let expiresOn: Date;
    let note = 'Imported from the Green Award register';
    if (s.certExpiry) expiresOn = day(s.certExpiry);
    else {
      // The seagoing list has no expiry date. Three years less a day is the rule (certificates.service.ts).
      expiresOn = new Date(issuedOn);
      expiresOn.setUTCFullYear(expiresOn.getUTCFullYear() + 3);
      expiresOn = new Date(expiresOn.getTime() - 864e5);
      // Calculated as already over for a ship that is listed as certified: the date is not right, so nothing false is stored.
      if (expiresOn < today) { check('Certificate older than three years with no expiry date in the source (not imported; needs the real date)', s.certNo); continue; }
      note += '. Expiry date calculated: three years from the issue date';
    }
    taken.add(s.certNo);
    const id = randomUUID();
    // Issued long ago: already checked and sent, so it does not wait in the console for a review.
    certs.push({ id, scheme, number: s.certNo, scope: 'ship', companyId: companyId.get(s.companyId)!, vesselId: s.dbId, ...(scheme === 'sea' ? { level: 'Green Award' } : { level: splitLevel(s.level).level || null, platinum: s.platinum?.length ? s.platinum : splitLevel(s.level).platinum }), issuedOn, expiresOn, reviewedOn: issuedOn, sentOn: issuedOn });
    events.push({ certificateId: id, kind: 'Issued', happenedOn: issuedOn, note });
  }
  add('certificates', (await tx.certificate.createMany({ data: certs })).count);
  await tx.certificateEvent.createMany({ data: events });
}

async function shipWaste(tx: Tx, src: SourceShipWaste, add: Add) {
  add('shipWasteCriteria', (await tx.shipWasteCriterion.createMany({
    data: src.criteria.map((c) => ({ number: c.n, code: c.code, text: c.text, annex: c.annex, mandatory: c.mandatory })), skipDuplicates: true,
  })).count);
  const companies = new Map((await tx.company.findMany({ where: { scheme: 'sea', externalRef: { not: null } }, select: { id: true, externalRef: true } })).map((c) => [c.externalRef!, c.id]));
  const vessels = new Map((await tx.vessel.findMany({ where: { scheme: 'sea', ref: { in: src.ships.map((s) => s.imo) } }, select: { id: true, ref: true } })).map((v) => [v.ref, v.id]));
  add('shipWasteVerifications', (await tx.shipWasteVerification.createMany({
    data: src.ships.map((s) => ({
      imo: s.imo, name: text(s.name), shipType: text(s.type), companyName: text(s.company), companyId: s.companyId ? companies.get(s.companyId) ?? null : null,
      vesselId: vessels.get(s.imo) ?? null, issuedOn: day(s.issued), validUntil: day(s.validUntil), met: s.criteria.flatMap((c, i) => (c === 'Y' ? [i + 1] : [])),
    })),
    skipDuplicates: true,
  })).count);
}
