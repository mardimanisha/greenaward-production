'use client';

import { useRouter } from '@/lib/nav-progress';
import { useMemo, useState, type MouseEvent } from 'react';
import { SEVERITIES, severityLabel, type SchemeKey, type Severity } from '@gaf/checklist-schema';
import { Icon } from '@/components/Icon';
import { PageHead } from '@/components/PageHead';
import { useWorkspace } from '@/lib/platform';
import { allFindings } from '@/lib/findings';
import { fmtDate } from '@/lib/format';
import { routes } from '@/lib/routes';
import { can, seesAudit } from '@/lib/access';
import { closeFinding, loadFindings } from '@/lib/api-data';
import { useOps } from '@/lib/ops-store';
import { notesOf } from './FindingNotes';

const ORDER: Record<Severity, number> = { Critical: 0, Major: 1, Minor: 2, Observation: 3, ImprovementNote: 4 };
const TONE: Record<Severity, string> = { Critical: 'bad', Major: 'bad', Minor: 'warn', Observation: 'neutral', ImprovementNote: 'brand' };

export function FindingsPage({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, ix, user, update, toast, remote } = useWorkspace(scheme);
  const router = useRouter();
  const { ops } = useOps();
  const [sev, setSev] = useState<'all' | Severity>('all');
  const [state, setState] = useState<'open' | 'all'>('open');
  const [shipId, setShipId] = useState('');
  const [auditId, setAuditId] = useState('');
  const [q, setQ] = useState('');
  const [closing, setClosing] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const rows = useMemo(() => allFindings(S, sd, ix, { closed: true }).filter((r) => seesAudit(user, r.audit)), [S, sd, ix, user]);
  /* Filters at ship and audit level, and a local search over what is on screen. */
  const ships = useMemo(() => [...new Map(rows.map((r) => [r.vessel.id, r.vessel.name])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [rows]);
  const auditsOfShip = useMemo(() => [...new Map(rows.filter((r) => !shipId || r.vessel.id === shipId).map((r) => [r.audit.id, r.audit.ref])).entries()], [rows, shipId]);
  const needle = q.trim().toLowerCase();
  const shown = rows
    .filter((r) => (sev === 'all' || r.severity === sev) && (state === 'all' || r.stored?.status !== 'Closed')
      && (!shipId || r.vessel.id === shipId) && (!auditId || r.audit.id === auditId)
      && (!needle || [r.title, r.code, r.vessel.name, r.audit.ref, severityLabel(r.severity), r.kind, r.stored?.response, r.stored?.closedNote, notesOf(ops, r.audit.id, r.qid, r.qid ? null : r.elKey)?.observation, notesOf(ops, r.audit.id, r.qid, r.qid ? null : r.elKey)?.comment].filter(Boolean).join(' ').toLowerCase().includes(needle)))
    .sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
  const filtered = !!(shipId || auditId || needle || sev !== 'all');
  const clear = () => { setShipId(''); setAuditId(''); setQ(''); setSev('all'); };
  const canClose = remote && can(user, 'audits.review');

  /* Closing is saved in the API; then the audit's findings are reloaded so the row shows the closing note. */
  const close = async (r: (typeof rows)[number]) => {
    if (!r.stored || note.trim().length < 3) return;
    setBusy(true);
    try {
      await closeFinding(r.stored.id, note.trim());
      const findings = await loadFindings(r.audit.id);
      // A closed finding no longer flags its question on the sheet.
      update((d) => ({ ...d, audits: d.audits.map((a) => (a.id !== r.audit.id ? a : ({ ...a, findings, answers: r.qid && a.answers[r.qid] ? { ...a.answers, [r.qid]: { ...a.answers[r.qid], finding: null } } : a.answers } as typeof a))) }));
      toast('Finding closed.');
      setClosing(null);
      setNote('');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'The finding could not be closed.', 'error');
    } finally {
      setBusy(false);
    }
  };
  const stop = (e: MouseEvent) => e.stopPropagation();

  return (
    <>
      <PageHead icon="alert" title="Findings" sub={`${can(user, 'audits.viewAll') ? '' : `Findings on ${S.audits.toLowerCase()} assigned to you. `}Raised by hand from a requirement, or automatically when a ranking element ends below its minimum score.`} />
      <div className="toolbar">
        <div className="seg" role="group" aria-label="Severity">
          {(['all', ...SEVERITIES] as const).map((s) => <button key={s} className={sev === s ? 'on' : ''} onClick={() => setSev(s)}>{s === 'all' ? 'All' : severityLabel(s)}</button>)}
        </div>
        {remote ? <div className="seg" role="group" aria-label="Status">{([['open', 'Open'], ['all', 'Including closed']] as const).map(([k, l]) => <button key={k} className={state === k ? 'on' : ''} onClick={() => setState(k)}>{l}</button>)}</div> : null}
        <span className="small muted">{shown.length} finding{shown.length === 1 ? '' : 's'}</span>
      </div>
      <div className="toolbar" role="search" aria-label="Filter findings">
        <select className="input" style={{ width: 'auto', minWidth: 170 }} aria-label={`Filter by ${S.unit.toLowerCase()}`} value={shipId} onChange={(e) => { setShipId(e.target.value); setAuditId(''); }}>
          <option value="">All {S.units.toLowerCase()}</option>
          {ships.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
        <select className="input" style={{ width: 'auto', minWidth: 170 }} aria-label={`Filter by ${S.audit.toLowerCase()}`} value={auditId} onChange={(e) => setAuditId(e.target.value)}>
          <option value="">All {S.audits.toLowerCase()}</option>
          {auditsOfShip.map(([id, ref]) => <option key={id} value={id}>{ref}</option>)}
        </select>
        <div className="co-search" style={{ flex: '1 1 220px' }}>
          <Icon n="search" s={17} />
          <input className="input" aria-label="Search these findings" placeholder={`Search finding, code, ${S.unit.toLowerCase()}, ${S.audit.toLowerCase()}, response`} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {filtered ? <button className="btn" onClick={clear}>Clear filters</button> : null}
      </div>
      <div className="tablewrap">
        <table>
          <thead><tr><th>Finding</th><th>Source</th><th>{S.unit}</th><th>{S.audit}</th><th>Severity</th>{remote ? <th>Status</th> : null}<th>{S.audit} date</th>{canClose ? <th><span className="sr-only">Actions</span></th> : null}</tr></thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={r.stored?.id ?? i} className="click" tabIndex={0} title={`Open this requirement on the ${S.audit.toLowerCase()} sheet`}
                onClick={() => router.push(routes.auditSheet(scheme, r.audit.id, { q: r.qid, el: r.elKey }))}
                onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) router.push(routes.auditSheet(scheme, r.audit.id, { q: r.qid, el: r.elKey })); }}>
                <td style={{ minWidth: 280 }}>
                  <div>{r.title}</div><div className="small muted mono">{r.code}</div>
                  {(() => {
                    const n = notesOf(ops, r.audit.id, r.qid, r.qid ? null : r.elKey);
                    if (!n) return <div className="small muted" style={{ marginTop: 4 }}>No surveyor notes yet. Open it to add them.</div>;
                    return (
                      <div className="small" style={{ marginTop: 6 }}>
                        {n.acceptedOn ? <span className="pill status good">Accepted {fmtDate(n.acceptedOn)} · {n.acceptedBy}</span> : <span className="pill status warn">Notes saved, not accepted</span>}
                        {n.observation ? <div><b>Found:</b> {n.observation}</div> : null}
                        {n.action ? <div><b>Corrective action:</b> {n.action}{n.deadline ? ` (by ${fmtDate(n.deadline)})` : ''}</div> : null}
                        {n.comment ? <div className="muted"><b>Surveyor:</b> {n.comment}</div> : null}
                      </div>
                    );
                  })()}
                  {r.stored?.response ? <div className="small" style={{ marginTop: 6 }}><b>Client response{r.stored.respondedAt ? ` · ${fmtDate(r.stored.respondedAt.slice(0, 10))}` : ''}:</b> {r.stored.response}</div> : null}
                  {r.stored?.status === 'Closed' && r.stored.closedNote ? <div className="small muted" style={{ marginTop: 4 }}><b>Closed{r.stored.closedAt ? ` · ${fmtDate(r.stored.closedAt.slice(0, 10))}` : ''}:</b> {r.stored.closedNote}</div> : null}
                  {closing === r.stored?.id ? (
                    <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }} onClick={stop}>
                      <input className="input" style={{ flex: '1 1 220px' }} aria-label="Closing note" placeholder="Why it can be closed" aria-describedby="close-help" value={note} autoFocus
                        onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') void close(r); }} />
                      <button className="btn sm primary" disabled={busy || note.trim().length < 3} onClick={() => void close(r)}>{r.audit.status === 'Approved' ? 'Close and email client' : 'Close finding'}</button>
                      <button className="btn sm" onClick={() => { setClosing(null); setNote(''); }}>Cancel</button>
                      <span className="hint" id="close-help" style={{ flexBasis: '100%' }}>{r.audit.status === 'Approved' ? 'The client gets this reason by email.' : 'The client can read this reason later.'} Write at least a few words.</span>
                    </div>
                  ) : null}
                </td>
                <td className="small">{r.kind}</td>
                <td>{r.vessel.name}</td>
                <td className="mono small">{r.audit.ref}</td>
                <td><span className={`pill ${TONE[r.severity]}`}>{severityLabel(r.severity)}</span></td>
                {remote ? <td>{r.stored ? <span className={`pill ${r.stored.status === 'Closed' ? 'good' : r.stored.status === 'Responded' ? 'brand' : 'neutral'}`}>{r.stored.status}</span> : <span className="muted small" title="Based on the score. It is not recorded as a finding yet.">Calculated from the score</span>}</td> : null}
                <td className="num small">{fmtDate(r.audit.date)}</td>
                {canClose ? <td onClick={stop}>{r.stored && r.stored.status !== 'Closed' && closing !== r.stored.id ? <button className="btn sm" onClick={() => { setClosing(r.stored!.id); setNote(''); }}>Close</button> : null}</td> : null}
              </tr>
            ))}
            {!shown.length ? <tr><td colSpan={5 + (remote ? 1 : 0) + (canClose ? 1 : 0)} className="empty">{filtered ? 'No findings match these filters.' : state === 'open' ? 'No open findings.' : 'No findings yet.'}</td></tr> : null}
          </tbody>
        </table>
      </div>
    </>
  );
}
