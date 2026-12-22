import type { Audit } from '@gaf/checklist-schema';
import type { ReportState } from '@/lib/ops-store';
import type { SchemeConfig } from '@/lib/schemes';

export type DocKind = 'agenda' | 'note' | 'report' | 'letter';

/** The documents around one audit, after GA's templates (Agenda, Survey/Audit Note, Survey/Audit Report, SLT letter). */
export function docName(S: SchemeConfig, a: Audit, k: DocKind): string {
  const office = a.auditType === 'office';
  const what = S.key === 'inland' ? 'Inspection' : office ? 'Office Audit' : 'Ship Survey';
  return { agenda: office ? 'Agenda office audit' : `Agenda ${S.key === 'inland' ? 'inspection' : 'ship survey'}`, note: `${what} Note`, report: `${what} Report`, letter: 'Certification letter (SLT)' }[k];
}

export const DOC_KINDS: DocKind[] = ['agenda', 'note', 'report', 'letter'];
export const DOC_STATE_KEY: Record<DocKind, keyof ReportState> = { agenda: 'agenda', note: 'note', report: 'report', letter: 'letter' };
/** What "done" means for a document. The note is handed over on board only for a ship survey. */
export function docDone(S: SchemeConfig, a: Audit, k: DocKind): string {
  if (k === 'note') return S.key === 'inland' ? 'Handed over at the end of the inspection' : a.auditType === 'office' ? 'Handed over at the end of the audit' : 'Handed over on board';
  return k === 'agenda' ? 'Sent to the company' : 'Sent to the client';
}
/** The assignment under the name its own page has. SSA and OAA are the codes staff know from the paper sheets. */
export const briefName = (S: SchemeConfig, a: Audit) => (S.key === 'inland' ? 'Assignment' : a.auditType === 'office' ? 'Assignment (OAA)' : 'Assignment (SSA)');

/** Whether a document can be prepared yet, given the audit's status. */
export function docReady(a: Audit, k: DocKind): { ok: boolean; why?: string } {
  if (k === 'agenda') return { ok: true };
  if (k === 'note' || k === 'report') return a.status === 'Planned' ? { ok: false, why: 'After it has started' } : { ok: true };
  return a.status === 'Approved' ? { ok: true } : { ok: false, why: 'After it is approved' };
}
/** Whether the document can be marked done (a report is only sent once the certification team approved). */
export const docCanFinish = (a: Audit, k: DocKind) => (k === 'report' || k === 'letter' ? a.status === 'Approved' : docReady(a, k).ok);

/** What a document's cell on the Reports page says (UX spec G1). */
export type DocStateKey = 'sent' | 'send' | 'draft' | 'final' | 'locked';
export interface DocState { key: DocStateKey; label: string; date?: string }
/**
 * Sent (with the date) once it is done; "send" when it can be finished now; a report the reviewer still has to approve
 * is a draft while the audit is in progress and final once it is submitted; otherwise it is locked until a step.
 */
export function docState(a: Audit, k: DocKind, done?: string | null): DocState {
  if (done) return { key: 'sent', label: k === 'note' ? 'Handed over' : 'Sent', date: done };
  if (docCanFinish(a, k)) return { key: 'send', label: k === 'note' ? 'Hand over' : 'Send' };
  if (docReady(a, k).ok) return a.status === 'In progress' ? { key: 'draft', label: 'Draft' } : { key: 'final', label: 'Final' };
  return { key: 'locked', label: k === 'letter' ? 'after approval' : 'after start' };
}
