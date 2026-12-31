'use client';

import { Req } from '@/components/Req';
import { useState } from 'react';
import { LocalOnly } from '@/components/LocalOnly';
import { InfoTip } from '@/components/InfoTip';
import { fmtDate, TODAY } from '@/lib/format';
import { useOps, type FindingNote, type OpsState } from '@/lib/ops-store';

/** The key a finding's notes are kept under: the audit and the requirement (or ranking element) it was raised on. */
export const findingKey = (auditId: string, q?: string | null, el?: string | null) => `${auditId}|${q ?? `el:${el ?? ''}`}`;
export const notesOf = (ops: OpsState, auditId: string, q?: string | null, el?: string | null): FindingNote | undefined => ops.findingNotes[findingKey(auditId, q, el)];

const FIELDS: [keyof FindingNote, string, string, boolean][] = [
  ['observation', 'What was found', 'Describe the non-conformity as you saw it', true],
  ['evidence', 'Objective evidence', 'Document, record, location or person that shows it', false],
  ['rootCause', 'Root cause (if known)', 'Why it happened, as far as the crew or company explained', false],
  ['action', 'Corrective action required', 'What the company has to do to close it', true],
  ['comment', 'Comment', 'Anything else for the certification team or the report', false],
];

/**
 * The surveyor's notes on one finding, like the fields of the findings database: what was found, the evidence, the
 * root cause, the corrective action and its deadline, and a comment. Filled before the finding is accepted.
 * Kept in this browser until the Green Award service stores them.
 */
export function FindingNotes({ auditId, q, el, by, editable }: { auditId: string; q?: string | null; el?: string | null; by: string; editable: boolean }) {
  const { ops, save } = useOps();
  const key = findingKey(auditId, q, el);
  const saved = ops.findingNotes[key];
  const [draft, setDraft] = useState<FindingNote | null>(null);
  const n = draft ?? saved ?? {};
  const set = (k: keyof FindingNote, v: string) => setDraft({ ...n, [k]: v });
  const changed = !!draft && JSON.stringify(draft) !== JSON.stringify(saved ?? {});
  const ready = !!n.observation?.trim() && !!n.action?.trim();
  const store = (accept: boolean) => {
    save((o) => ({ ...o, findingNotes: { ...o.findingNotes, [key]: { ...n, updatedOn: TODAY, updatedBy: by, ...(accept ? { acceptedOn: TODAY, acceptedBy: by } : {}) } } }));
    setDraft(null);
  };

  return (
    <div className="card" id="finding-notes" style={{ padding: 14, display: 'grid', gap: 10, marginTop: 8, scrollMarginTop: 'calc(var(--sheet-top, 64px) + 110px)' }} aria-label="Finding details">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <h3 className="ph-title" style={{ margin: 0 }}>Finding details <InfoTip label="About the finding details">What was found and what the client has to do. Accept the finding once both are filled in.<LocalOnly /></InfoTip></h3>
        {saved?.acceptedOn ? <span className="pill status good">Accepted {fmtDate(saved.acceptedOn)} · {saved.acceptedBy}</span> : <span className="pill status warn">Not accepted yet</span>}
      </div>
      <div className="grid2" style={{ gap: 10 }}>
        {FIELDS.map(([k, label, hint, needed]) => (
          <div key={k} className="field">
            <label htmlFor={`fn-${k}`}>{label}{needed ? <Req /> : null}</label>
            <textarea id={`fn-${k}`} aria-required={needed} className="input" rows={2} disabled={!editable} placeholder={hint} value={(n[k] as string | undefined) ?? ''} onChange={(e) => set(k, e.target.value)} />
          </div>
        ))}
        <div className="field">
          <label htmlFor="fn-deadline">Deadline for the corrective action</label>
          <input id="fn-deadline" type="date" className="input" disabled={!editable} min={TODAY} value={n.deadline ?? ''} onChange={(e) => set('deadline', e.target.value)} />
        </div>
      </div>
      {editable ? (
        <div className="chips">
          <button className="btn" disabled={!changed} onClick={() => store(false)}>Save notes</button>
          <button className="btn primary" disabled={!ready || (!!saved?.acceptedOn && !changed)} title={ready ? undefined : 'Fill in what was found and the corrective action first'} onClick={() => store(true)}>{saved?.acceptedOn ? 'Save and accept again' : 'Accept finding'}</button>
          {saved?.updatedOn ? <span className="small muted">Last saved {fmtDate(saved.updatedOn)} by {saved.updatedBy}.</span> : null}
        </div>
      ) : <span className="small muted">Read only for your role.</span>}
    </div>
  );
}
