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
