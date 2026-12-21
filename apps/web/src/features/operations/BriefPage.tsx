'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMemo, useState, type ReactNode } from 'react';
import { severityLabel, platinumText, type SchemeKey } from '@gaf/checklist-schema';
import { Icon } from '@/components/Icon';
import { PageHead } from '@/components/PageHead';
import { can, canFill, seesAudit } from '@/lib/access';
import { useAuditDocuments } from '@/lib/audit-documents';
import { allFindings } from '@/lib/findings';
import { fmtDate, relDays, statusHelp, statusLabel, statusTone } from '@/lib/format';
import { certFor, certStatus, certStatusLabel, certTone, portOf } from '@/lib/operations';
import { useOps } from '@/lib/ops-store';
import { useWorkspace } from '@/lib/platform';
import { routes } from '@/lib/routes';
import { atName, personFor, typeName } from '@/lib/schemes';
import { DOC_KINDS, DOC_STATE_KEY, docDone, docName, docReady } from './reportKinds';

/**
 * Assignment sheet for one audit (SSA for a ship survey, OAA for an office audit): what the surveyor
 * takes along — ship and company details, the pinned checklist, the current certificate, earlier findings —
 * plus their own notes, taken before, during or after the audit.
 */
export function BriefPage({ scheme }: { scheme: SchemeKey }) {
  const id = useSearchParams().get('id') ?? '';
  return <Brief key={id} scheme={scheme} id={id} />;
}

function Brief({ scheme, id }: { scheme: SchemeKey; id: string }) {
  const { S, sd, ix, user, toast, remote } = useWorkspace(scheme);
  const { ops } = useOps();
  const { stateOf, change } = useAuditDocuments(scheme);
  const audit = sd.audits.find((a) => a.id === id);
  const vessel = audit ? S.vessels.find((v) => v.id === audit.vesselId) : undefined;
  const earlier = useMemo(() => (audit ? allFindings(S, sd, ix).filter((f) => f.vessel.id === audit.vesselId && f.audit.id !== audit.id) : []), [S, sd, ix, audit]);
  const [draft, setDraft] = useState<string | null>(null);

  if (!audit || !vessel) return <div className="card empty">This {S.audit.toLowerCase()} does not exist. <Link href={routes.audits(scheme)}>Back to the list</Link></div>;
  if (!seesAudit(user, audit)) return <div className="card empty">This {S.audit.toLowerCase()} is not assigned to you.</div>;

  const office = audit.auditType === 'office';
  const cl = sd.checklists.find((c) => c.id === audit.checklistId);
  const cert = certFor(S, vessel.id, ops);
  const st = stateOf(audit);
  const editable = canFill(user, audit) || can(user, 'audits.plan');
  const saveNotes = () => {
    change(audit, { notes: draft ?? '' }).then(() => { setDraft(null); toast('Notes saved.'); })
      .catch((e: unknown) => toast(e instanceof Error ? e.message : 'The notes were not saved. Try again.', 'error'));
  };
  const notes = draft ?? st.notes ?? '';
  const others = sd.audits.filter((a) => a.vesselId === vessel.id && a.id !== audit.id).sort((a, b) => b.date.localeCompare(a.date));
  const code = scheme === 'inland' ? 'Inspection assignment' : office ? 'Office audit assignment (OAA)' : 'Ship survey assignment (SSA)';
  const row = (k: string, v: ReactNode) => <div className="kv"><span className="muted small">{k}</span><span>{v}</span></div>;

  return (
    <>
      <PageHead back={{ href: routes.auditSheet(scheme, audit.id), label: `the ${S.audit.toLowerCase()} sheet` }} icon="clipboard" title={`${code}`} sub={`${audit.ref} · ${vessel.name} · ${atName(S, audit.auditType)} · ${fmtDate(audit.date)} (${relDays(audit.date)})`}>
        <button className="btn" onClick={() => window.print()}>Print</button>
        <Link className="btn primary" href={routes.auditSheet(scheme, audit.id)}><Icon n="clipboard" s={16} />Open {S.audit.toLowerCase()} sheet</Link>
      </PageHead>
      <div className="grid2">
        <div style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
          <div className="card kv-card">
            <div className="card-h"><h2>{office ? 'Company' : S.unit}</h2><span className={`pill status ${statusTone(audit.status)}`} title={statusHelp(audit.status)}>{statusLabel(audit.status)}</span></div>
            {row(S.unit, <b>{vessel.name}</b>)}
            {row('Type', typeName(S, vessel.type))}
            {row(vessel.type === 'terminal' ? 'Site ID' : S.idLabel, <span className="mono">{vessel.ref}</span>)}
            {row('Flag', vessel.flag)}
            {row(office ? 'Ship manager' : 'Owner / manager', vessel.company)}
            {row(office ? 'Location' : 'Port', office ? "Ship manager's office" : portOf(vessel.id))}
            {row(personFor(S, audit.auditType), audit.person)}
            {row('Checklist', cl ? `${cl.name} v${cl.version} (fixed for this ${S.audit.toLowerCase()})` : 'No checklist')}
          </div>
          <div className="card kv-card">
            <div className="card-h"><h2>Certificate</h2>{cert ? <span className={`pill status ${certTone(certStatus(cert))}`}>{certStatusLabel(certStatus(cert))}</span> : null}</div>
            {cert ? (
              <>
                {row('Number', <span className="mono">{cert.no}</span>)}
                {scheme === 'inland' ? row('Level', cert.level || 'Not chosen yet') : null}
                {scheme === 'inland' ? row('Platinum label', platinumText(cert.platinum) || 'None') : null}
                {row('Issue date', fmtDate(cert.issued))}
                {row('Expiry date', <>{fmtDate(cert.extendedTo ?? cert.expires)}{cert.extendedTo ? <span className="small muted"> (extended)</span> : null}</>)}
                {cert.ghg ? row('GHG label', cert.ghg) : null}
                {cert.intermediate !== undefined ? row('Intermediate survey', cert.intermediate ? 'Eligible' : 'Not eligible') : null}
              </>
            ) : <p className="muted small">No certificate yet. This is a first certification.</p>}
          </div>
          <div className="card">
            <div className="card-h"><h2>Earlier {S.audits.toLowerCase()} and findings</h2><span className="small muted">{others.length} earlier</span></div>
            <div className="list">
              {others.map((a) => <div key={a.id} className="sched"><div><b>{a.ref}</b><div className="small muted">{atName(S, a.auditType)} · {fmtDate(a.date)} · {a.person}</div></div><span className={`pill status ${statusTone(a.status)}`}>{statusLabel(a.status)}</span></div>)}
              {earlier.slice(0, 8).map((f, i) => <div key={i} className="small"><span className={`pill ${f.severity === 'Observation' || f.severity === 'ImprovementNote' ? 'neutral' : f.severity === 'Minor' ? 'warn' : 'bad'}`}>{severityLabel(f.severity)}</span> <span className="mono muted">{f.code}</span> {f.title}</div>)}
              {!others.length && !earlier.length ? <div className="muted small">No earlier {S.audits.toLowerCase()} on record.</div> : null}
            </div>
          </div>
        </div>
        <div style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
          <div className="card">
            <div className="card-h"><h2>Documents</h2><Link className="btn sm ghost" href={routes.reports(scheme)}>All reports</Link></div>
            <div className="list">
              {DOC_KINDS.filter((k) => k !== 'letter').map((k) => {
                const done = st[DOC_STATE_KEY[k]];
                const ready = docReady(audit, k);
                return (
                  <div key={k} className="sched">
                    <div><b>{docName(S, audit, k)}</b><div className="small muted">{done ? `${docDone(S, audit, k)} on ${fmtDate(done)}` : ready.ok ? 'Ready to prepare' : ready.why}</div></div>
                    {ready.ok ? <Link className="btn sm" href={routes.reportDoc(scheme, audit.id, k)}>Open</Link> : <span className="pill neutral">Not yet</span>}
                  </div>
                );
              })}
            </div>
          </div>
          <div className="card pad" style={{ display: 'grid', gap: 8 }}>
            <h2>Notes</h2>
            <p className="small muted">Taken before, during or after the {S.audit.toLowerCase()}, as on the paper assignment. {remote ? 'Colleagues who can open it see them; the client does not.' : 'Preview: kept in this browser.'}</p>
            <textarea className="input" rows={9} aria-label="Notes" readOnly={!editable} value={notes} onChange={(e) => setDraft(e.target.value)} placeholder={editable ? 'Contacts on board, documents to ask for, things to check…' : 'No notes.'} />
            {editable ? <div><button className="btn primary" disabled={draft === null} onClick={saveNotes}>Save notes</button></div> : null}
          </div>
        </div>
      </div>
    </>
  );
}
