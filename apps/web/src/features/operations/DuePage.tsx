'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import type { SchemeKey } from '@gaf/checklist-schema';
import { Icon } from '@/components/Icon';
import { PageHead } from '@/components/PageHead';
import { can } from '@/lib/access';
import { DUE_STATES, DUE_TONE, DUE_TYPES, DUE_WHEN, dueState, filterDue, horizonFor, type DueFilter, type DueState, type DueWhen } from '@/lib/due';
import { fmtDate, relDays, TODAY } from '@/lib/format';
import { daysFrom, dueList } from '@/lib/operations';
import { useOps } from '@/lib/ops-store';
import { useWorkspace } from '@/lib/platform';
import { routes } from '@/lib/routes';
import { downloadCsv } from '@/lib/vessel-report';
import { briefName } from './reportKinds';
import { SurveyWindow, positionUrl, windowOf } from '@/components/SurveyWindow';

/**
 * Due and overdue: every ship that is due for a survey (inland: an inspection), on its own page so surveyors and the
 * certification team can work from it. Filter by when it is due (overdue, this month, next month, the next few months),
 * by survey type and by status. The dashboard card shows the first five and links here with the same filters.
 */
export function DuePage({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, user } = useWorkspace(scheme);
  const { ops } = useOps();
  const planner = can(user, 'audits.plan');
  const params = useSearchParams();
  const types = DUE_TYPES[scheme];
  const pick = <T extends string>(v: string | null, ok: readonly T[], d: T) => (v && (ok as readonly string[]).includes(v) ? v as T : d);
  const [f, setF] = useState<DueFilter>(() => ({
    when: pick(params.get('when'), DUE_WHEN.map((w) => w.id), 'all' as DueWhen),
    type: pick(params.get('type'), ['all', ...types.map((t) => t.code)], 'all'),
    state: pick(params.get('state'), ['all', ...DUE_STATES], 'all' as 'all' | DueState),
  }));
  const [q, setQ] = useState('');
  const set = (patch: Partial<DueFilter>) => setF((x) => ({ ...x, ...patch }));

  const horizon = horizonFor(f.when, true);
  const due = useMemo(() => dueList(S, sd, ops, horizon), [S, sd, ops, horizon]);
  const needle = q.trim().toLowerCase();
  const shown = filterDue(due, f).filter((r) => !needle || [r.vessel.name, r.vessel.company, r.vessel.ref, r.port, r.kind].some((x) => x?.toLowerCase().includes(needle)));
  const counts = { overdue: filterDue(due, { ...f, when: 'overdue', state: 'all' }).length, month: filterDue(due, { ...f, when: 'this-month', state: 'all' }).length, next: filterDue(due, { ...f, when: 'next-month', state: 'all' }).length };
  const filtered = f.when !== 'all' || f.type !== 'all' || f.state !== 'all' || !!needle;
  const units = S.units.toLowerCase();

  const exportCsv = () => downloadCsv(`gaf-${scheme}-due-${TODAY}.csv`, [
    [S.unit, S.idLabel, 'Company', 'Port', 'Survey type', 'Code', 'Due', 'Window from', 'Window to', 'Window', 'Certificate issued', 'Status', 'Planned on', S.person],
    ...shown.map((r) => [r.vessel.name, r.vessel.ref, r.vessel.company, r.port, r.kind, r.code, r.due, r.windowFrom, r.windowTo, windowOf(r.windowFrom, r.windowTo, r.planned?.date ?? TODAY, !!r.planned).label, r.last ?? '', dueState(r), r.planned?.date ?? '', r.planned?.person ?? '']),
  ]);

  return (
    <>
      <PageHead icon="calendar" title="Due and overdue" sub={`${S.units} due for ${scheme === 'sea' ? 'a survey or audit' : 'an inspection'}, overdue first. Filter by when it is due and by ${scheme === 'sea' ? 'survey' : 'inspection'} type.`}>
        <button className="btn" onClick={exportCsv} disabled={!shown.length}><Icon n="file" s={16} />Export to Excel (CSV)</button>
        {planner ? <Link className="btn primary" href={routes.newAudit(scheme)}><Icon n="plus" s={16} />Plan {S.audit.toLowerCase()}</Link> : null}
      </PageHead>

      <div className="kpis">
        {([['overdue', 'Overdue', counts.overdue, 'bad'], ['this-month', 'Due this month', counts.month, 'warn'], ['next-month', 'Due next month', counts.next, '']] as [DueWhen, string, number, string][]).map(([id, label, n, tone]) => (
          <button key={id} type="button" className="card kpi kpi-link" style={{ textAlign: 'left', font: 'inherit', color: 'inherit', cursor: 'pointer', outline: f.when === id ? '2px solid var(--brand)' : undefined }} aria-pressed={f.when === id} title={f.when === id ? 'Show all again' : `Show only: ${label.toLowerCase()}`} onClick={() => set({ when: f.when === id ? 'all' : id })}>
            <div className="h"><span>{label}</span><span className={`ico ${n ? tone : ''}`}><Icon n={id === 'overdue' ? 'alert' : 'calendar'} s={18} /></span></div>
            <div className="foot"><div className="v num">{n}<small>{f.type === 'all' ? `all ${scheme === 'sea' ? 'survey' : 'inspection'} types` : types.find((t) => t.code === f.type)?.label}</small></div></div>
          </button>
        ))}
      </div>

      <div className="toolbar">
        <select className="input co-type" aria-label="When it is due" value={f.when} onChange={(e) => set({ when: e.target.value as DueWhen })}>
          {DUE_WHEN.map((w) => <option key={w.id} value={w.id}>{w.label}</option>)}
        </select>
        <select className="input co-type" aria-label={`${scheme === 'sea' ? 'Survey' : 'Inspection'} type`} value={f.type} onChange={(e) => set({ type: e.target.value })}>
          <option value="all">All {scheme === 'sea' ? 'survey' : 'inspection'} types</option>
          {types.map((t) => <option key={t.code} value={t.code}>{t.label} ({t.code})</option>)}
        </select>
        <div className="seg" role="group" aria-label="Status">
          {(['all', ...DUE_STATES] as const).map((s) => <button key={s} className={f.state === s ? 'on' : ''} aria-pressed={f.state === s} onClick={() => set({ state: s })}>{s === 'all' ? 'All' : s}</button>)}
        </div>
        <input className="input" aria-label={`Search ${units}`} placeholder={`Search ${units}, ${S.idLabel}, company, port`} value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="small muted">{shown.length} {(shown.length === 1 ? S.unit : S.units).toLowerCase()}</span>
        {filtered ? <button className="btn sm ghost" onClick={() => { setF({ when: 'all', type: 'all', state: 'all' }); setQ(''); }}>Clear filters</button> : null}
      </div>

      <p className="small muted" style={{ margin: '0 0 8px' }}>Window: {scheme === 'sea' ? 'annual and intermediate surveys from 3 months before to 3 months after the due date; initial and renewal surveys in the 3 months up to the due date' : 'the 3 months up to the due date'}. The coloured part is the window, the line is the due date and the marker is today (or the planned date).</p>
      <div className="tablewrap">
        <table>
          <thead><tr><th>{S.unit}</th><th>Port</th><th>{scheme === 'sea' ? 'Survey' : 'Inspection'} type</th><th>Due</th><th>{scheme === 'sea' ? 'Survey' : 'Inspection'} window</th><th>Certificate issued</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {shown.map((r) => {
              const st = dueState(r);
              return (
                <tr key={r.vessel.id}>
                  <td><div style={{ fontWeight: 600 }}>{r.vessel.name}</div><div className="small muted">{r.vessel.company}{r.vessel.ref ? ` · ${r.vessel.ref}` : ''}</div>
                    {r.vessel.ref ? <a className="small" href={positionUrl(r.vessel.ref, r.vessel.name)} target="_blank" rel="noopener noreferrer" title="Current position on a public AIS map (opens in a new tab)">Where is it now?</a> : null}</td>
                  <td className="small">{r.port}</td>
                  <td><span className="tag mono" title={r.kind}>{r.code}</span><div className="small muted">{r.kind}</div></td>
                  <td className="num small nowrap">{fmtDate(r.due)} <span className="muted">({relDays(r.due)})</span></td>
                  <td><SurveyWindow from={r.windowFrom} to={r.windowTo} due={r.due} on={r.planned?.date ?? TODAY} planned={!!r.planned} /></td>
                  <td className="small num nowrap">{r.last ? fmtDate(r.last) : '–'}</td>
                  <td>{r.planned
                    ? <span className="pill status good">Planned {fmtDate(r.planned.date)} · {r.planned.person}</span>
                    : st === 'Overdue' ? <span className="pill status bad">Overdue</span>
                    : r.due < TODAY ? <span className="pill status warn">Window closes {relDays(r.windowTo)}</span>
                    : st === 'Proposed' ? <span className={`pill status ${DUE_TONE.Proposed}`}>{r.proposals.length} date{r.proposals.length > 1 ? 's' : ''} proposed</span>
                    : <span className={`pill status ${daysFrom(r.due) <= 30 ? 'warn' : 'neutral'}`}>Due</span>}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {r.planned ? <Link className="btn sm ghost" href={routes.brief(scheme, r.planned.id)}>{briefName(S, r.planned)}</Link>
                      : planner ? <Link className="btn sm" href={routes.newAudit(scheme, r.vessel.id)}>Plan</Link>
                      : <span className="small muted">Not planned yet</span>}
                  </td>
                </tr>
              );
            })}
            {!shown.length ? <tr><td colSpan={8} className="empty">{due.length ? 'Nothing matches these filters.' : `Nothing due in the next ${horizon > 200 ? '12' : 'six'} months.`}</td></tr> : null}
          </tbody>
        </table>
      </div>
    </>
  );
}
