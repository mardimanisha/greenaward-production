/**
 * Ship Waste module: who may take each step, and what a step changes. With the API a step is saved there (and the emails
 * go out); in the role preview the same step changes the sample records in this browser. The steps are in @gaf/checklist-schema.
 */
import { WASTE_STEPS, wasteExpiry, wasteListed, wasteStep, type WasteCriterion, type WasteRecord, type WasteStep } from '@gaf/checklist-schema';
import type { Permission } from '@gaf/access';
import { can } from './access';

export type WasteAction =
  | { kind: 'plan'; visitOn: string; port: string; verifierId: string; verifier: string }
  | { kind: 'verify'; verifiedOn: string; met: number[]; na: number[]; remarks: string }
  | { kind: 'assess' | 'approve' | 'issue' | 'publish' }
  | { kind: 'return' | 'close'; note: string }
  | { kind: 'client'; agrees: boolean };

interface StepInfo { label: string; who: string; todo: string }
export const STEP_INFO: Record<WasteStep, StepInfo> = {
  verify: { label: 'Onboard verification', who: 'Surveyor', todo: 'Plan the visit, then record the ten criteria after it.' },
  assess: { label: 'Assessment', who: 'Certification officer', todo: 'Check the result of the surveyor. Send it back if something is missing.' },
  approve: { label: 'Internal approval', who: 'Certification manager', todo: 'Approve the assessment so the report can be issued.' },
  issue: { label: 'Verification report', who: 'Certification manager', todo: 'Issue the report. It is valid for 3 years and is emailed to the client.' },
  client: { label: 'Client’s answer', who: 'Certification officer', todo: 'The client was asked whether the ship may be on the list for ports and other stakeholders. Record the answer.' },
  publish: { label: 'Publication', who: 'Certification officer', todo: 'The ship is on the lists now. Mark it as published once they have been sent out.' },
};

interface Who { name: string; perms: Permission[] }
export const canDecideWaste = (u: Who) => can(u, 'applications.decide');
/** A surveyor records only the ships assigned to them. */
export const canVerify = (u: Who, r: WasteRecord) => canDecideWaste(u) || can(u, 'audits.fillAny') || (can(u, 'audits.fillOwn') && r.verifier === u.name);
export const canTake = (u: Who, r: WasteRecord, step: WasteStep) =>
  step === 'verify' ? canVerify(u, r) : step === 'approve' || step === 'issue' ? can(u, 'audits.review') : canDecideWaste(u);

/** One step on a sample record, as the API does it. */
export function applyWaste(r: WasteRecord, a: WasteAction, by: string, today: string): WasteRecord {
  switch (a.kind) {
    case 'plan': return { ...r, visitOn: a.visitOn, port: a.port || null, verifierId: a.verifierId || null, verifier: a.verifier || null };
    case 'verify': return { ...r, verifiedOn: a.verifiedOn, met: a.met, na: a.na, remarks: a.remarks || null, verifier: r.verifier ?? by, returnNote: null };
    case 'assess': return { ...r, assessor: by, assessedOn: today };
    case 'return': return { ...r, verifiedOn: null, assessor: null, assessedOn: null, returnNote: a.note };
    case 'approve': return { ...r, approver: by, approvedOn: today };
    case 'issue': return { ...r, issued: today, validUntil: wasteExpiry(today) };
    case 'client': return { ...r, clientAgrees: a.agrees, clientOn: today };
    case 'publish': return { ...r, publishedOn: today };
    case 'close': return { ...r, closedOn: today, closedNote: a.note };
  }
}

/** A new verification of a ship: after its application is accepted, or started by staff for a certified ship. */
export const newWaste = (s: { id: string; imo: string; name: string; type: string; company: string; vesselId?: string; applicationRef?: string; certificate: WasteRecord['certificate'] }, today: string): WasteRecord => ({
  id: s.id, imo: s.imo, name: s.name, type: s.type, company: s.company, companyId: null, vesselId: s.vesselId ?? null, met: [], na: [], remarks: null,
  issued: null, validUntil: null, applicationRef: s.applicationRef ?? null, certificate: s.certificate, started: today,
  visitOn: null, port: null, verifierId: null, verifier: null, verifiedOn: null, assessor: null, assessedOn: null, approver: null, approvedOn: null,
  clientAgrees: null, clientOn: null, publishedOn: null, closedOn: null, closedNote: null, returnNote: null,
});

export const inProgress = (r: WasteRecord) => wasteStep(r) !== null;

/** Where a verification stands (UX spec H3): step n of 6, counted from 1; 0 when it is not under way. */
export const wasteStepNo = (r: WasteRecord) => { const s = wasteStep(r); return s ? WASTE_STEPS.indexOf(s) + 1 : 0; };
/**
 * The day the current step began: the day the step before it was done (the start for the onboard verification).
 * A verification that was sent back counts from its start, as the day it was sent back is not kept.
 */
export function wasteStepSince(r: WasteRecord): string | null {
  switch (wasteStep(r)) {
    case 'verify': return r.started;
    case 'assess': return r.verifiedOn;
    case 'approve': return r.assessedOn;
    case 'issue': return r.approvedOn;
    case 'client': return r.issued;
    case 'publish': return r.clientOn ?? r.issued;
    default: return null;
  }
}
/** Under way and not reported yet: a ship has one of these at a time. */
export const isOpenWaste = (r: WasteRecord) => !!r.started && !r.issued && !r.closedOn;

/** The register: the newest report of each ship, by name. */
export function wasteRegister(records: WasteRecord[]): (WasteRecord & { issued: string; validUntil: string })[] {
  const newest = new Map<string, WasteRecord & { issued: string; validUntil: string }>();
  for (const r of records) {
    if (!r.issued || !r.validUntil) continue;
    const had = newest.get(r.imo);
    if (!had || r.issued > had.issued) newest.set(r.imo, { ...r, issued: r.issued, validUntil: r.validUntil });
  }
  return [...newest.values()].sort((a, b) => (a.name ?? a.imo).localeCompare(b.name ?? b.imo));
}

/** The list for the Port of Rotterdam: one line per ship and criterion. */
export const rotterdamRows = (records: WasteRecord[], criteria: WasteCriterion[], today: string): unknown[][] => [
  ['Ship name', 'IMO', 'Issued', 'Valid until', 'Criteria', 'Code', 'Met'],
  ...wasteListed(records, today).flatMap((r) => criteria.map((c) => [r.name ?? '', r.imo, r.issued, r.validUntil, c.text, c.code, r.met.includes(c.n) ? 'Y' : 'N'])),
];
/** The list for all other stakeholders: one line per ship. */
export const stakeholderRows = (records: WasteRecord[], criteria: WasteCriterion[], today: string): unknown[][] => [
  ['Ship Name', 'IMO', 'Issued', 'Valid until', ...criteria.map((c) => `Criteria ${c.n}`)],
  ...wasteListed(records, today).map((r) => [r.name ?? '', r.imo, r.issued, r.validUntil, ...criteria.map((c) => (r.met.includes(c.n) ? 'Y' : 'N'))]),
];

/**
 * Ships that only take part in the Ship Waste module: a Ship Waste module application or verification, but no
 * certification application, audit or Green Award certificate. A client who is new to Green Award is put on the
 * register when they apply, so the Ships and Companies pages tag these.
 */
export function wasteOnlyShips(
  vessels: { id: string; ref: string }[],
  sd: { applications: { ship?: { number: string }; shipWaste?: boolean; kind: string }[]; audits: { vesselId: string }[]; waste?: { vesselId: string | null; imo: string }[] },
  certified: (v: { id: string }) => boolean,
): Set<string> {
  const waste = new Set<string>(), cert = new Set<string>();
  for (const a of sd.applications) if (a.ship) (a.shipWaste ? waste : cert).add(a.ship.number);
  for (const w of sd.waste ?? []) waste.add(w.imo);
  const audited = new Set(sd.audits.map((a) => a.vesselId));
  return new Set(vessels.filter((v) => waste.has(v.ref) && !cert.has(v.ref) && !audited.has(v.id) && !certified(v)).map((v) => v.id));
}
