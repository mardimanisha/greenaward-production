'use client';

/** The documents around an audit (agenda, note, report, letter) and its notes: in the database, or in this browser in the preview. */
import type { Audit, SchemeKey } from '@gaf/checklist-schema';
import { saveDocuments, type ApiAudit } from './api-data';
import { TODAY } from './format';
import { useOps, type ReportState } from './ops-store';
import { useWorkspace } from './platform';

export function useAuditDocuments(scheme: SchemeKey) {
  const { remote, update } = useWorkspace(scheme);
  const { ops, save } = useOps();
  const stateOf = (audit: Audit): ReportState => {
    if (!remote) return ops.reports[audit.id] ?? {};
    const d = (audit as ApiAudit).documents;
    return Object.fromEntries(Object.entries(d ?? {}).filter(([, v]) => v)) as ReportState;
  };
  const change = async (audit: Audit, body: { done?: 'agenda' | 'note' | 'report' | 'letter'; notes?: string }) => {
    if (!remote) {
      const patch = { ...(body.done ? { [body.done]: TODAY } : {}), ...(body.notes !== undefined ? { notes: body.notes } : {}) };
      save((o) => ({ ...o, reports: { ...o.reports, [audit.id]: { ...o.reports[audit.id], ...patch } } }));
      return;
    }
    const documents = await saveDocuments(audit.id, body);
    update((d) => ({ ...d, audits: d.audits.map((a) => (a.id === audit.id ? { ...a, documents } as Audit : a)) }));
  };
  return { stateOf, change };
}

export type DocStateId = 'notYet' | 'notStarted' | 'draft' | 'final' | 'sent' | 'handedOver';
export type DocAction = 'prepare' | 'continue' | 'view';

/**
 * Where one document of an audit stands, and the action that fits (UX spec E5). The note and the report are written
 * from the sheet's answers, so they are a draft while the audit is under way and final once it is submitted or approved.
 * `done` is the date the document was sent (or the note handed over), from `useAuditDocuments().stateOf`.
 */
export function docState(audit: Pick<Audit, 'status'>, kind: 'agenda' | 'note' | 'report' | 'letter', done?: string): { state: DocStateId; action: DocAction | null; tone: 'neutral' | 'warn' | 'good' | 'brand'; why?: string } {
  if (done) return { state: kind === 'note' ? 'handedOver' : 'sent', action: 'view', tone: 'good' };
  const s = audit.status;
  if (kind === 'agenda') return { state: 'notStarted', action: 'prepare', tone: 'neutral' };
  if (kind === 'letter') return s === 'Approved' ? { state: 'notStarted', action: 'prepare', tone: 'neutral' } : { state: 'notYet', action: null, tone: 'neutral', why: 'After it is approved' };
  if (s === 'Planned') return { state: 'notYet', action: null, tone: 'neutral', why: 'After it has started' };
  if (s === 'In progress') return { state: 'draft', action: 'continue', tone: 'warn' };
  if (kind === 'report' && s === 'Submitted') return { state: 'draft', action: 'continue', tone: 'warn', why: 'Final once approved' };
  return { state: 'final', action: 'view', tone: 'brand' };
}
