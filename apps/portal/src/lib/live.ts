/*
 * The portal's records from the Green Award API, for a signed-in client. Maps the API's answers onto the portal's
 * own record types (data.ts), so the pages work the same with sample data and with real data.
 * Shown ids are the references people know (APP-S-1044, AU-S-221); `key` keeps the API's id for changes.
 */
import { api } from '@gaf/auth';
import type {
  AppStatus, Application, Audit, AuditStatus, Certificate, Co2Report, Finding, FindingStatus, FormSection, Invoice, Organisation, PortalData, Vessel, VesselStatus, WorkspaceData,
} from './data';
import { isShipWaste } from './ship-waste';
import { programmeFor, SCHEME_KEYS, WORKSPACES, type SchemeKey } from './workspaces';

/* ---------- API answers (apps/api/src/modules/portal/portal.service.ts) ---------- */

interface ApiOrg {
  name: string; country: string | null; address: string | null; imoNumber: string | null; registration: string | null;
  contacts: { id: string; name: string; role: string | null; email: string; phone: string | null; main: boolean }[];
}
interface ApiWorkspace {
  organisation: ApiOrg;
  vessels: { id: string; name: string; ref: string; flag: string | null; built: number | null; type: string }[];
  applications: {
    id: string; ref: string; vesselId: string; programme: string; status: 'Submitted' | 'InProgress' | 'ActionNeeded' | 'Certified' | 'Withdrawn' | 'Declined';
    stage: number; officeNeeded: boolean; submitted: string; contactName: string | null; note: string | null; form: FormSection[] | null;
    steps: { step: number; date: string; note: string | null }[]; files: { name: string }[];
  }[];
  audits: {
    id: string; ref: string; vesselId: string; kind: string; date: string; days: number; place: string | null; status: 'Planned' | 'InProgress' | 'Submitted' | 'Approved';
    confirmation: 'Proposed' | 'Confirmed' | 'ChangeRequested'; request: { date: string; note: string | null } | null; person: string | null;
  }[];
  findings: {
    id: string; auditRef: string; vesselId: string; severity: 'Critical' | 'Major' | 'Minor' | 'Observation' | 'ImprovementNote'; text: string; due: string | null;
    status: 'Open' | 'Responded' | 'Closed'; closedNote: string | null; response: { text: string; date: string; files: string[] } | null;
  }[];
  certificates: { id: string; number: string; scope: 'office' | 'ship'; vesselId: string | null; issued: string; expires: string; nextSurvey: string | null; withdrawn: boolean }[];
  invoices: { id: string; number: string; vesselId: string | null; date: string; due: string; text: string; amount: number; status: 'Open' | 'Paid'; paid: string | null }[];
  co2: { id: string; vesselId: string; period: string; fuel: string; fuelTonnes: number; distance: number; co2Tonnes: number; status: 'Submitted' | 'Verified'; label: string | null }[];
}
interface ApiSignIn { workspaces: { scheme: SchemeKey }[]; problems: { scheme: SchemeKey; message: string }[] }

export interface LiveInfo {
  /** Workspaces where the person has a company. */
  workspaces: SchemeKey[];
  /** Why a workspace is not open to them yet, e.g. a company already registered that Green Award is checking. */
  problems: { scheme: SchemeKey; message: string }[];
  /** The last thing that went wrong talking to the API. */
  error?: string;
}

/* ---------- mapping ---------- */

const todayIso = () => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
const OPEN = ['Submitted', 'InProgress', 'ActionNeeded'];
const APP_STATUS: Record<ApiWorkspace['applications'][number]['status'], AppStatus> = {
  Submitted: 'in-progress', InProgress: 'in-progress', ActionNeeded: 'action', Certified: 'certified', Withdrawn: 'closed', Declined: 'closed',
};
const SEVERITY = { Critical: 'major', Major: 'major', Minor: 'minor', Observation: 'observation', ImprovementNote: 'improvement' } as const;
const FINDING: Record<ApiWorkspace['findings'][number]['status'], FindingStatus> = { Open: 'open', Responded: 'submitted', Closed: 'closed' };

/** 2026-Q3 → Q3 2026, 2026-H1 → H1 2026; a year stays a year. */
export const periodFromApi = (p: string) => { const m = /^(\d{4})-([HQ]\d)$/.exec(p); return m ? `${m[2]} ${m[1]}` : p; };
/** Q3 2026 → 2026-Q3, as the API stores it. */
export const periodToApi = (p: string) => { const m = /^([HQ]\d)\s+(\d{4})$/i.exec(p.trim()); return m ? `${m[2]}-${m[1].toUpperCase()}` : p.trim(); };

function auditStatus(a: ApiWorkspace['audits'][number]): AuditStatus {
  if (a.status === 'Submitted' || a.status === 'Approved') return 'completed';
  if (a.confirmation === 'ChangeRequested') return 'change-requested';
  return a.confirmation === 'Confirmed' || a.status === 'InProgress' ? 'confirmed' : 'proposed';
}

export function mapOrganisation(o: ApiOrg): Organisation {
  return {
    name: o.name, country: o.country ?? '', address: o.address?.replace(/\n/g, ', ') ?? '',
    doc: o.imoNumber ? `IMO company number ${o.imoNumber}` : o.registration ? `Registration ${o.registration}` : '',
    contacts: o.contacts.map((c) => ({ name: c.name, role: c.role ?? '', email: c.email, phone: c.phone ?? '', main: c.main })),
  };
}

export function mapWorkspace(scheme: SchemeKey, w: ApiWorkspace): WorkspaceData {
  const W = WORKSPACES[scheme];
  const today = todayIso();
  const vessels: Vessel[] = w.vessels.map((v) => {
    const certs = w.certificates.filter((c) => c.vesselId === v.id && !c.withdrawn).sort((a, b) => b.expires.localeCompare(a.expires));
    // A Ship Waste module application says nothing about certification.
    const apps = w.applications.filter((a) => a.vesselId === v.id && !isShipWaste(a.programme));
    const status: VesselStatus = certs[0] && certs[0].expires >= today ? 'certified'
      : apps.some((a) => OPEN.includes(a.status)) ? 'applied' : certs[0] ? 'expired' : 'not-enrolled';
    return { id: v.id, name: v.name, type: v.type, ref: v.ref, flag: v.flag ?? '', built: v.built ? String(v.built) : '', status, programme: apps[0]?.programme ?? programmeFor(W, v.type) };
  });
  const applications: Application[] = w.applications.map((a) => ({
    id: a.ref, key: a.id, vesselId: a.vesselId, programme: a.programme, submitted: a.submitted, status: APP_STATUS[a.status], stage: a.stage,
    officeNeeded: a.officeNeeded, log: a.steps.map((s) => ({ step: s.step, date: s.date, note: s.note ?? undefined })), files: a.files.map((f) => f.name),
    contact: a.contactName ?? '', note: a.note ?? undefined, form: a.form ?? undefined,
  }));
  const audits: Audit[] = w.audits.map((a) => ({
    id: a.ref, key: a.id, kind: a.kind, vesselId: a.vesselId, date: a.date, days: a.days, status: auditStatus(a), person: a.person ?? 'Green Award',
    place: a.place ?? 'To be confirmed', request: a.request ? { date: a.request.date, note: a.request.note ?? '' } : undefined,
  }));
  const findings: Finding[] = w.findings.map((f) => ({
    id: `F-${f.id.slice(0, 8).toUpperCase()}`, key: f.id, auditId: f.auditRef, vesselId: f.vesselId, part: '', severity: SEVERITY[f.severity], text: f.text,
    due: f.due ?? '', status: FINDING[f.status], response: f.response ? { text: f.response.text, files: f.response.files, date: f.response.date } : undefined, closedNote: f.closedNote ?? undefined,
  }));
  const certificates: Certificate[] = w.certificates.filter((c) => !c.withdrawn).map((c) => ({
    id: c.id, number: c.number, vesselId: c.vesselId, kind: c.scope === 'office' ? 'Office certificate' : scheme === 'sea' ? 'Ship certificate' : 'Green Award certificate',
    issued: c.issued, expires: c.expires, nextSurvey: c.nextSurvey ?? undefined,
  }));
  const invoices: Invoice[] = w.invoices.map((i) => ({
    id: i.id, number: i.number, date: i.date, due: i.due, text: i.text, vesselId: i.vesselId, amount: i.amount, status: i.status === 'Paid' ? 'paid' : 'open', paid: i.paid ?? undefined,
  }));
  const co2: Co2Report[] = w.co2.map((r) => ({
    id: r.id, vesselId: r.vesselId, period: periodFromApi(r.period), fuel: r.fuel, tonnes: r.fuelTonnes, distance: r.distance, co2: r.co2Tonnes,
    status: r.status === 'Verified' ? 'verified' : 'submitted', label: r.label ?? undefined,
  }));
  return { vessels, applications, audits, findings, certificates, invoices, co2 };
}

const empty = (): WorkspaceData => ({ vessels: [], applications: [], audits: [], findings: [], certificates: [], invoices: [], co2: [] });

/**
 * Everything for the signed-in client. The sign-in step runs first: it links an invitation and registers the
 * company from the account's details where needed, so it is safe to repeat.
 */
export async function fetchPortal(version: number): Promise<PortalData> {
  const me = await api<ApiSignIn>('/portal/sign-in', { method: 'POST' });
  const schemes = SCHEME_KEYS.filter((s) => me.workspaces.some((w) => w.scheme === s));
  const answers = await Promise.all(schemes.map((s) => api<ApiWorkspace>(`/portal/${s}`)));
  const data: PortalData = {
    version, organisation: { name: '', country: '', address: '', doc: '', contacts: [] }, orgs: {}, sea: empty(), inland: empty(),
    live: { workspaces: schemes, problems: me.problems },
  };
  schemes.forEach((s, i) => {
    data[s] = mapWorkspace(s, answers[i]);
    data.orgs![s] = mapOrganisation(answers[i].organisation);
  });
  data.organisation = data.orgs![schemes[0]] ?? data.organisation;
  return data;
}

export const emptyPortal = (version: number, error?: string): PortalData => ({
  version, organisation: { name: '', country: '', address: '', doc: '', contacts: [] }, orgs: {}, sea: empty(), inland: empty(),
  live: { workspaces: [], problems: [], error },
});
