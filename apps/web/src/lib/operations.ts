/**
 * Certificates, survey due dates, invoices, CO₂ registrations and the document library.
 * Sample data shaped after Green Award's current files (certificate examples, "Ships due-overdue list",
 * "2024 Planning from surveyors", invoice templates, CO₂ calculation sheets) until the API provides them.
 */
import type { Audit, SchemeKey, Vessel } from '@gaf/checklist-schema';
import { TODAY } from './format';
import { isActive } from './api-data';
import type { OpsState } from './ops-store';
import type { SchemeConfig } from './schemes';
import type { SchemeData } from './seed';

const DAY = 864e5;
export const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);
export const addYears = (d: string, n: number) => `${Number(d.slice(0, 4)) + n}${d.slice(4)}`;
export const daysFrom = (d: string) => Math.round((Date.parse(d) - Date.parse(TODAY)) / DAY);

/* ───────────── Certificates ───────────── */

export type CertStatus = 'Valid' | 'Expiring' | 'Expired' | 'Extended' | 'Revoked';
export interface Certificate {
  id: string;
  no: string;
  vesselId?: string;
  /** Office certificates belong to the ship manager, not a ship. */
  company: string;
  kind: 'Ship' | 'Office';
  level: string;
  issued: string;
  expires: string;
  version: number;
  /** Seagoing: ship may do one intermediate survey instead of two annual ones (SEA Intermediate database). */
  intermediate?: boolean;
  /** Seagoing: GHG label decided at the end of the survey process (GHG Label database). */
  ghg?: string;
  extendedTo?: string;
  dateChange?: { from: string; to: string; reason: string };
  revoked?: string;
  /** Annual surveys done in this cycle, when known (otherwise taken from the calendar). */
  annualDone?: number;
  /** API mode: what happened to it (issued, extension, date change, revoked), the review and the send of this version. */
  events?: { kind: string; date: string; from?: string; to?: string; note?: string }[];
  reviewedOn?: string;
  sentOn?: string;
  revokedNote?: string;
  /** Inland: an interim certificate for a new-build, given before the first inspection (see "Inland certificate example - Interim"). */
  interim?: boolean;
  /** Interim certificate: the level the ship is expected to reach, and the incentive provider it is valid for. */
  expectedLevel?: string;
  incentive?: string;
}

const SEED_CERTS: Record<SchemeKey, Certificate[]> = {
  sea: [
    { id: 'c11', no: 'GA-S-2024-0311', vesselId: 'v11', company: 'Kyma Tanker Management', kind: 'Ship', level: 'Green Award', issued: '2024-12-02', expires: '2027-12-01', version: 2, intermediate: true, ghg: 'B' },
    { id: 'c2', no: 'GA-S-2023-0274', vesselId: 'v2', company: 'Adriatica Chemical Shipping', kind: 'Ship', level: 'Green Award', issued: '2023-12-20', expires: '2026-12-19', version: 3, intermediate: false, ghg: 'C' },
    { id: 'c3', no: 'GA-S-2023-0230', vesselId: 'v3', company: 'Bluewater Bulk Management', kind: 'Ship', level: 'Green Award', issued: '2023-10-05', expires: '2026-10-04', version: 2, intermediate: false, ghg: 'D', extendedTo: '2027-01-15' },
    { id: 'c4', no: 'GA-S-2025-0058', vesselId: 'v4', company: 'Meridian Gas Carriers', kind: 'Ship', level: 'Green Award', issued: '2025-03-11', expires: '2028-03-10', version: 1, intermediate: true, ghg: 'A' },
    { id: 'c5', no: 'GA-S-2024-0145', vesselId: 'v5', company: 'Westerly Container Lines', kind: 'Ship', level: 'Green Award', issued: '2024-06-18', expires: '2027-06-17', version: 2, intermediate: false, ghg: 'B', dateChange: { from: '2024-05-30', to: '2024-06-18', reason: 'Survey moved to next port call' } },
    { id: 'c6', no: 'GA-S-2025-0201', vesselId: 'v6', company: 'Bluewater Bulk Management', kind: 'Ship', level: 'Green Award', issued: '2025-06-02', expires: '2028-06-01', version: 1, intermediate: false, ghg: 'C', annualDone: 0 },
    { id: 'c7', no: 'GA-S-2024-0040', vesselId: 'v7', company: 'Northbank Offshore', kind: 'Ship', level: 'Green Award', issued: '2024-02-14', expires: '2027-02-13', version: 2, intermediate: true, ghg: 'B' },
    { id: 'c8', no: 'GA-S-2026-0012', vesselId: 'v8', company: 'Hanse Ro-Ro Lines', kind: 'Ship', level: 'Green Award', issued: '2026-01-22', expires: '2029-01-21', version: 1, intermediate: false, ghg: 'C' },
    { id: 'c9', no: 'GA-S-2023-0190', vesselId: 'v9', company: 'Meridian Gas Carriers', kind: 'Ship', level: 'Green Award', issued: '2023-08-09', expires: '2026-08-08', version: 2, ghg: 'D', revoked: '2026-08-01' },
    { id: 'o1', no: 'GA-O-2026-0031', company: 'Kyma Tanker Management', kind: 'Office', level: 'Office certificate', issued: '2026-11-05', expires: '2029-11-04', version: 1 },
    { id: 'o2', no: 'GA-O-2024-0012', company: 'Meridian Gas Carriers', kind: 'Office', level: 'Office certificate', issued: '2024-01-30', expires: '2027-01-29', version: 1 },
    { id: 'o3', no: 'GA-O-2023-0044', company: 'Bluewater Bulk Management', kind: 'Office', level: 'Office certificate', issued: '2023-12-28', expires: '2026-12-27', version: 2 },
  ],
  inland: [
    { id: 'n3', no: 'GA-I-2023-0118', vesselId: 'i3', company: 'Delta Container Barging', kind: 'Ship', level: 'Gold', issued: '2023-12-12', expires: '2026-12-11', version: 1 },
    { id: 'n5', no: 'GA-I-2025-0042', vesselId: 'i5', company: 'Riverline Cruises', kind: 'Ship', level: 'Platinum – Zero Emission', issued: '2025-04-02', expires: '2028-04-01', version: 1 },
    { id: 'n6', no: 'GA-I-2024-0077', vesselId: 'i6', company: 'Maas Zand en Grind', kind: 'Ship', level: 'Silver', issued: '2024-05-20', expires: '2027-05-19', version: 2, dateChange: { from: '2024-05-06', to: '2024-05-20', reason: 'Vessel in dry dock on planned date' } },
    { id: 'n4', no: 'GA-I-2026-0301', vesselId: 'i4', company: 'Donau Schub GmbH', kind: 'Ship', level: 'Interim', interim: true, expectedLevel: 'Silver', incentive: 'RABO-Rotterdam', issued: '2026-10-12', expires: '2027-10-11', version: 1 },
    { id: 'n7', no: 'GA-I-2025-0090', vesselId: 'i7', company: 'Rheinhafen Terminal Köln', kind: 'Ship', level: 'Gold', issued: '2025-06-30', expires: '2028-06-29', version: 1 },
  ],
};

export function certStatus(c: Certificate): CertStatus {
  if (c.revoked) return 'Revoked';
  const end = c.extendedTo ?? c.expires;
  if (end < TODAY) return 'Expired';
  if (c.extendedTo && c.expires < TODAY) return 'Extended';
  return daysFrom(end) <= 90 ? 'Expiring' : 'Valid';
}
/** The word staff and clients both see. The stored value stays "Revoked"; the regulations and the client's email say "withdrawn". */
export const certStatusLabel = (s: string): string => (s === 'Revoked' ? 'Withdrawn' : s);
export const certTone = (s: CertStatus) => ({ Valid: 'good', Expiring: 'warn', Expired: 'bad', Extended: 'brand', Revoked: 'neutral' })[s];

/** Certificates, plus ones issued in the console and events added there. */
export function certificates(S: SchemeConfig, ops?: OpsState, sd?: SchemeData): Certificate[] {
  if (S.certs) return S.certs; // the API's certificates already carry their events
  const base = [...SEED_CERTS[S.key], ...(sd && ops ? generatedCertificates(S, sd, ops, SEED_CERTS[S.key]) : [])];
  return base.map((c) => {
    const ev = ops?.certEvents[c.id] ?? [];
    let out = { ...c };
    for (const e of ev) {
      if (e.kind === 'Extension') out = { ...out, extendedTo: e.date, version: out.version + 1 };
      if (e.kind === 'Date change') out = { ...out, dateChange: { from: out.expires, to: e.date, reason: e.note }, expires: e.date, version: out.version + 1 };
      if (e.kind === 'Revoked') out = { ...out, revoked: e.date };
    }
    return out;
  });
}
/**
 * Certificates are generated, never issued by a button: once a ship's approved audit has its invoice paid and the
 * information is complete (inland: the certificate level is recorded), the certificate appears.
 */
export function generatedCertificates(S: SchemeConfig, sd: SchemeData, ops: OpsState, existing: Certificate[]): Certificate[] {
  const out: Certificate[] = [];
  const live = (vesselId: string) => existing.some((c) => c.vesselId === vesselId && !c.revoked && !c.interim && (c.extendedTo ?? c.expires) >= TODAY);
  for (const a of sd.audits.filter((x) => x.status === 'Approved' && x.auditType !== 'office').sort((x, y) => y.date.localeCompare(x.date))) {
    const v = S.vessels.find((x) => x.id === a.vesselId);
    if (!v || live(v.id) || out.some((c) => c.vesselId === v.id)) continue;
    if (ops.invoices[`inv-${a.id}`] !== 'Paid') continue;
    const level = S.key === 'sea' ? 'Green Award' : ops.levels[v.id];
    if (!level) continue; // inland: waiting for the level
    out.push({
      id: `gen-${a.id}`, no: `GA-${S.key === 'sea' ? 'S' : 'I'}-${TODAY.slice(0, 4)}-${String(800 + out.length).padStart(4, '0')}`, vesselId: v.id, company: v.company,
      kind: 'Ship', level, issued: TODAY, expires: addDays(addYears(TODAY, 3), -1), version: 1, ...(S.key === 'sea' ? { intermediate: false } : {}),
    });
  }
  return out;
}

/** Ships whose approved audit is paid for but that still lack the certificate level (inland), so no certificate can be generated yet. */
export function awaitingLevel(S: SchemeConfig, sd: SchemeData, certs: Certificate[], isPaid: (a: Audit) => boolean, hasLevel: (v: Vessel) => boolean) {
  if (S.key !== 'inland') return [];
  const out: { vessel: Vessel; audit: Audit }[] = [];
  for (const a of sd.audits.filter((x) => x.status === 'Approved').sort((x, y) => y.date.localeCompare(x.date))) {
    const v = S.vessels.find((x) => x.id === a.vesselId);
    if (!v || out.some((o) => o.vessel.id === v.id) || certs.some((c) => c.vesselId === v.id && !c.revoked && (c.extendedTo ?? c.expires) >= TODAY)) continue;
    if (isPaid(a) && !hasLevel(v)) out.push({ vessel: v, audit: a });
  }
  return out;
}

/** The certificate a ship holds now (not revoked, not an interim one), newest first: its issue date is the ship's certification date. */
export function currentCerts(S: SchemeConfig, ops?: OpsState, sd?: SchemeData): Map<string, Certificate> {
  const m = new Map<string, Certificate>();
  for (const c of [...certificates(S, ops, sd)].sort((a, b) => b.issued.localeCompare(a.issued))) {
    if (c.vesselId && !c.revoked && !c.interim && !m.has(c.vesselId)) m.set(c.vesselId, c);
  }
  return m;
}
export const certFor = (S: SchemeConfig, vesselId: string, ops?: OpsState) => certificates(S, ops).find((c) => c.vesselId === vesselId && !c.interim);

/** Certificate changes in one month, sent monthly by Business Support to incentive providers ("GA Amendments"). */
export function amendments(S: SchemeConfig, month: string, ops?: OpsState) {
  const rows: { cert: Certificate; change: string; date: string }[] = [];
  const all = certificates(S, ops);
  /* The client's list tells a first certificate from a renewed one: a renewed one has an earlier certificate for the same ship or office. */
  const issued = (c: Certificate) => (all.some((x) => x.id !== c.id && x.kind === c.kind && !x.interim && x.issued < c.issued && (c.vesselId ? x.vesselId === c.vesselId : !x.vesselId && x.company === c.company)) ? 'Renewed' : 'Newly certified');
  const word = (c: Certificate, kind: string) => (kind === 'Issued' ? issued(c) : kind === 'Extension' ? 'Extended' : certStatusLabel(kind));
  for (const c of all) {
    if (c.events) {
      // From the API: every event in the month, and an expiry that was not extended.
      for (const e of c.events) if (e.date.startsWith(month)) rows.push({ cert: c, change: word(c, e.kind), date: e.date });
      if (c.expires.startsWith(month) && !c.extendedTo && !c.revoked) rows.push({ cert: c, change: 'Expired', date: c.expires });
      continue;
    }
    if (c.issued.startsWith(month)) rows.push({ cert: c, change: issued(c), date: c.issued });
    if (c.revoked?.startsWith(month)) rows.push({ cert: c, change: 'Withdrawn', date: c.revoked });
    if (c.expires.startsWith(month) && !c.extendedTo) rows.push({ cert: c, change: 'Expired', date: c.expires });
    for (const e of ops?.certEvents[c.id] ?? []) if (e.date.startsWith(month) || TODAY.startsWith(month)) rows.push({ cert: c, change: e.kind, date: e.date });
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date));
}

/* ───────────── Due and overdue (Ships due-overdue list) ───────────── */

/** Usual port of call, as in the surveyors' planning sheet. */
const PORTS: Record<string, string> = {
  v1: 'Rotterdam', v10: 'Stavanger', v11: 'Piraeus', v2: 'Antwerp', v3: 'Gibraltar', v4: 'Zeebrugge', v5: 'Hamburg', v6: 'Tarragona', v7: 'Den Helder', v8: 'Lübeck', v9: 'Sines',
  i1: 'Duisburg', i2: 'Mannheim', i3: 'Nijmegen', i4: 'Linz', i5: 'Basel', i6: 'Venlo', i7: 'Köln',
};
export const portOf = (vesselId: string) => PORTS[vesselId] ?? '–';

export interface DueRow {
  vessel: Vessel;
  /** Survey type code as used in the planning sheet: I initial, A1/A2 annual, R renewal, RI re-inspection. */
  code: string;
  kind: string;
  due: string;
  windowFrom: string;
  windowTo: string;
  last?: string;
  port: string;
  /** Open audit already planned for this ship, if any. */
  planned?: Audit;
  overdue: boolean;
  proposals: OpsState['proposals'];
}

export function dueList(S: SchemeConfig, sd: SchemeData, ops?: OpsState): DueRow[] {
  const rows: DueRow[] = [];
  const certOf = new Map<string, Certificate>();
  for (const x of certificates(S, ops)) if (x.vesselId && !x.interim && !certOf.has(x.vesselId)) certOf.set(x.vesselId, x); // an interim certificate is not a certification cycle
  /* With the real register, a ship without a certificate on record only has a first survey due when it applied. */
  const applied = S.certs ? new Set(sd.applications.filter((a) => a.status === 'Accepted' && a.ship).map((a) => a.ship!.number)) : null;
  for (const v of S.vessels) {
    if (!isActive(v)) continue;
    const c = certOf.get(v.id);
    const open = sd.audits.filter((a) => a.vesselId === v.id && a.status !== 'Approved').sort((a, b) => a.date.localeCompare(b.date))[0];
    const proposals = (ops?.proposals ?? []).filter((p) => p.vesselId === v.id && !p.planned);
    if (applied && (!c || c.revoked) && !open && !applied.has(v.ref)) continue;
    let code: string, kind: string, due: string, last: string | undefined;
    if (!c || c.revoked) {
      code = 'I'; kind = S.key === 'sea' ? 'Initial ship survey' : 'Initial inspection';
      due = open?.date ?? addDays(TODAY, 30); last = c?.issued;
    } else if (S.key === 'inland') {
      code = 'RI'; kind = 'Re-inspection'; due = c.extendedTo ?? c.expires; last = c.issued;
    } else {
      // Three-year cycle: annual 1 and 2 around each anniversary, renewal before expiry.
      const a1 = addYears(c.issued, 1), a2 = addYears(c.issued, 2);
      const end = c.extendedTo ?? c.expires;
      const steps: [string, string, string][] = [['A1', 'Annual ship survey 1', a1], ['A2', 'Annual ship survey 2', a2], ['R', 'Renewal ship survey', end]];
      [code, kind, due] = c.annualDone !== undefined ? steps[Math.min(c.annualDone, 2)]
        : a1 >= addDays(TODAY, -90) ? ['A1', 'Annual ship survey 1', a1]
        : a2 >= addDays(TODAY, -90) ? ['A2', 'Annual ship survey 2', a2]
        : ['R', 'Renewal ship survey', end];
      if (c.intermediate && (code === 'A1' || code === 'A2')) { code = 'IM'; kind = 'Intermediate survey (instead of 2 annual)'; due = addDays(c.issued, Math.round(1.5 * 365)); }
      last = c.issued;
    }
    // Annual and intermediate surveys: 3 months either side of the due date; renewal and initial: by the due date.
    const windowFrom = addDays(due, -90), windowTo = code === 'A1' || code === 'A2' || code === 'IM' ? addDays(due, 90) : due;
    if (daysFrom(due) > 180 && !open) continue;
    rows.push({ vessel: v, code, kind, due, windowFrom, windowTo, last, port: portOf(v.id), planned: open, overdue: windowTo < TODAY && !open, proposals });
  }
  return rows.sort((a, b) => Number(b.overdue) - Number(a.overdue) || a.due.localeCompare(b.due));
}

/* ───────────── Invoices ───────────── */

export interface Invoice {
  id: string; no: string; company: string; vesselId?: string; what: string; date: string; net: number; vat: number; status: 'To raise' | 'Raised' | 'Exported to finance' | 'Paid';
  /** API mode: what a "To raise" row is the fee for, and when the last payment reminder went out. */
  raise?: { auditId?: string; applicationId?: string };
  remindedOn?: string;
}

/** Seagoing fee schedule (sample amounts) and inland tariffs from the invoice templates ("Buiten NL" = no Dutch VAT). */
export const TARIFFS: Record<SchemeKey, { name: string; amount: number; note?: string }[]> = {
  sea: [
    { name: 'Application fee', amount: 1250 }, { name: 'Office audit fee', amount: 3400 },
    { name: 'Annual fee', amount: 1850 }, { name: 'Renewal fee', amount: 2950 },
    { name: 'Cluster surveys (e.g. Qatar)', amount: 0, note: 'Per ship fee, 5 % surcharge shown on the client copy' },
  ],
  inland: [
    { name: 'Push boat / barge', amount: 620 }, { name: 'Vessel below 1,250 t', amount: 745 },
    { name: 'Vessel below 2,500 t', amount: 885 }, { name: 'River cruise vessel', amount: 1925 },
    { name: 'Pre-inspection and travel', amount: 0, note: 'Charged at cost' },
  ],
};
const inlandFee = (type: string) => (type === 'cruise' || type === 'terminal' ? 1925 : type === 'push' ? 620 : type === 'sand' || type === 'dry' ? 885 : 745);
const vatFor = (flag: string, net: number) => (flag === 'NL' ? Math.round(net * 0.21) : 0);

export function invoices(S: SchemeConfig, sd: SchemeData, ops?: OpsState): Invoice[] {
  if (S.invs) return S.invs; // from the API: what is waiting, raised, with finance and paid
  const out: Invoice[] = [];
  let n = S.key === 'sea' ? 40 : 70;
  const no = () => `${S.key === 'sea' ? 'SE' : 'IS'} 026.${String(++n).padStart(3, '0')}`;
  const vessel = (id?: string) => S.vessels.find((v) => v.id === id);
  for (const c of certificates(S, ops)) {
    const v = vessel(c.vesselId);
    if (c.revoked || c.interim) continue;
    const net = S.key === 'inland' ? inlandFee(v?.type ?? '') : c.kind === 'Office' ? 3400 : c.version > 1 ? 2950 : 1850;
    const what = S.key === 'inland' ? `Inspection fee · ${c.level}` : c.kind === 'Office' ? 'Office audit fee' : c.version > 1 ? 'Renewal fee' : 'Annual fee';
    out.push({ id: `inv-${c.id}`, no: no(), company: c.company, vesselId: c.vesselId, what, date: c.issued, net, vat: vatFor(v?.flag ?? '', net), status: c.issued >= '2026-01-01' ? 'Raised' : 'Paid' });
  }
  for (const a of sd.audits.filter((x) => x.status === 'Approved' || x.status === 'Submitted')) {
    const v = vessel(a.vesselId);
    const net = S.key === 'inland' ? inlandFee(v?.type ?? '') : a.auditType === 'office' ? 3400 : 1850;
    out.push({ id: `inv-${a.id}`, no: '–', company: v?.company ?? '', vesselId: a.vesselId, what: `${a.ref} · ${S.key === 'inland' ? 'inspection fee' : a.auditType === 'office' ? 'office audit fee' : 'survey fee'}`, date: a.date, net, vat: vatFor(v?.flag ?? '', net), status: 'To raise' });
  }
  for (const app of sd.applications.filter((x) => x.status === 'Accepted' && x.ship)) {
    out.push({ id: `inv-${app.id}`, no: '–', company: app.company, what: `${app.ref} · application fee`, date: app.received, net: S.key === 'sea' ? 1250 : 0, vat: 0, status: 'To raise' });
  }
  return out.filter((i) => i.net > 0).map((i) => {
    const status = ops?.invoices[i.id] ?? i.status;
    return { ...i, status, no: i.no === '–' && status !== 'To raise' ? `${S.key === 'sea' ? 'SE' : 'IS'} 026.${String(100 + out.indexOf(i)).padStart(3, '0')}` : i.no };
  }).sort((a, b) => b.date.localeCompare(a.date));
}
export const money = (n: number) => `€ ${n.toLocaleString('en-GB')}`;

/* ───────────── CO₂ (inland) ───────────── */

/** Indicative kg CO₂ per kWh by fuel (well-to-wake). The GA CO₂ calculation sheet replaces this once connected. */
const CO2_PER_KWH: Record<string, number> = { 'Diesel (fossil)': 0.69, 'HVO (Biofuel)': 0.11, 'GTL': 0.7, 'LNG': 0.56, 'Electric (grid)': 0.33, 'Electric (green)': 0 };
const LOAD = 0.55;

export interface Co2Row { vessel: Vessel; audit: Audit; kwh: number; tonnes: number; perKwh: number; fuels: string[] }
export function co2Registrations(S: SchemeConfig, sd: SchemeData): Co2Row[] {
  return sd.audits.filter((a) => a.engines.length).map((a) => {
    const vessel = S.vessels.find((v) => v.id === a.vesselId)!;
    let kwh = 0, kg = 0;
    for (const e of a.engines) {
      const k = (Number(e.kw) || 0) * (Number(e.hours) || 0) * LOAD;
      kwh += k; kg += k * (CO2_PER_KWH[e.fuel] ?? 0.69);
    }
    return { vessel, audit: a, kwh: Math.round(kwh), tonnes: Math.round(kg / 100) / 10, perKwh: kwh ? Math.round((kg / kwh) * 1000) / 1000 : 0, fuels: [...new Set(a.engines.map((e) => e.fuel))] };
  });
}

/* ───────────── Library ───────────── */

export interface LibraryItem { name: string; group: string; version?: string; use: string; who: string; /** Checklist already loaded in the platform. */ checklistId?: string }

const SEA_TYPES = ['Oil tanker', 'Chemical tanker', 'Bulk carrier', 'General cargo carrier (GCC)', 'Cement carrier (BCE)', 'LNG carrier', 'LPG carrier', 'Container carrier', 'Offshore supply', 'Ro-Ro'];
const SEA_VERSION: Record<string, string> = { 'Oil tanker': '2025 1.1', 'Chemical tanker': '2025 2.0', 'Cement carrier (BCE)': '2025 2.0' };

export function library(scheme: SchemeKey): LibraryItem[] {
  if (scheme === 'sea') return [
    ...SEA_TYPES.flatMap((t) => [
      { name: `${t} · office checklist`, group: 'Blank checklists', version: SEA_VERSION[t] ?? '2025 1.0', use: 'Office audit of the ship manager', who: 'Office auditor', checklistId: t === 'Oil tanker' ? 'CLS01' : undefined },
      { name: `${t} · ship checklist`, group: 'Blank checklists', version: SEA_VERSION[t] ?? '2025 1.0', use: 'Ship survey on board', who: 'Surveyor', checklistId: t === 'Oil tanker' ? 'CLS02' : undefined },
    ]),
    { name: 'Agenda initial survey ship', group: 'Templates', use: 'Sent to the company before the initial ship survey', who: 'Surveyor' },
    { name: 'Agenda office audit', group: 'Templates', use: 'Sent to the office before the audit', who: 'Office auditor' },
    { name: '01 Office Audit Note', group: 'Templates', version: '2.5', use: 'Findings handed over at the end of the office audit', who: 'Office auditor' },
    { name: '01 Office Audit Report', group: 'Templates', version: '2.5', use: 'Report sent to the client after the office audit', who: 'Office auditor' },
    { name: '02 Ship Survey Note', group: 'Templates', version: '2.6', use: 'Findings handed to the master at the end of the survey', who: 'Surveyor' },
    { name: '02 Ship Survey Report', group: 'Templates', version: '2.6', use: 'Report sent to the client after the survey', who: 'Surveyor' },
    { name: 'Ship survey mini work instruction (miniWI)', group: 'Work instructions', use: 'Certification checks after a ship survey', who: 'Certification team' },
    { name: 'Office audit mini work instruction (miniWI)', group: 'Work instructions', use: 'Certification checks after an office audit', who: 'Certification team' },
    { name: 'Seacure for Operations · Regulations and flowchart', group: 'Regulations', version: '2026-04-10', use: 'Scheme rules', who: 'Everyone' },
    { name: 'Info on Application Certification Procedure', group: 'Regulations', use: 'From application to certificate', who: 'Everyone' },
    { name: 'Seagoing Application Form', group: 'Regulations', use: 'Blank application form, also on greenaward.org', who: 'Certification team' },
  ];
  return [
    { name: 'Inland navigation (binnenvaart) checklist', group: 'Blank checklists', version: '2023', use: 'Vessel inspection', who: 'Inspector', checklistId: 'CLI01' },
    { name: 'River cruise vessels checklist', group: 'Blank checklists', version: '2023', use: 'River cruise vessel inspection', who: 'Inspector' },
    { name: 'River cruise terminal checklist', group: 'Blank checklists', version: '2023', use: 'Terminal inspection (a site, not a vessel)', who: 'Inspector' },
    { name: "Reader's Guide · GA Inland Navigation", group: 'Guides', version: '2023', use: 'How the inland checklist is read and scored', who: 'Everyone' },
    { name: "Reader's Guide · GA River Cruise Vessels", group: 'Guides', version: '2023', use: 'How the river cruise checklist is read and scored', who: 'Everyone' },
    { name: 'CO₂ Calculation GA Inland Navigation', group: 'CO₂', version: '2025 v1.0', use: 'CO₂ registration from the checklist CO₂ question', who: 'Inspector, research' },
    { name: 'CO₂ Calculation GA River Cruise Vessels', group: 'CO₂', version: '2025', use: 'CO₂ registration for river cruise vessels', who: 'Inspector, research' },
    { name: 'Annex 4 · Inland Regulations', group: 'Regulations', version: '2011', use: 'Scheme rules (English translation)', who: 'Everyone' },
    { name: 'Office checks · certification for inland shipping', group: 'Regulations', use: 'Service offering for the office review', who: 'Office reviewer' },
    { name: 'Inland ship inspection letter (SLT)', group: 'Templates', use: 'Letter to the client after certification', who: 'Certification team' },
  ];
}
