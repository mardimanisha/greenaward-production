'use client';

import { useSyncExternalStore } from 'react';
import { api, apiConfigured, ApiError, supabaseConfigured } from '@gaf/auth';
import { emptyPortal, fetchPortal, periodToApi, type LiveInfo } from './live';
import { isShipWaste } from './ship-waste';
import type { SchemeKey } from './workspaces';
import { uploadDocuments } from './uploads';

/*
 * Client Portal records, one set per workspace.
 * Connected (Supabase sign-in and NEXT_PUBLIC_API_URL set): the signed-in client's records come from the Green Award
 * API (live.ts) and every change is sent to it. Otherwise sample records are kept in this browser (localStorage) so
 * every flow can be tried. The pages are the same either way.
 */
export const LIVE = supabaseConfigured && apiConfigured;

export type VesselStatus = 'certified' | 'applied' | 'not-enrolled' | 'expired';
export interface Vessel { id: string; name: string; type: string; ref: string; flag: string; built: string; status: VesselStatus; programme: string }

/** closed: withdrawn, or not accepted by Green Award. */
export type AppStatus = 'in-progress' | 'action' | 'certified' | 'closed';
export interface StepLog { step: number; date: string; note?: string }
export interface Application {
  /** The reference shown, e.g. APP-S-1044. `key` is the API's id, when connected. */
  id: string; key?: string; vesselId: string; programme: string; submitted: string; status: AppStatus;
  /** Index into the programme's steps (stepsFor) of the step now under way. */
  stage: number;
  /** Seagoing only: office steps are skipped while the office certificate is valid. */
  officeNeeded: boolean;
  log: StepLog[]; files: string[]; contact: string; note?: string;
  /** The answers given on the application form, section by section, as the client saw them. */
  form?: FormSection[];
}
export interface FormSection { title: string; rows: [string, string][] }

export type AuditStatus = 'proposed' | 'confirmed' | 'change-requested' | 'completed';
export interface PartScore { id: string; score: number; min: number; max: number; unit: '%' | 'pts' | 'met' }
export interface Audit {
  id: string; key?: string; kind: string; vesselId: string | null; date: string; days: number; status: AuditStatus;
  person: string; place: string; result?: 'passed' | 'conditional' | 'failed'; parts?: PartScore[]; request?: { date: string; note: string };
}

export type FindingStatus = 'open' | 'submitted' | 'closed';
export interface Finding {
  id: string; key?: string; auditId: string; vesselId: string | null; part: string; severity: 'major' | 'minor' | 'observation' | 'improvement';
  text: string; due: string; status: FindingStatus; response?: { text: string; files: string[]; date: string }; closedNote?: string;
}

export interface Certificate { id: string; number: string; vesselId: string | null; kind: string; issued: string; expires: string; nextSurvey?: string }

export type InvoiceStatus = 'open' | 'paid';
export interface Invoice { id: string; number: string; date: string; due: string; text: string; vesselId: string | null; amount: number; status: InvoiceStatus; paid?: string }

export interface Co2Report { id: string; vesselId: string; period: string; fuel: string; tonnes: number; distance: number; co2: number; status: 'submitted' | 'verified'; label?: string }

export interface Contact { name: string; role: string; email: string; phone: string; main?: boolean }
export interface Organisation { name: string; country: string; address: string; doc: string; contacts: Contact[] }

export interface WorkspaceData {
  vessels: Vessel[]; applications: Application[]; audits: Audit[]; findings: Finding[];
  certificates: Certificate[]; invoices: Invoice[]; co2: Co2Report[];
}
export interface PortalData {
  version: number; organisation: Organisation; sea: WorkspaceData; inland: WorkspaceData;
  /** Connected: the company of each workspace (a client company is one company per workspace). */
  orgs?: Partial<Record<SchemeKey, Organisation>>;
  /** Connected: which workspaces are open, and what went wrong last. */
  live?: LiveInfo;
}
/** The organisation shown in a workspace. */
export const orgOf = (all: PortalData, scheme: SchemeKey) => all.orgs?.[scheme] ?? all.organisation;

/* ---------- dates ---------- */

const DAY = 86_400_000;
const pad = (n: number) => String(n).padStart(2, '0');
/** A calendar date (YYYY-MM-DD) read as local midnight, so dates never shift by a time zone. */
export const parseDate = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00`);
export const today = () => new Date(new Date().toDateString());
/** ISO date `n` days from today, in local time. */
export const day = (n: number) => { const t = today(); t.setDate(t.getDate() + n); return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`; };
export const daysUntil = (iso: string) => !iso ? NaN : Math.round((parseDate(iso).getTime() - today().getTime()) / DAY);
export const fmtDate = (iso: string) => !iso ? '—' : parseDate(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
export const fmtMoney = (n: number) => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'EUR' }).format(n);

/* ---------- sample records ---------- */

const ORGANISATION: Organisation = {
  name: 'Meridian Maritime B.V.', country: 'Netherlands', address: 'Wilhelminakade 91, 3072 AP Rotterdam', doc: 'DOC holder IMO 5873421',
  contacts: [
    { name: 'Sanne Visser', role: 'Fleet manager (main contact)', email: 'fleet@meridian-maritime.example', phone: '+31 10 555 0140', main: true },
    { name: 'Ahmed Haddad', role: 'Designated Person Ashore', email: 'dpa@meridian-maritime.example', phone: '+31 10 555 0141' },
    { name: 'Ruth Jansen', role: 'Accounts payable', email: 'invoices@meridian-maritime.example', phone: '+31 10 555 0150' },
  ],
};

function seedSea(): WorkspaceData {
  return {
    vessels: [
      { id: 's1', name: 'Nordic Aurora', type: 'oil', ref: '9734513', flag: 'Norway', built: '2016', status: 'certified', programme: 'ship' },
      { id: 's2', name: 'Marina Celeste', type: 'chem', ref: '9681209', flag: 'Malta', built: '2014', status: 'certified', programme: 'ship' },
      { id: 's3', name: 'Pacific Lumen', type: 'lng', ref: '9812042', flag: 'Greece', built: '2019', status: 'applied', programme: 'ship' },
      { id: 's4', name: 'Kestrel Bay', type: 'bulk', ref: '9590113', flag: 'Liberia', built: '2011', status: 'not-enrolled', programme: 'ship' },
    ],
    applications: [
      {
        id: 'APP-S-1043', vesselId: 's3', programme: 'ship', submitted: day(-38), status: 'in-progress', stage: 4, officeNeeded: false,
        log: [{ step: 0, date: day(-38) }, { step: 1, date: day(-21), note: 'Desk review complete. No questions.' }],
        files: ['Pacific-Lumen-ship-checklist.xlsx', 'DOC-Meridian-2024.pdf', 'SMC-Pacific-Lumen.pdf'], contact: 'Sanne Visser',
      },
      {
        id: 'APP-S-0977', vesselId: 's2', programme: 'ship', submitted: day(-1150), status: 'certified', stage: 7, officeNeeded: false,
        log: [{ step: 0, date: day(-1150) }, { step: 1, date: day(-1132) }, { step: 4, date: day(-1110) }, { step: 5, date: day(-1100) }, { step: 6, date: day(-1095) }],
        files: ['Marina-Celeste-ship-checklist.xlsx', 'SMC-Marina-Celeste.pdf'], contact: 'Sanne Visser',
      },
      {
        id: 'APP-S-0951', vesselId: 's1', programme: 'ship', submitted: day(-760), status: 'certified', stage: 7, officeNeeded: true,
        log: [{ step: 0, date: day(-760) }, { step: 1, date: day(-742) }, { step: 2, date: day(-722) }, { step: 3, date: day(-712) }, { step: 4, date: day(-700) }, { step: 5, date: day(-692) }, { step: 6, date: day(-688) }],
        files: ['Nordic-Aurora-ship-checklist.xlsx', 'Office-checklist.xlsx', 'DOC-Meridian-2024.pdf', 'SMC-Nordic-Aurora.pdf'], contact: 'Sanne Visser',
      },
    ],
    audits: [
      { id: 'AU-S-221', kind: 'Initial ship survey', vesselId: 's3', date: day(12), days: 1, status: 'proposed', person: 'Rahul Menon', place: 'Port of Rotterdam, Gate Terminal' },
      { id: 'AU-S-219', kind: 'Renewal ship survey', vesselId: 's2', date: day(34), days: 1, status: 'confirmed', person: 'Grace Okafor', place: 'Antwerp, Kallo berth 1602' },
      { id: 'AU-S-226', kind: 'Annual ship survey', vesselId: 's1', date: day(58), days: 1, status: 'proposed', person: 'Erik Lindqvist', place: 'Mongstad, Norway' },
      {
        id: 'AU-S-205', kind: 'Annual ship survey', vesselId: 's2', date: day(-31), days: 1, status: 'completed', person: 'Tomás Ribeiro', place: 'Sines, Portugal', result: 'conditional',
        parts: [{ id: 'basic', score: 112, min: 114, max: 114, unit: 'met' }, { id: 'ranking', score: 78, min: 60, max: 100, unit: '%' }, { id: 'visual', score: 91, min: 0, max: 100, unit: '%' }],
      },
      {
        id: 'AU-S-198', kind: 'Annual ship survey', vesselId: 's1', date: day(-322), days: 1, status: 'completed', person: 'Erik Lindqvist', place: 'Rotterdam', result: 'passed',
        parts: [{ id: 'basic', score: 114, min: 114, max: 114, unit: 'met' }, { id: 'ranking', score: 83, min: 60, max: 100, unit: '%' }, { id: 'visual', score: 94, min: 0, max: 100, unit: '%' }],
      },
      {
        id: 'AU-S-180', kind: 'Office audit', vesselId: null, date: day(-722), days: 2, status: 'completed', person: 'Rahul Menon and Grace Okafor', place: 'Meridian Maritime office, Rotterdam', result: 'passed',
        parts: [{ id: 'basic', score: 96, min: 96, max: 96, unit: 'met' }, { id: 'ranking', score: 81, min: 60, max: 100, unit: '%' }],
      },
    ],
    findings: [
      { id: 'F-S-3105', auditId: 'AU-S-205', vesselId: 's2', part: 'basic', severity: 'major', text: 'Garbage record book entries were not signed by the master for three consecutive weeks (MARPOL Annex V).', due: day(6), status: 'open' },
      { id: 'F-S-3106', auditId: 'AU-S-205', vesselId: 's2', part: 'basic', severity: 'major', text: 'Emergency fire pump capacity test was overdue by two months in the planned maintenance system.', due: day(-3), status: 'open' },
      {
        id: 'F-S-3107', auditId: 'AU-S-205', vesselId: 's2', part: 'ranking', severity: 'minor', text: 'Oily water separator 15 ppm alarm test was not recorded in the planned maintenance system.', due: day(14), status: 'submitted',
        response: { text: 'Test carried out and recorded; PMS job added at a 3-monthly interval. Screenshot attached.', files: ['OWS-alarm-test.pdf'], date: day(-4) },
      },
      { id: 'F-S-3108', auditId: 'AU-S-205', vesselId: 's2', part: 'visual', severity: 'observation', text: 'Corrosion on the forecastle mooring winch foundation.', due: day(-10), status: 'closed', response: { text: 'Area chipped and coated during the port stay.', files: ['winch-after.jpg'], date: day(-20) }, closedNote: 'Accepted by the surveyor.' },
      { id: 'F-S-2870', auditId: 'AU-S-198', vesselId: 's1', part: 'ranking', severity: 'minor', text: 'Ballast water management plan not updated after the BWTS software upgrade.', due: day(-290), status: 'closed', response: { text: 'Plan revised and approved by class.', files: ['BWMP-rev4.pdf'], date: day(-300) }, closedNote: 'Accepted.' },
    ],
    certificates: [
      { id: 'c-office', number: 'GA-O-2024-0098', vesselId: null, kind: 'Office certificate', issued: day(-712), expires: day(383) },
      { id: 'c-s1', number: 'GA-S-2024-0412', vesselId: 's1', kind: 'Ship certificate', issued: day(-688), expires: day(407), nextSurvey: day(58) },
      { id: 'c-s2', number: 'GA-S-2023-0377', vesselId: 's2', kind: 'Ship certificate', issued: day(-1040), expires: day(55), nextSurvey: day(34) },
    ],
    invoices: [
      { id: 'i1', number: 'GA-2026-0811', date: day(-21), due: day(9), text: 'Initial review and ship survey', vesselId: 's3', amount: 4650, status: 'open' },
      { id: 'i2', number: 'GA-2026-0702', date: day(-40), due: day(-10), text: 'Annual ship survey', vesselId: 's2', amount: 2850, status: 'open' },
      { id: 'i3', number: 'GA-2026-0533', date: day(-120), due: day(-90), text: 'Annual certification fee 2026', vesselId: 's1', amount: 1900, status: 'paid', paid: day(-95) },
      { id: 'i4', number: 'GA-2026-0534', date: day(-120), due: day(-90), text: 'Annual certification fee 2026', vesselId: 's2', amount: 1900, status: 'paid', paid: day(-95) },
      { id: 'i5', number: 'GA-2026-0198', date: day(-320), due: day(-290), text: 'Annual ship survey', vesselId: 's1', amount: 2850, status: 'paid', paid: day(-301) },
    ],
    co2: [
      { id: 'g1', vesselId: 's1', period: '2025', fuel: 'VLSFO, MGO', tonnes: 9120, distance: 61800, co2: 28650, status: 'verified', label: 'B' },
      { id: 'g2', vesselId: 's2', period: '2025', fuel: 'VLSFO, MGO', tonnes: 6240, distance: 52300, co2: 19610, status: 'verified', label: 'C' },
      { id: 'g3', vesselId: 's1', period: '2024', fuel: 'VLSFO, MGO', tonnes: 9480, distance: 60100, co2: 29780, status: 'verified', label: 'C' },
    ],
  };
}

function seedInland(): WorkspaceData {
  return {
    vessels: [
      { id: 'n1', name: 'Rijnvaart 7', type: 'dry', ref: '02334567', flag: 'Netherlands', built: '2008', status: 'certified', programme: 'cargo' },
      { id: 'n2', name: 'Waalstroom', type: 'container', ref: '02336789', flag: 'Netherlands', built: '2012', status: 'certified', programme: 'cargo' },
      { id: 'n3', name: 'Amadora', type: 'cruise', ref: '02339011', flag: 'Switzerland', built: '2018', status: 'applied', programme: 'cruise' },
      { id: 'n4', name: 'Mosella', type: 'tanker', ref: '04801234', flag: 'Germany', built: '2005', status: 'not-enrolled', programme: 'cargo' },
    ],
    applications: [
      {
        id: 'APP-I-0318', vesselId: 'n3', programme: 'cruise', submitted: day(-6), status: 'action', stage: 1, officeNeeded: false,
        log: [{ step: 0, date: day(-6) }], files: ['Amadora-programma-van-eisen.xlsx', 'Amadora-engine-certificates.pdf'], contact: 'Sanne Visser',
        note: 'Please upload the Union certificate for Amadora so we can finish the first checks.',
      },
      {
        id: 'APP-I-0244', vesselId: 'n1', programme: 'cargo', submitted: day(-300), status: 'certified', stage: 5, officeNeeded: false,
        log: [{ step: 0, date: day(-300) }, { step: 1, date: day(-288) }, { step: 2, date: day(-262) }, { step: 3, date: day(-255) }, { step: 4, date: day(-250) }],
        files: ['Rijnvaart-7-programma-van-eisen.xlsx', 'Rijnvaart-7-engines.pdf'], contact: 'Sanne Visser',
      },
    ],
    audits: [
      { id: 'IN-0412', kind: 'Re-inspection', vesselId: 'n2', date: day(26), days: 1, status: 'proposed', person: 'Femke de Graaf', place: 'Nijmegen, Waalhaven berth 4' },
      {
        id: 'IN-0377', kind: 'Initial inspection', vesselId: 'n1', date: day(-262), days: 1, status: 'completed', person: 'Lukas Becker', place: 'Duisburg-Ruhrort', result: 'passed',
        parts: [{ id: 'a', score: 74, min: 50, max: 100, unit: 'pts' }, { id: 'b', score: 61, min: 40, max: 100, unit: 'pts' }],
      },
      {
        id: 'IN-0201', kind: 'Initial inspection', vesselId: 'n2', date: day(-1040), days: 1, status: 'completed', person: 'Julien Moreau', place: 'Rotterdam, Maasvlakte', result: 'passed',
        parts: [{ id: 'a', score: 58, min: 50, max: 100, unit: 'pts' }, { id: 'b', score: 47, min: 40, max: 100, unit: 'pts' }],
      },
    ],
    findings: [
      { id: 'F-I-0912', auditId: 'IN-0377', vesselId: 'n1', part: 'b', severity: 'minor', text: 'Shore power use is claimed in List B, but no shore power log was kept on board.', due: day(20), status: 'open' },
      { id: 'F-I-0913', auditId: 'IN-0377', vesselId: 'n1', part: 'a', severity: 'observation', text: 'Engine hour meter of the bow thruster engine was not readable.', due: day(-200), status: 'closed', response: { text: 'Meter replaced.', files: ['hour-meter.jpg'], date: day(-230) }, closedNote: 'Accepted.' },
    ],
    certificates: [
      { id: 'c-n1', number: 'GAB-2026-1188', vesselId: 'n1', kind: 'Green Award certificate', issued: day(-250), expires: day(-262 + 1095) },
      { id: 'c-n2', number: 'GAB-2023-0731', vesselId: 'n2', kind: 'Green Award certificate', issued: day(-1030), expires: day(-1040 + 1095) },
    ],
    invoices: [
      { id: 'j1', number: 'GA-2026-0889', date: day(-6), due: day(24), text: 'Application and first checks', vesselId: 'n3', amount: 450, status: 'open' },
      { id: 'j2', number: 'GA-2026-0560', date: day(-110), due: day(-80), text: 'Annual contribution 2026', vesselId: 'n1', amount: 395, status: 'paid', paid: day(-84) },
      { id: 'j3', number: 'GA-2026-0561', date: day(-110), due: day(-80), text: 'Annual contribution 2026', vesselId: 'n2', amount: 395, status: 'paid', paid: day(-84) },
      { id: 'j4', number: 'GA-2026-0141', date: day(-280), due: day(-250), text: 'Inspection', vesselId: 'n1', amount: 1150, status: 'paid', paid: day(-255) },
    ],
    co2: [
      { id: 'h1', vesselId: 'n1', period: 'Q3 2026', fuel: 'EN 590 diesel', tonnes: 61, distance: 9800, co2: 195, status: 'submitted' },
      { id: 'h2', vesselId: 'n1', period: 'Q2 2026', fuel: 'EN 590 diesel', tonnes: 66, distance: 10400, co2: 211, status: 'verified' },
      { id: 'h3', vesselId: 'n2', period: 'Q3 2026', fuel: 'HVO', tonnes: 48, distance: 8700, co2: 26, status: 'submitted' },
    ],
  };
}

const VERSION = 2;
const KEY = 'gaf-portal-data';
const seed = (): PortalData => ({ version: VERSION, organisation: ORGANISATION, sea: seedSea(), inland: seedInland() });

/* ---------- store ---------- */

let cache: PortalData | null = null;
const listeners = new Set<() => void>();

let loading = false;

function load(): PortalData {
  if (LIVE) {
    // Null until the API answers; the page shows a spinner meanwhile.
    if (!cache && !loading) void refresh();
    return cache as PortalData;
  }
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as PortalData) : null;
    cache = parsed && parsed.version === VERSION ? parsed : seed();
  } catch { cache = seed(); }
  return cache;
}

function save(next: PortalData) {
  cache = next;
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage blocked: keep in memory */ }
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** Connected: loads the signed-in client's records from the API again. */
export async function refresh(): Promise<void> {
  if (!LIVE) return;
  loading = true;
  try {
    cache = await fetchPortal(VERSION);
  } catch (e) {
    cache = emptyPortal(VERSION, e instanceof Error ? e.message : 'We could not reach the Green Award service.');
  } finally {
    loading = false;
    listeners.forEach((l) => l());
  }
}

/** Forget the loaded records, e.g. at sign-out, so the next person starts clean. */
export function clearPortalData() {
  if (!LIVE) return;
  cache = null;
  listeners.forEach((l) => l());
}

/** Clears the message about the last problem. */
export function dismissError() {
  if (!cache?.live?.error) return;
  cache = { ...cache, live: { ...cache.live, error: undefined } };
  listeners.forEach((l) => l());
}

/** Connected: sends a change, then reloads. A refusal is shown at the top of the page. */
async function send(path: string, body?: unknown, method: 'POST' | 'PATCH' = 'POST'): Promise<boolean> {
  try {
    await api(path, { method, body });
    await refresh();
    return true;
  } catch (e) {
    showError(e instanceof ApiError || e instanceof Error ? e.message : 'The change could not be saved.');
    return false;
  }
}

function showError(message: string) {
  if (cache) { cache = { ...cache, live: { ...(cache.live ?? { workspaces: [], problems: [] }), error: message } }; listeners.forEach((l) => l()); }
}

/** Connected: sends a change that records files, uploads each file's content to the id the API answers, then reloads. */
async function sendWithFiles(scheme: SchemeKey, path: string, body: unknown): Promise<boolean> {
  try {
    const res = await api<{ documents?: { id: string; name: string }[] }>(path, { method: 'POST', body });
    const failed = await uploadDocuments(scheme, res.documents);
    await refresh();
    if (failed.length) showError(`Saved, but these files could not be uploaded: ${failed.join(', ')}. Send them again from the application.`);
    return true;
  } catch (e) {
    showError(e instanceof ApiError || e instanceof Error ? e.message : 'The change could not be saved.');
    return false;
  }
}
const keyOf = <T extends { id: string; key?: string }>(list: T[], id: string) => list.find((x) => x.id === id)?.key ?? id;

/** All portal records; null while rendering on the server (static export). */
export function usePortalData(): PortalData | null {
  return useSyncExternalStore(subscribe, load, () => null);
}

/** Change one workspace's records. */
export function update(scheme: SchemeKey, fn: (d: WorkspaceData) => WorkspaceData) {
  const cur = load();
  save({ ...cur, [scheme]: fn(structuredClone(cur[scheme])) });
}

export function resetSampleData() { if (!LIVE) save(seed()); }

const nextId = (prefix: string, ids: string[]) => {
  const n = ids.map((i) => Number(i.replace(/\D/g, ''))).filter(Number.isFinite);
  return `${prefix}${String(Math.max(0, ...n) + 1).padStart(4, '0')}`;
};

/* ---------- actions ---------- */

export interface NewApplication {
  vessel: Omit<Vessel, 'id' | 'status'> & { id?: string };
  files: string[]; contact: string; officeNeeded: boolean; form: FormSection[];
}

export function submitApplication(scheme: SchemeKey, input: NewApplication): string {
  let created = '';
  update(scheme, (d) => {
    const vesselId = input.vessel.id ?? `${scheme[0]}${Date.now().toString(36)}`;
    // The Ship Waste module leaves the ship's certification as it is, and its fee is not known here.
    const waste = isShipWaste(input.vessel.programme);
    const vessel: Vessel = waste
      ? d.vessels.find((v) => v.id === vesselId) ?? { ...input.vessel, id: vesselId, status: 'not-enrolled', programme: 'ship' }
      : { ...input.vessel, id: vesselId, status: 'applied' };
    const vessels = input.vessel.id ? d.vessels.map((v) => (v.id === vesselId ? vessel : v)) : [...d.vessels, vessel];
    created = nextId(scheme === 'sea' ? 'APP-S-' : 'APP-I-', d.applications.map((a) => a.id));
    const app: Application = {
      id: created, vesselId, programme: input.vessel.programme, submitted: day(0), status: 'in-progress', stage: 1,
      officeNeeded: input.officeNeeded, log: [{ step: 0, date: day(0) }], files: input.files, contact: input.contact, note: undefined, form: input.form,
    };
    const invoice: Invoice = {
      id: `inv-${created}`, number: nextId('GA-2026-', [...d.invoices.map((i) => i.number), 'GA-2026-0900']), date: day(0), due: day(30),
      text: scheme === 'sea' ? 'Application and initial review' : 'Application and first checks', vesselId, amount: scheme === 'sea' ? 1250 : 450, status: 'open',
    };
    return { ...d, vessels, applications: [app, ...d.applications], invoices: waste ? d.invoices : [invoice, ...d.invoices] };
  });
  return created;
}

/* The actions below answer true once the change is saved, so a page only says "sent" when it is. A refusal is shown at the top of the page. */

export async function addApplicationFiles(scheme: SchemeKey, id: string, files: string[]): Promise<boolean> {
  if (LIVE && cache) return sendWithFiles(scheme, `/portal/${scheme}/applications/${keyOf(cache[scheme].applications, id)}/files`, { files: files.map((name) => ({ name })) });
  update(scheme, (d) => ({
    ...d, applications: d.applications.map((a) => (a.id === id ? { ...a, files: [...a.files, ...files], status: a.status === 'action' ? 'in-progress' : a.status, note: undefined } : a)),
  }));
  return true;
}

export async function confirmAudit(scheme: SchemeKey, id: string): Promise<boolean> {
  if (LIVE && cache) return send(`/portal/${scheme}/audits/${keyOf(cache[scheme].audits, id)}/confirm`);
  update(scheme, (d) => ({ ...d, audits: d.audits.map((a) => (a.id === id ? { ...a, status: 'confirmed', request: undefined } : a)) }));
  return true;
}

export async function requestAuditChange(scheme: SchemeKey, id: string, date: string, note: string): Promise<boolean> {
  if (LIVE && cache) return send(`/portal/${scheme}/audits/${keyOf(cache[scheme].audits, id)}/request-change`, { date, note });
  update(scheme, (d) => ({ ...d, audits: d.audits.map((a) => (a.id === id ? { ...a, status: 'change-requested', request: { date, note } } : a)) }));
  return true;
}

export async function respondFinding(scheme: SchemeKey, id: string, text: string, files: string[]): Promise<boolean> {
  if (LIVE && cache) return sendWithFiles(scheme, `/portal/${scheme}/findings/${keyOf(cache[scheme].findings, id)}/respond`, { text, files: files.map((name) => ({ name })) });
  update(scheme, (d) => ({ ...d, findings: d.findings.map((f) => (f.id === id ? { ...f, status: 'submitted', response: { text, files, date: day(0) } } : f)) }));
  return true;
}

export function addCo2Report(scheme: SchemeKey, r: Omit<Co2Report, 'id' | 'status'>) {
  if (LIVE) { void send(`/portal/${scheme}/co2`, { vesselId: r.vesselId, period: periodToApi(r.period), fuel: r.fuel, fuelTonnes: r.tonnes, distance: r.distance, co2Tonnes: r.co2 }); return; }
  update(scheme, (d) => ({ ...d, co2: [{ ...r, id: `co2-${Date.now().toString(36)}`, status: 'submitted' }, ...d.co2] }));
}

/** Connected: sends the new application to the API and answers its reference. */
export async function sendApplication(scheme: SchemeKey, body: unknown): Promise<string> {
  const res = await api<{ ref: string; documents?: { id: string; name: string }[] }>(`/portal/${scheme}/applications`, { method: 'POST', body });
  const failed = await uploadDocuments(scheme, res.documents);
  await refresh();
  if (failed.length) showError(`Application ${res.ref} was sent, but these files could not be uploaded: ${failed.join(', ')}. Send them again from the application.`);
  return res.ref;
}

export function updateOrganisation(org: Organisation, scheme?: SchemeKey) {
  if (LIVE && cache && scheme) {
    const known = new Set(orgOf(cache, scheme).contacts.map((c) => c.email.toLowerCase()));
    for (const c of org.contacts.filter((x) => !known.has(x.email.toLowerCase()))) {
      void send(`/portal/${scheme}/contacts`, { name: c.name, role: c.role || undefined, email: c.email, phone: c.phone || undefined });
    }
    return;
  }
  save({ ...load(), organisation: org });
}

/* ---------- derived ---------- */

export const certState = (c: Certificate): 'valid' | 'expiring' | 'expired' => {
  const n = daysUntil(c.expires);
  return n < 0 ? 'expired' : n <= 90 ? 'expiring' : 'valid';
};
export const invoiceOverdue = (i: Invoice) => i.status === 'open' && daysUntil(i.due) < 0;
export const vesselName = (d: WorkspaceData, id: string | null, office = 'Company office') => (id ? d.vessels.find((v) => v.id === id)?.name ?? '—' : office);
