'use client';

import { useSort } from '@/components/useSort';
import { InfoTip } from '@/components/InfoTip';
import { useRouter } from '@/lib/nav-progress';
import { useSearchParams } from 'next/navigation';
import { Fragment, useMemo, useState, type MouseEvent } from 'react';
import { SEVERITIES, severityLabel, type SchemeKey, type Severity } from '@gaf/checklist-schema';
import { Icon } from '@/components/Icon';
import { PageHead } from '@/components/PageHead';
import { FilterChip, ListToolbar, SearchField, Segments } from '@/components/ListToolbar';
import { useWorkspace } from '@/lib/platform';
import { allFindings, type FindingRow } from '@/lib/findings';
import { fmtDate, TODAY } from '@/lib/format';
import { routes } from '@/lib/routes';
import { can, seesAudit } from '@/lib/access';
import { atName } from '@/lib/schemes';
import { addMonths } from '@/lib/extensions';
import { closeFinding, loadFindings } from '@/lib/api-data';
import { useOps } from '@/lib/ops-store';
import { notesOf } from './FindingNotes';

const ORDER: Record<Severity, number> = { Critical: 0, Major: 1, Minor: 2, Observation: 3, ImprovementNote: 4 };

type FStatus = 'Open' | 'Action received' | 'Overdue' | 'Closed';
const STATUSES: FStatus[] = ['Open', 'Action received', 'Overdue', 'Closed'];
const STATUS_TONE: Record<FStatus, string> = { Open: 'brand', 'Action received': 'warn', Overdue: 'bad', Closed: 'good' };

/** A short title for the list: the requirement text without its "Alternative 1 to …" prefix or a leading condition, cut at the first sentence. */
function shortTitle(text: string) {
  const t = text.replace(/^alternative(\s+\d+)?\s+(to|for)\s+[\d.]+:?\s*/i, '').replace(/^\([^)]*\)\s*/, '').trim();
  const first = t.split(/(?<=[.?!])\s/)[0];
  return first.length > 90 ? `${first.slice(0, 88).trimEnd()}…` : first;
}

/** The year and number of an audit reference before its kind, so SUR-2026-0103 comes before OFF-2026-0104. */
const numberOf = (ref: string) => ref.replace(/^([A-Za-z]+)-(.+)$/, '$2 $1');

export function FindingsPage({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, ix, user, update, toast, remote } = useWorkspace(scheme);
  const router = useRouter();
  const { ops } = useOps();
  /* Opened from Reporting with one severity chosen. */
  const asked = useSearchParams().get('severity');
  const [sev, setSev] = useState<'all' | Severity>(SEVERITIES.find((s) => s === asked) ?? 'all');
  const [state, setState] = useState<'all' | FStatus>('all');
  const [shipId, setShipId] = useState('');
  const [auditId, setAuditId] = useState('');
  const [q, setQ] = useState('');
  const [folded, setFolded] = useState<Set<string>>(new Set());
  const [closing, setClosing] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const rows = useMemo(() => allFindings(S, sd, ix, { closed: true }).filter((r) => seesAudit(user, r.audit)), [S, sd, ix, user]);
  const notes = (r: FindingRow) => notesOf(ops, r.audit.id, r.qid, r.qid ? null : r.elKey);
  /* Corrective actions are due within 3 months of the audit, unless the surveyor set another deadline. */
  const dueOf = (r: FindingRow) => notes(r)?.deadline || addMonths(r.audit.date, 3);
  const statusOf = (r: FindingRow): FStatus =>
    r.stored?.status === 'Closed' ? 'Closed' : r.stored?.status === 'Responded' ? 'Action received' : dueOf(r) < TODAY ? 'Overdue' : 'Open';
  /* Filters at ship and audit level, and a local search over what is on screen. */
  const ships = useMemo(() => [...new Map(rows.map((r) => [r.vessel.id, r.vessel.name])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [rows]);
  const auditsOfShip = useMemo(() => [...new Map(rows.filter((r) => !shipId || r.vessel.id === shipId).map((r) => [r.audit.id, r.audit.ref])).entries()], [rows, shipId]);
  const needle = q.trim().toLowerCase();
  /* Everything but severity and status, so each segment's counts follow the other filters. */
  const base = rows.filter((r) => (!shipId || r.vessel.id === shipId) && (!auditId || r.audit.id === auditId)
    && (!needle || [r.title, r.code, r.vessel.name, r.vessel.company, r.audit.ref, severityLabel(r.severity), r.kind, r.stored?.response, r.stored?.closedNote, notes(r)?.observation, notes(r)?.comment].filter(Boolean).join(' ').toLowerCase().includes(needle)));
  const sevPool = base.filter((r) => state === 'all' || statusOf(r) === state);
  const statePool = base.filter((r) => sev === 'all' || r.severity === sev);
  const shown = sevPool.filter((r) => sev === 'all' || r.severity === sev).sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
  const sort = useSort<FindingRow>();
  /* Grouped by audit: newest audit first, or by audit number when sorted by Finding. Any other column gives one list. */
  const listOf = (items: FindingRow[]): { audit: FindingRow['audit'] | null; items: FindingRow[] }[] => {
    if (sort.on && sort.col !== 'Finding') return [{ audit: null, items }];
    const audits = [...new Map(items.map((r) => [r.audit.id, r.audit])).values()];
    if (!sort.on) audits.sort((a, b) => b.date.localeCompare(a.date));
    return audits.map((a) => ({ audit: a, items: items.filter((r) => r.audit.id === a.id) }));
  };
  const filtered = !!(shipId || auditId || needle || sev !== 'all' || state !== 'all');
  const clear = () => { setShipId(''); setAuditId(''); setQ(''); setSev('all'); setState('all'); };
  const canClose = remote && can(user, 'audits.review');
  const cols = 6 + (canClose ? 1 : 0);
  const open = (r: FindingRow) => router.push(routes.auditSheet(scheme, r.audit.id, { q: r.qid, el: r.elKey }));
  const fold = (id: string) => setFolded((f) => { const n = new Set(f); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  /* Closing is saved in the API; then the audit's findings are reloaded so the row shows the closing note. */
  const close = async (r: FindingRow) => {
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
      <PageHead icon="alert" title="Findings" sub={`${can(user, 'audits.viewAll') ? '' : `Findings on ${S.audits.toLowerCase()} assigned to you. `}Raised by hand from a requirement, or automatically when a ranking element ends below its minimum score. Corrective actions are due 3 months after the ${S.audit.toLowerCase()}, unless the ${S.person.toLowerCase()} set another deadline.`} />
      <ListToolbar count={`${shown.length} finding${shown.length === 1 ? '' : 's'}`} onClear={filtered ? clear : undefined}>
        <SearchField value={q} onChange={setQ} label="Search these findings" placeholder={`Search finding, code, ${S.unit.toLowerCase()} or ${S.audit.toLowerCase()}`} />
        <Segments label="Severity" value={sev} onChange={setSev}
          options={[{ id: 'all', label: 'All', count: sevPool.length }, ...SEVERITIES.map((s) => ({ id: s, label: severityLabel(s), count: sevPool.filter((r) => r.severity === s).length }))]} />
        <Segments label="Status" value={state} onChange={setState}
          options={[{ id: 'all', label: 'All', count: statePool.length }, ...STATUSES.map((s) => ({ id: s, label: s, count: statePool.filter((r) => statusOf(r) === s).length }))]} />
        <FilterChip label={S.unit} value={shipId} onChange={(v) => { setShipId(v); setAuditId(''); }} options={ships.map(([id, name]) => ({ value: id, label: name }))} />
        <FilterChip label={S.audit} value={auditId} onChange={setAuditId} options={auditsOfShip.map(([id, ref]) => ({ value: id, label: ref }))} />
      </ListToolbar>
      <div className="tablewrap rl">
        <table className="ux-findings">
          <thead><tr>{sort.th('Finding', (r) => numberOf(r.audit.ref), { steps: [`Lowest ${S.audit.toLowerCase()} number`, `Highest ${S.audit.toLowerCase()} number`] })}{sort.th('Severity', (r) => ORDER[r.severity], { steps: ['Critical', 'Improvement note'] })}{sort.th('Status', (r) => STATUSES.indexOf(statusOf(r)), { steps: STATUSES })}{sort.th('Action due', (r) => (statusOf(r) === 'Closed' ? null : dueOf(r)))}{sort.th('Owner', (r) => r.vessel.company)}{canClose ? <th><span className="sr-only">Actions</span></th> : null}<th aria-label="Open" /></tr></thead>
          <tbody>
            {/* Sorted by a column other than Finding: one list over all audits, each finding naming its own. */}
            {listOf(sort.rows(shown)).map(({ audit, items }) => {
              const shut = !!audit && folded.has(audit.id);
              return (
                <Fragment key={audit?.id ?? 'sorted'}>
                  {audit ? <tr className="ux-group">
                    <td data-label="" colSpan={cols}>
                      <button type="button" aria-expanded={!shut} onClick={() => fold(audit.id)}>
                        <span className={`ux-caret${shut ? ' shut' : ''}`}><Icon n="caretD" s={14} /></span>
                        <b>{audit.ref} · {items[0].vessel.name} · {atName(S, audit.auditType)} · {fmtDate(audit.date)}</b>
                        <span className="muted"> · {items.length} finding{items.length === 1 ? '' : 's'}</span>
                      </button>
                    </td>
                  </tr> : null}
                  {shut ? null : items.map((r, i) => {
                    const n = notes(r);
                    const st = statusOf(r);
                    return (
                      <tr key={r.stored?.id ?? `${r.audit.id}-${r.qid ?? r.elKey}-${i}`} className="click" tabIndex={0} title={`Open this requirement on the ${S.audit.toLowerCase()} sheet`}
                        onClick={() => open(r)} onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) open(r); }}>
                        <td data-label="Finding" className="ux-ftitle">
                          <div style={{ fontWeight: 600 }} title={r.title}>{shortTitle(r.title)}</div>
                          <div className="small muted"><span className="mono">{r.code}</span>{r.code ? ' · ' : ''}{r.kind}{audit ? '' : ` · ${r.vessel.name} · ${r.audit.ref}`}</div>
                          {n ? (
                            <div className="small" style={{ marginTop: 6 }}>
                              {n.acceptedOn ? <span className="pill status good">Accepted {fmtDate(n.acceptedOn)} · {n.acceptedBy}</span> : <span className="pill status warn">Notes saved, not accepted</span>}
                              {n.observation ? <div><b>Found:</b> {n.observation}</div> : null}
                              {n.action ? <div><b>Corrective action:</b> {n.action}</div> : null}
                              {n.comment ? <div className="muted"><b>{S.person}:</b> {n.comment}</div> : null}
                            </div>
                          ) : null}
                          {r.stored?.response ? <div className="small" style={{ marginTop: 6 }}><b>Client response{r.stored.respondedAt ? ` · ${fmtDate(r.stored.respondedAt.slice(0, 10))}` : ''}:</b> {r.stored.response}</div> : null}
                          {r.stored?.status === 'Closed' && r.stored.closedNote ? <div className="small muted" style={{ marginTop: 4 }}><b>Closed{r.stored.closedAt ? ` · ${fmtDate(r.stored.closedAt.slice(0, 10))}` : ''}:</b> {r.stored.closedNote}</div> : null}
                          {closing === r.stored?.id ? (
                            <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }} onClick={stop}>
                              <input className="input" style={{ flex: '1 1 220px' }} aria-label="Closing note" placeholder="Why it can be closed" aria-describedby="close-help" value={note} autoFocus
                                onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') void close(r); }} />
                              <button className="btn sm primary" disabled={busy || note.trim().length < 3} onClick={() => void close(r)}>{r.audit.status === 'Approved' ? 'Close and email client' : 'Close finding'}</button>
                              <button className="btn sm" onClick={() => { setClosing(null); setNote(''); }}>Cancel</button>
                              <InfoTip label="About the closing note">{r.audit.status === 'Approved' ? 'The client gets this reason by email.' : 'The client can read this reason later.'} Write at least a few words.</InfoTip><span className="sr-only" id="close-help">{r.audit.status === 'Approved' ? 'The client gets this reason by email.' : 'The client can read this reason later.'} Write at least a few words.</span>
                            </div>
                          ) : null}
                        </td>
                        <td data-label="Severity"><span className={`ux-sev ${r.severity.toLowerCase()}`}>{severityLabel(r.severity)}</span></td>
                        <td data-label="Status"><span className={`pill status ${STATUS_TONE[st]} nowrap`} title={remote && !r.stored ? 'Based on the score. It is not recorded as a finding yet.' : undefined}>{st}</span></td>
                        <td data-label="Action due" className={`num nowrap${st === 'Overdue' ? ' ux-late' : ''}`}>{st === 'Closed' ? <span className="muted">–</span> : fmtDate(dueOf(r))}</td>
                        <td data-label="Owner">{r.vessel.company}</td>
                        {canClose ? <td data-label="" className="actions" onClick={stop}>{r.stored && r.stored.status !== 'Closed' && closing !== r.stored.id ? <button className="btn sm" onClick={() => { setClosing(r.stored!.id); setNote(''); }}>Close</button> : null}</td> : null}
                        <td data-label="" className="ux-chev" aria-hidden><Icon n="chevR" s={16} /></td>
                      </tr>
                    );
                  })}
                </Fragment>
              );
            })}
            {!shown.length ? <tr><td data-label="" colSpan={cols} className="empty">{filtered ? 'No findings match these filters.' : 'No findings yet.'}</td></tr> : null}
          </tbody>
        </table>
      </div>
    </>
  );
}
