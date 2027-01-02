/**
 * Audits, checklists and the register from the Green Award API (apps/api), in the shapes the console already uses
 * (@gaf/checklist-schema). Used when Supabase sign-in is on; otherwise the console keeps its browser sample data.
 */
import { api, ApiError } from '@gaf/auth';
import { createOutbox, localStorageStore, type Outbox, type OutboxOp, type SendResult } from '@gaf/offline-sync';
import { splitLevel, type Answer, type Audit, type Checklist, type Element, type Engine, type GhgAction, type GhgRecord, type IncentiveProvider, type PlatinumLabel, type Question, type SchemeKey, type Section, type Severity, type Vessel, type WasteCriterion, type WasteRecord } from '@gaf/checklist-schema';
import type { Application, ApplicationStatus, FormSection } from './applications';
import type { Certificate, Invoice, Tariff } from './operations';
import type { ShipType } from './schemes';
import type { SchemeData } from './seed';
import type { WasteAction } from './ship-waste';

export interface Auditor { userId: string; name: string }
/** A ship in the register, with what the audit screens do not need. */
export type RegisterVessel = Vessel & { companyId?: string; built?: number | null; homePort?: string | null; contacts?: ContactInfo[]; /** False once the ship has left the programme. */ active?: boolean;
  /** Where this ship's invoices go instead of the company's invoice address. Missing in an API from before it. */ invoiceEmails?: string[] };
/** Still in the programme. Planning, searches and counts leave the others out. */
export const isActive = (v: Vessel) => (v as RegisterVessel).active !== false;
export type CompanyState = 'active' | 'inactive' | 'withdrawn';
/** A person to reach about a company or a ship. */
export interface ContactInfo {
  id: string; name: string; role: string | null; email: string; phone: string | null; main: boolean;
  /** Company contacts: covers every vessel of the company, or only vesselIds (company-to-vessel access). */
  allVessels?: boolean; vesselIds?: string[]; access?: 'None' | 'Invited' | 'Active' | 'Suspended';
}
export type ContactInput = { name: string; role?: string; email?: string; phone?: string; main?: boolean };
export interface Company {
  /** Its standing in the register. Not set on the sample companies of the preview. */
  state?: CompanyState;
  id: string; name: string; country: string | null; address: string | null; postalAddress: string | null; invoiceAddress: string | null;
  invoiceEmail: string | null; vat: string | null; registration: string | null; imoNumber: string | null; website: string | null;
  phone: string | null; email: string | null; vessels: number;
  /** More general and invoice addresses, and the ship types the company is registered for. Missing in an API from before them. */
  moreEmails?: string[]; moreInvoiceEmails?: string[]; shipTypes?: string[];
  /** The company's own contacts. */
  contacts?: ContactInfo[];
  /** Role preview: the name on the sample certificates, when the company was renamed here. */
  aka?: string;
}
export type CompanyInput = Partial<Omit<Company, 'id' | 'vessels' | 'contacts' | 'state' | 'aka'>> & { state?: 'active' | 'inactive' };
/** Inactive and withdrawn mean the same here: not taking part any more. */
export const companyState = (c: Pick<Company, 'state'>): 'active' | 'inactive' => ((c.state ?? 'active') === 'active' ? 'active' : 'inactive');
/** An API from before the company details came sends no `moreEmails`; the fields that came with them are then left out. */
export const registerTools = (companies: Company[]) => !companies.length || companies.some((c) => Array.isArray(c.moreEmails));
export interface ApiScheme { patch: Partial<SchemeData>; vessels: RegisterVessel[]; auditors: Auditor[]; companies: Company[]; shipTypes?: ShipType[]; certs: Certificate[]; amendmentsSent: Record<string, string>; invs: Invoice[]; /** Only for the staff who follow up the GHG label. */ ghg?: GhgList; /** Undefined when the person may not see them, or the API cannot send them yet. */ incentives?: IncentiveProvider[]; /** The parts this API does not have yet. */ missing: { ghg: boolean; incentives: boolean } }
export interface GhgList { level2From: number; records: GhgRecord[] }

/** An audit as the API sends it: the console's shape plus the sign-in user id and answer versions. */
/** A finding as the API keeps it: its status, the client's response and why staff closed it. */
export interface StoredFinding {
  id: string;
  question: string | null;
  severity: Severity;
  text: string;
  status: 'Open' | 'Responded' | 'Closed';
  response: string | null;
  respondedAt: string | null;
  closedNote: string | null;
  closedAt: string | null;
}
export type ApiAudit = Audit & {
  auditorUserId: string | null;
  answers: Record<string, Answer & { version?: number }>;
  findings?: StoredFinding[];
  /** When each document was done, and the staff notes. */
  documents?: { agenda: string | null; note: string | null; report: string | null; letter: string | null; notes: string | null };
};

interface ApiVessel { id: string; name: string; ref: string; flag: string | null; built?: number | null; homePort?: string | null; owner?: string | null; active?: boolean; companyId?: string; contacts?: ContactInfo[]; invoiceEmails?: string[]; shipType: { code: string }; company: { name: string } }
interface ApiApplication {
  id: string; ref: string; programme: string; status: string; stage: number; received: string; contact: string | null; note: string | null;
  company: { name: string; email: string | null };
  vessel: { name: string; ref: string; flag: string | null; type: string };
  history: { date: string; by: string; status: string; note?: string }[];
  form?: FormSection[];
  files?: { id: string; name: string; size: number | null; uploaded?: boolean }[];
  /** Only in the answer to accepting a Seagoing certification application. */
  feeInvoice?: { number: string; financeNotified: boolean } | null;
}
export interface ApiCertificate {
  id: string; number: string; scope: 'ship' | 'office'; company: { id: string; name: string }; vessel: { id: string; name: string; ref: string } | null;
  level: string | null; /** Missing in an API from before the Platinum label had its own field. */ platinum?: PlatinumLabel[]; ghgLabel: string | null; intermediate: boolean; version: number; issued: string; expires: string; extendedTo: string | null;
  revoked: string | null; revokedNote: string | null; reviewedOn: string | null; sentOn: string | null; auditId: string | null;
  events: { kind: string; date: string; from: string | null; to: string | null; note: string | null; id: string; decidedOn: string | null;
    billing?: { status: 'To check' | 'Invoiced' | 'No charge'; on: string | null; note: string | null; invoice: string | null } }[];
}
interface ApiMatrix {
  cells: { shipType: string; auditType: string; checklistId: string | null }[];
  /** Versions that start later. Missing in an API from before the start dates. */
  scheduled?: { shipType: string; auditType: string; checklistId: string; from: string }[];
}

export const toVessel = (v: ApiVessel): RegisterVessel => ({ id: v.id, name: v.name, type: v.shipType.code, ref: v.ref, company: v.company.name, flag: v.flag ?? '', companyId: v.companyId, built: v.built, homePort: v.homePort, owner: v.owner ?? undefined, active: v.active, contacts: v.contacts, invoiceEmails: v.invoiceEmails });

/**
 * The API's application as the console's inbox shows it. Green Award's first review is "Under review"; once it has been
 * passed (the application moved on to its audits) it reads "Accepted". Only ship applications exist in the API: the
 * company is registered together with the ship.
 */
const HISTORY_STATUS: Record<string, ApplicationStatus> = {
  Submitted: 'New', 'Under review': 'Under review', 'Information received': 'Under review',
  'More information needed': 'More information needed', Accepted: 'Accepted', Rejected: 'Rejected',
};
export function toApplication(a: ApiApplication): Application {
  const status: ApplicationStatus = a.status === 'Submitted' ? 'New'
    : a.status === 'InProgress' ? (a.stage > 1 ? 'Accepted' : 'Under review')
      : a.status === 'ActionNeeded' ? 'More information needed' : a.status === 'Certified' ? 'Accepted' : 'Rejected';
  return {
    id: a.id, kind: 'ship', ref: a.ref, company: a.company.name, contact: a.contact ?? '', email: a.company.email ?? '',
    received: a.received, source: 'Client Portal', status, shipWaste: a.programme === 'ship-waste',
    ship: { name: a.vessel.name, type: a.vessel.type, number: a.vessel.ref, flag: a.vessel.flag ?? '' },
    history: a.history.map((h) => ({ date: h.date, by: h.by, status: HISTORY_STATUS[h.status] ?? status, ...(h.note ? { note: h.note } : {}) })),
    form: Array.isArray(a.form) ? a.form : [],
    files: (a.files ?? []).map((f) => ({ id: f.id, name: f.name, size: f.size, uploaded: !!f.uploaded })),
  };
}

/** A certificate as the console's certificate screens use it. */
export function toCertificate(c: ApiCertificate): Certificate {
  const change = [...c.events].reverse().find((e) => e.kind === 'Date change');
  const old = splitLevel(c.level);
  return {
    id: c.id, no: c.number, vesselId: c.vessel?.id, company: c.company.name, companyId: c.company.id, kind: c.scope === 'office' ? 'Office' : 'Ship', level: old.level, platinum: c.platinum ?? old.platinum,
    issued: c.issued, expires: c.expires, version: c.version, intermediate: c.intermediate, ghg: c.ghgLabel ?? undefined,
    // An end date set later by a date change wins over an older extension.
    extendedTo: c.extendedTo && c.extendedTo > c.expires ? c.extendedTo : undefined,
    dateChange: change?.from && change.to ? { from: change.from, to: change.to, reason: change.note ?? '' } : undefined,
    revoked: c.revoked ?? undefined, revokedNote: c.revokedNote ?? undefined, reviewedOn: c.reviewedOn ?? undefined, sentOn: c.sentOn ?? undefined,
    events: c.events.map((e) => ({
      id: e.id, kind: e.kind, date: e.date, from: e.from ?? undefined, to: e.to ?? undefined, note: e.note ?? undefined, decidedOn: e.decidedOn ?? undefined,
      billing: e.billing ? { status: e.billing.status, on: e.billing.on ?? undefined, note: e.billing.note ?? undefined, invoice: e.billing.invoice ?? undefined } : undefined,
    })),
  };
}

const DECISIONS = { 'Under review': 'review', Accepted: 'accept', 'More information needed': 'ask', Rejected: 'decline' } as const;
/** Takes a decision on an application and returns it as the API now has it. */
export const decideApplication = (id: string, status: keyof typeof DECISIONS, note?: string) =>
  api<ApiApplication>(`/applications/${id}/decision`, { method: 'POST', body: { decision: DECISIONS[status], ...(note ? { note } : {}) } }).then(noteEmailed)
    .then((a) => ({ ...toApplication(a), ...(a.feeInvoice ? { feeInvoice: a.feeInvoice } : {}) }));

/* Last answer version the server confirmed, per audit and question, so a save can say what it last saw. */
const versions = new Map<string, Record<string, number>>();
/**
 * The sheet flags a question with `answer.finding`; the API keeps findings as their own records. Fold the open
 * findings back into the answers so the sheet, the findings page and the scoring see them as before.
 */
function withFindings(a: ApiAudit): ApiAudit {
  const answers = { ...a.answers };
  for (const f of a.findings ?? []) if (f.question && f.status !== 'Closed') answers[f.question] = { ...(answers[f.question] ?? {}), finding: f.severity };
  return { ...a, answers };
}
const remember = (a: ApiAudit) => { versions.set(a.id, Object.fromEntries(Object.entries(a.answers).map(([q, x]) => [q, x.version ?? 1]))); };

/** Loads one workspace. A part the person has no permission for (for example the matrix, for a surveyor) is left empty. */
export async function loadApiScheme(scheme: SchemeKey): Promise<ApiScheme> {
  const [bank, checklists, matrix, audits, vessels, auditors, companies, applications, certificates, invoices, shipTypes, ghg, incentives] = await Promise.allSettled([
    api<{ questions: Question[]; elements: Element[]; sections: Section[] }>(`/${scheme}/bank`),
    api<Checklist[]>(`/${scheme}/checklists`),
    api<ApiMatrix>(`/${scheme}/matrix`),
    api<ApiAudit[]>(`/${scheme}/audits`),
    api<ApiVessel[]>(`/${scheme}/vessels`),
    api<Auditor[]>(`/${scheme}/auditors`),
    api<Company[]>(`/${scheme}/companies`),
    api<ApiApplication[]>(`/${scheme}/applications`),
    api<{ certificates: ApiCertificate[]; amendmentsSent: Record<string, string> }>(`/${scheme}/certificates`),
    api<ApiInvoices>(`/${scheme}/invoices`),
    api<{ code: string; name: string; note: string | null }[]>(`/${scheme}/ship-types`),
    scheme === 'sea' ? loadGhg() : Promise.resolve(undefined),
    api<IncentiveProvider[]>(`/${scheme}/incentive-providers`),
  ]);
  // The API itself is down: say so, rather than showing an empty console.
  for (const r of [bank, checklists, audits, vessels]) if (r.status === 'rejected' && r.reason instanceof ApiError && r.reason.status === 0) throw r.reason;
  const ok = <T,>(r: PromiseSettledResult<T>): T | undefined => (r.status === 'fulfilled' ? r.value : undefined);
  // An older API does not know the address. Any other error (no permission, no connection) is not the same as "not there yet".
  const missing = (r: PromiseSettledResult<unknown>) => r.status === 'rejected' && r.reason instanceof ApiError && r.reason.status === 404;

  const auditList = withPending(ok(audits)?.map(withFindings) ?? []);
  auditList?.forEach(remember);
  // Applications are real too: a role that may not see them (a surveyor) gets an empty inbox, never the sample ones.
  const patch: Partial<SchemeData> = { audits: auditList ?? [], applications: (ok(applications) ?? []).map(toApplication) };
  const b = ok(bank);
  if (b) Object.assign(patch, { questions: b.questions, elements: b.elements, sections: b.sections });
  const c = ok(checklists);
  if (c) patch.checklists = c;
  // An API from before these came sends no `by`.
  patch.checklistTools = !!c?.some((x) => 'by' in x);
  const m = ok(matrix);
  if (m) patch.assignments = Object.fromEntries(m.cells.map((x) => [`${x.shipType}|${x.auditType}`, x.checklistId]));
  // Never the sample ones. An API from before the start dates sends no list: then a version can only start today.
  patch.scheduled = m ? m.scheduled?.map((x) => ({ key: `${x.shipType}|${x.auditType}`, checklistId: x.checklistId, from: x.from })) : [];
  // Every audit's ship must be in the register list, even for a role that may not read the register, so no screen
  // meets an audit whose ship it cannot find.
  const register = (ok(vessels) ?? []).map(toVessel);
  for (const a of (auditList ?? []) as (ApiAudit & { vessel?: Vessel })[]) if (a.vessel && !register.some((v) => v.id === a.vessel!.id)) register.push({ ...a.vessel, flag: a.vessel.flag ?? '' });
  return { patch, vessels: register, auditors: ok(auditors) ?? [], companies: ok(companies) ?? [], shipTypes: ok(shipTypes)?.map((t) => ({ id: t.code, name: t.name, note: t.note ?? undefined })), certs: (ok(certificates)?.certificates ?? []).map(toCertificate), amendmentsSent: ok(certificates)?.amendmentsSent ?? {}, ghg: ok(ghg), incentives: ok(incentives), missing: { ghg: missing(ghg), incentives: missing(incentives) }, invs: toInvoices(ok(invoices)) };
}

/*
 * Who the API emailed about a change (planning, approval, a certificate, a payment reminder). The next confirmation
 * message the console shows says so (platform.tsx adds it to the toast).
 */
let emailed: string[] = [];
const noteEmailed = <T,>(r: T): T => { emailed = (r as { emailedTo?: string[] }).emailedTo ?? []; return r; };
export function takeEmailedNote(): string {
  const to = emailed;
  emailed = [];
  return to.length ? ` Emailed to ${to.join(', ')}.` : '';
}

/** Publishes a builder checklist in the API (which also fills the matrix cells it covers); returns it as the API keeps it. */
export const publishChecklist = (scheme: SchemeKey, body: { name: string; from?: string; items: string[]; auditTypes: string[]; shipTypes: string[]; startsOn?: string }) =>
  api<Checklist>(`/${scheme}/checklists`, { method: 'POST', body });

/** Moves the date a published version starts, or calls it off (null). */
export const moveChecklistStart = (scheme: SchemeKey, id: string, startsOn: string | null) =>
  api<{ checklistId: string; startsOn: string | null }>(`/${scheme}/checklists/${id}/start`, { method: 'PUT', body: { startsOn } });

/** Deletes a checklist (all its versions): no longer used or chosen; audits that use it keep it. */
export const deleteChecklist = (scheme: SchemeKey, id: string) => api<{ removed: string[] }>(`/${scheme}/checklists/${id}`, { method: 'DELETE' });

/** Sets or empties one assignment-matrix cell in the API. */
export const assignChecklist = (scheme: SchemeKey, body: { shipType: string; auditType: string; checklistId: string | null }) =>
  api<{ shipType: string; auditType: string; checklistId: string | null }>(`/${scheme}/matrix`, { method: 'PUT', body });

/** One visit in the shared calendar: who goes to which ship, and when. No answers or scores. */
export interface CalendarVisit {
  id: string; kind: 'audit' | 'ship-waste'; ref: string | null; vessel: string; vesselRef: string;
  /** Null for a ship waste verification. */
  auditType: string | null; person: string; date: string; days: number; place: string | null; status: string;
  /** Others who also attend (kept in the console until the API returns them). */
  team?: string[];
}
export const loadCalendar = (scheme: SchemeKey, from: string, to: string) => api<CalendarVisit[]>(`/${scheme}/calendar?from=${from}&to=${to}`);

export const planAudit =(scheme: SchemeKey, body: { vesselId: string; auditType: string; plannedDate: string; place?: string; auditorUserId?: string; notifyClient?: boolean }) =>
  api<ApiAudit>(`/${scheme}/audits`, { method: 'POST', body }).then(noteEmailed).then((a) => { const x = withFindings(a); remember(x); return x; });

/** Moves a planned audit (date, place, days). The client and the auditor are emailed unless notifyClient is false. */
export const rescheduleAudit = (id: string, body: { plannedDate?: string; place?: string; days?: number; notifyClient?: boolean }) =>
  api<ApiAudit>(`/audits/${id}`, { method: 'PATCH', body }).then(noteEmailed).then((a) => { const x = withFindings(a); remember(x); return x; });

/* Saves go one after another per audit, so each carries the version the one before it returned. */
const queues = new Map<string, Promise<unknown>>();
function enqueue<T>(auditId: string, job: () => Promise<T>): Promise<T> {
  const next = (queues.get(auditId) ?? Promise.resolve()).catch(() => undefined).then(job);
  queues.set(auditId, next);
  return next;
}

/*
 * Offline outbox. Answers and engine tables are written to this device first and sent from there, so a lost
 * connection never loses work: they wait (and survive a reload) until the connection is back. A change the server
 * refuses because the answer was changed elsewhere is shown to the person, never forced through.
 */
interface AnswerPayload { question: string; value: Answer['v'] | null; pts?: number | null; remark: string; photos: number; asked?: string[] }
function outcome(e: unknown): SendResult {
  if (e instanceof ApiError) {
    if (e.status === 409) return { outcome: 'conflict', message: e.message };
    // No connection, an expired sign-in or a server hiccup: keep the change and try again later.
    if (e.status === 0 || e.status === 401 || e.status >= 500) return { outcome: 'offline', message: e.message };
    return { outcome: 'rejected', message: e.message };
  }
  return { outcome: 'offline' };
}
/** Demo and testing: act as if the connection were down, without turning off the network. */
let simulatedOffline = false;
export const setSimulatedOffline = (v: boolean) => { simulatedOffline = v; };
async function sendOp(op: OutboxOp): Promise<SendResult> {
  if (simulatedOffline) return { outcome: 'offline', message: 'Offline (simulated).' };
  try {
    if (op.kind === 'answer') {
      const p = op.payload as AnswerPayload;
      const known = versions.get(op.group)?.[p.question];
      remember(await api<ApiAudit>(`/audits/${op.group}/answers`, { method: 'PUT', body: { answers: [{ ...p, ...(known ? { version: known } : {}) }] } }));
    } else {
      await api<ApiAudit>(`/audits/${op.group}/engines`, { method: 'PUT', body: op.payload });
    }
    return { outcome: 'sent' };
  } catch (e) { return outcome(e); }
}
let box: Outbox | null = null;
/** The device's outbox of unsent changes. Browser only. */
export const outbox = (): Outbox => (box ??= createOutbox(localStorageStore(), sendOp));

/** Saves one answer: to the device first, then to the server. Resolves with the audit's status once the server has it, or null while it waits for a connection. */
export async function saveAnswer(auditId: string, question: string, a: Answer): Promise<Pick<ApiAudit, 'status'> | null> {
  const o = outbox();
  o.add({ key: `answer:${auditId}:${question}`, group: auditId, kind: 'answer', payload: { question, value: a.v ?? null, pts: a.v === 'pts' ? a.pts ?? 0 : null, remark: a.remark ?? '', photos: a.photos ?? 0, ...(a.asked ? { asked: a.asked } : {}) } satisfies AnswerPayload });
  const s = await o.flush();
  return s.pending === 0 ? { status: 'In progress' } : null;
}

export async function saveEngines(auditId: string, engines: Engine[]): Promise<null> {
  const o = outbox();
  o.add({ key: `engines:${auditId}`, group: auditId, kind: 'engines', payload: { engines } });
  await o.flush();
  return null;
}

/** Puts changes still waiting on this device back on top of the audits just loaded, so a reload does not hide them. */
function withPending(audits: ApiAudit[]): ApiAudit[] {
  if (typeof window === 'undefined') return audits;
  const ops = outbox().pendingOps();
  if (!ops.length) return audits;
  return audits.map((a) => {
    if (a.status === 'Submitted' || a.status === 'Approved') return a;
    const mine = ops.filter((o) => o.group === a.id);
    if (!mine.length) return a;
    const next = { ...a, answers: { ...a.answers } } as ApiAudit;
    for (const o of mine) {
      if (o.kind === 'answer') { const p = o.payload as AnswerPayload; next.answers[p.question] = { ...(next.answers[p.question] ?? {}), v: p.value ?? undefined, pts: p.pts ?? undefined, remark: p.remark, photos: p.photos, ...(p.asked ? { asked: p.asked } : {}) }; }
      else next.engines = (o.payload as { engines: Engine[] }).engines;
    }
    return next;
  });
}

const act = (auditId: string, action: 'start' | 'submit' | 'approve' | 'return', body?: object) =>
  enqueue(auditId, async () => {
    // Changes made offline go first, so the server scores what the person actually filled in.
    if (action === 'submit' && typeof window !== 'undefined') {
      const s = await outbox().flush();
      if (outbox().pendingOps(auditId).length) throw new Error(`${s.pending} change${s.pending === 1 ? ' is' : 's are'} still waiting to be sent. Connect to the internet, wait for them to be sent, then submit.`);
    }
    const a = withFindings(noteEmailed(await api<ApiAudit>(`/audits/${auditId}/${action}`, { method: 'POST', body }))); remember(a); return a; });
/** Marks a document of the audit as done today, or saves the notes. */
export const saveDocuments = (id: string, body: { done?: 'agenda' | 'note' | 'report' | 'letter'; notes?: string }) =>
  enqueue(id, () => api<ApiAudit>(`/audits/${id}/documents`, { method: 'PUT', body }).then((a) => a.documents));
export const startAudit = (id: string) => act(id, 'start');
export const submitAudit = (id: string) => act(id, 'submit');
export const approveAudit = (id: string) => act(id, 'approve');
/** `note`: what has to be corrected. The auditor sees it on the sheet. */
export const returnAudit = (id: string, note: string) => act(id, 'return', { note });

/** Raises, re-rates or withdraws the finding on one question (the sheet's "Raise finding" button). */
export const setFinding = (auditId: string, question: string, severity: Severity | null) =>
  enqueue(auditId, () => api<{ finding: unknown }>(`/audits/${auditId}/findings/${encodeURIComponent(question)}`, { method: 'PUT', body: { severity } }));

/** The audit's findings as the server has them now (after one was raised, withdrawn or closed). */
export const loadFindings = (auditId: string) => api<ApiAudit>(`/audits/${auditId}`).then((a) => a.findings ?? []);

/** Closes a finding with a note that the client sees. Needs the audits.review permission. */
export const closeFinding = (findingId: string, note: string) =>
  api<StoredFinding>(`/findings/${findingId}/close`, { method: 'POST', body: { note } }).then(noteEmailed);

/* ---------- register ---------- */
export const createCompany = (scheme: SchemeKey, body: CompanyInput & { name: string }) => api<Company>(`/${scheme}/companies`, { method: 'POST', body });
/** Company-to-vessel access: which of the company's vessels a company contact sees in the portal and hears about by email. */
export const setContactVessels = (contactId: string, allVessels: boolean, vesselIds: string[] = []) =>
  api<ContactInfo>(`/company-contacts/${contactId}/vessels`, { method: 'PUT', body: allVessels ? { allVessels } : { allVessels, vesselIds } });
export const updateCompany = (id: string, body: CompanyInput) => api<Company>(`/companies/${id}`, { method: 'PATCH', body });
export const addCompanyContact = (companyId: string, body: ContactInput) => api<ContactInfo>(`/companies/${companyId}/contacts`, { method: 'POST', body });
export const updateCompanyContact = (id: string, body: Partial<ContactInput>) => api<ContactInfo>(`/company-contacts/${id}`, { method: 'PATCH', body });
export const removeCompanyContact = (id: string) => api<{ ok: true }>(`/company-contacts/${id}`, { method: 'DELETE' });
export interface VesselInput {
  name: string; ref: string; type: string; companyId: string; flag?: string | null; built?: number | null; homePort?: string | null;
  owner?: string | null; active?: boolean; invoiceEmails?: string[];
}
export const createVessel = (scheme: SchemeKey, body: VesselInput) => api<ApiVessel>(`/${scheme}/vessels`, { method: 'POST', body }).then(toVessel);
export const addVesselContact = (vesselId: string, body: ContactInput) => api<ContactInfo>(`/vessels/${vesselId}/contacts`, { method: 'POST', body });
export const updateVesselContact = (id: string, body: Partial<ContactInput>) => api<ContactInfo>(`/vessel-contacts/${id}`, { method: 'PATCH', body });
export const removeVesselContact = (id: string) => api<{ ok: true }>(`/vessel-contacts/${id}`, { method: 'DELETE' });
export const getVessel = (id: string) => api<ApiVessel>(`/vessels/${id}`).then(toVessel);
export const updateVessel = (id: string, body: Partial<VesselInput>) => api<ApiVessel>(`/vessels/${id}`, { method: 'PATCH', body }).then(toVessel);

/* ---------- incentive providers ---------- */

export type IncentiveInput = Omit<IncentiveProvider, 'id' | 'scheme' | 'updatedOn' | 'updatedBy' | 'version'>;
export const addIncentive = (scheme: SchemeKey, body: IncentiveInput) => api<IncentiveProvider>(`/${scheme}/incentive-providers`, { method: 'POST', body });
export const saveIncentive = (id: string, version: number, body: IncentiveInput) => api<IncentiveProvider>(`/incentive-providers/${id}`, { method: 'PUT', body: { ...body, version } });

/* ---------- ship waste (sea) ---------- */
/** An API from before the verification steps leaves `na` out. */
export const loadShipWaste = () => api<{ criteria: WasteCriterion[]; ships: (Omit<WasteRecord, 'na'> & { na?: number[] })[] }>('/sea/ship-waste')
  .then((j) => ({ ...j, ships: j.ships.map((s): WasteRecord => ({ ...s, na: s.na ?? [] })) }));
/** Starts a verification for a ship: the surveyor does this from the survey. Other ships come in through their application. */
export const startShipWaste = (vesselId: string) => api<WasteRecord>('/sea/ship-waste', { method: 'POST', body: { vesselId } });
/** Saves one step of a verification. The API sends the emails that belong to it. */
export const sendWaste = (id: string, { kind, ...rest }: WasteAction) => {
  // The surveyor goes by id; an empty field is left out.
  const body = Object.fromEntries(Object.entries(rest).filter(([k, v]) => k !== 'verifier' && v !== ''));
  return api<WasteRecord>(`/ship-waste/${id}/${kind}`, { method: 'POST', body }).then(noteEmailed);
};

/* ---------- certificates ---------- */

const cert = (id: string, action: string, body?: object) =>
  api<ApiCertificate>(`/certificates/${id}/${action}`, { method: 'POST', body: body ?? {} }).then(toCertificate);
export const revokeCertificate = (id: string, date: string, note: string) =>
  api<ApiCertificate>(`/certificates/${id}/revoke`, { method: 'POST', body: { date, note } }).then(noteEmailed).then(toCertificate);
/** A later expiry date. Finance is emailed so the extension can be invoiced. */
export const extendCertificate = (id: string, body: { until: string; decidedOn: string; note: string }) =>
  api<ApiCertificate>(`/certificates/${id}/extend`, { method: 'POST', body }).then(noteEmailed).then(toCertificate);
export const reviewCertificate = (id: string) => cert(id, 'review');
export const sendCertificate = (id: string) => api<ApiCertificate>(`/certificates/${id}/send`, { method: 'POST', body: {} }).then(noteEmailed).then(toCertificate);
/** The yearly GHG labels (Seagoing). `version` is the one the change was made on, so nobody overwrites a colleague. */
export const loadGhg = () => api<GhgList>('/sea/ghg');
export const ghgAct = (vesselId: string, year: number, version: number, action: GhgAction) =>
  api<{ record: GhgRecord; certificate: { id: string; ghgLabel: string | null } | null }>(`/vessels/${vesselId}/ghg/${year}`, { method: 'POST', body: { ...action, version } });
export const ghgLevel2 = (level2From: number) => api<{ level2From: number }>('/sea/ghg/settings', { method: 'PUT', body: { level2From } });
/** Inland: another level or Platinum label (a new version). Seagoing: the GHG label, null for none. */
export const labelCertificate = (id: string, body: { level?: string; platinum?: PlatinumLabel[]; ghgLabel?: string | null }) => cert(id, 'labels', body);
export interface IssueInput { scope: 'ship' | 'office'; vesselId?: string; auditId?: string; companyId?: string; level?: string; platinum?: PlatinumLabel[]; ghgLabel?: string; intermediate?: boolean; issuedOn?: string }
export const issueCertificate = (scheme: SchemeKey, body: IssueInput) =>
  api<ApiCertificate>(`/${scheme}/certificates`, { method: 'POST', body }).then(toCertificate);
export const markAmendmentsSent = (scheme: SchemeKey, month: string) =>
  api<{ month: string; sentOn: string }>(`/${scheme}/amendments/${month}/sent`, { method: 'POST', body: {} });

/* ---------- invoices ---------- */

interface ApiInvoice {
  id: string; number: string; company: { id: string; name: string }; vessel: { id: string; name: string } | null; description: string; date: string;
  net: number; vat: number; status: 'Raised' | 'Exported to finance' | 'Paid'; remindedOn: string | null;
}
interface ApiInvoices {
  invoices: ApiInvoice[];
  toRaise: { key: string; auditId: string | null; applicationId: string | null; company: { id?: string; name: string }; vessel: { id: string; name: string } | null; what: string; date: string; net: number; vat: number }[];
}
const toInvoice = (i: ApiInvoice): Invoice => ({
  id: i.id, no: i.number, company: i.company.name, companyId: i.company.id, vesselId: i.vessel?.id, what: i.description, date: i.date, net: i.net, vat: i.vat, status: i.status === 'Paid' ? 'Paid' : 'Raised', remindedOn: i.remindedOn ?? undefined,
});
/** Invoices waiting to be raised come first as "To raise"; the raised and paid ones follow. */
function toInvoices(r: ApiInvoices | undefined): Invoice[] {
  if (!r) return [];
  const waiting: Invoice[] = r.toRaise.map((w) => ({
    id: `raise-${w.key}`, no: '–', company: w.company.name, companyId: w.company.id, vesselId: w.vessel?.id, what: w.what, date: w.date, net: w.net, vat: w.vat, status: 'To raise',
    raise: w.auditId ? { auditId: w.auditId } : { applicationId: w.applicationId ?? undefined },
  }));
  return [...waiting, ...r.invoices.map(toInvoice)];
}
export const loadInvoices = (scheme: SchemeKey) => api<ApiInvoices>(`/${scheme}/invoices`).then(toInvoices);
export const raiseInvoice = (scheme: SchemeKey, raise: NonNullable<Invoice['raise']>) => api<ApiInvoice>(`/${scheme}/invoices`, { method: 'POST', body: raise });
/** Finance deals with a certificate extension: raises its invoice (net, in euros), or records why there is none. */
export const invoiceExtension = (id: string, net: number) => api<ApiInvoice>(`/certificate-extensions/${id}/invoice`, { method: 'POST', body: { net } });
export const noChargeExtension = (id: string, note: string) => api<{ ok: true }>(`/certificate-extensions/${id}/no-charge`, { method: 'POST', body: { note } });
export const loadTariffs = (scheme: SchemeKey) => api<Tariff[]>(`/${scheme}/tariffs`);
/** Saves the changed tariff lines; resolves with the whole schedule. */
export const saveTariffs = (scheme: SchemeKey, changed: Tariff[]) =>
  api<Tariff[]>(`/${scheme}/tariffs`, { method: 'PUT', body: { tariffs: changed.map((t) => ({ key: t.key, amount: t.amount, note: t.note ?? '' })) } });
export const payInvoice = (id: string) => api<ApiInvoice & { certificate?: string | null }>(`/invoices/${id}/pay`, { method: 'POST', body: {} });
/** The workspace's certificates, reloaded after a payment that may have generated one. */
export const loadCertificates = (scheme: SchemeKey) =>
  api<{ certificates: ApiCertificate[]; amendmentsSent: Record<string, string> }>(`/${scheme}/certificates`).then((r) => ({ certs: r.certificates.map(toCertificate), amendmentsSent: r.amendmentsSent }));
export const remindInvoice = (id: string) => api<ApiInvoice>(`/invoices/${id}/remind`, { method: 'POST', body: {} }).then(noteEmailed);
