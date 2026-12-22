'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import type { SchemeKey } from '@gaf/checklist-schema';
import { Icon } from '@/components/Icon';
import { PageHead } from '@/components/PageHead';
import { can } from '@/lib/access';
import { DUE_STATES, DUE_TYPES, DUE_WHEN, dueState, dueStatus, filterDue, horizonFor, type DueFilter, type DueState, type DueWhen } from '@/lib/due';
import { fmtDate, relDays, TODAY } from '@/lib/format';
import { dueList } from '@/lib/operations';
import { useOps } from '@/lib/ops-store';
import { useWorkspace } from '@/lib/platform';
import { routes } from '@/lib/routes';
import { downloadCsv } from '@/lib/vessel-report';
import { briefName } from './reportKinds';
import { SurveyWindow, WindowHelp, positionUrl, windowOf } from '@/components/SurveyWindow';
import { FilterChip, ListToolbar, SearchField, Segments } from '@/components/ListToolbar';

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
  /* Status counts follow the other filters. */
  const stateBase = filterDue(due, { ...f, state: 'all' }).filter((r) => !needle || [r.vessel.name, r.vessel.company, r.vessel.ref, r.port, r.kind].some((x) => x?.toLowerCase().includes(needle)));
  const counts = { overdue: filterDue(due, { ...f, when: 'overdue', state: 'all' }).length, month: filterDue(due, { ...f, when: 'this-month', state: 'all' }).length, next: filterDue(due, { ...f, when: 'next-month', state: 'all' }).length };
  const filtered = f.when !== 'all' || f.type !== 'all' || f.state !== 'all' || !!needle;
  const units = S.units.toLowerCase();

  const exportCsv = () => downloadCsv(`gaf-${scheme}-due-${TODAY}.csv`, [
    [S.unit, S.idLabel, 'Company', 'Port', 'Survey type', 'Code', 'Due', 'Window from', 'Window to', 'Window', 'Certificate issued', 'Status', 'Planned on', S.person],
    ...shown.map((r) => [r.vessel.name, r.vessel.ref, r.vessel.company, r.port, r.kind, r.code, r.due, r.windowFrom, r.windowTo, windowOf(r.windowFrom, r.windowTo, r.planned?.date ?? TODAY, !!r.planned).label, r.last ?? '', dueState(r), r.planned?.date ?? '', r.planned?.person ?? '']),
  ]);

  return (
    <>
      <PageHead icon="calendar" title="Due and overdue" sub={`${S.units} due for ${scheme === 'sea' ? 'a survey or audit' : 'an inspection'}, overdue first. Choose a card to show only overdue, this month or next month.`}>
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

      <ListToolbar count={`${shown.length} ${(shown.length === 1 ? S.unit : S.units).toLowerCase()}`} onClear={filtered ? () => { setF({ when: 'all', type: 'all', state: 'all' }); setQ(''); } : undefined}>
        <SearchField value={q} onChange={setQ} label={`Search ${units}`} placeholder={`Search ${S.unit.toLowerCase()}, ${S.idLabel}, company or port`} />
        <Segments label="Status" value={f.state} onChange={(state) => set({ state })}
          options={[{ id: 'all', label: 'All', count: stateBase.length }, ...DUE_STATES.map((s) => ({ id: s, label: s, count: stateBase.filter((r) => dueState(r) === s).length }))]} />
        <FilterChip label="Due" value={f.when === 'all' ? '' : f.when} onChange={(v) => set({ when: (v || 'all') as DueWhen })} options={DUE_WHEN.filter((w) => w.id !== 'all').map((w) => ({ value: w.id, label: w.label }))} />
        <FilterChip label={`${scheme === 'sea' ? 'Survey' : 'Inspection'} type`} value={f.type === 'all' ? '' : f.type} onChange={(v) => set({ type: v || 'all' })} options={types.map((t) => ({ value: t.code, label: `${t.label} (${t.code})` }))} />
      </ListToolbar>

      <div className="tablewrap">
        <table className="ux-due">
          <thead><tr><th>{S.unit}</th><th>Port</th><th>{scheme === 'sea' ? 'Survey' : 'Inspection'} type</th><th>Due</th><th><span className="nowrap">{scheme === 'sea' ? 'Survey' : 'Inspection'} window <WindowHelp scheme={scheme} /></span></th><th>Certificate issued</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {shown.map((r) => {
              const status = dueStatus(r);
              return (
                <tr key={r.vessel.id}>
                  <td><div style={{ fontWeight: 600 }}>{r.vessel.name}</div><div className="small muted">{r.vessel.company}{r.vessel.ref ? ` · ${r.vessel.ref}` : ''}</div>
                    {r.vessel.ref ? <a className="small" href={positionUrl(r.vessel.ref, r.vessel.name)} target="_blank" rel="noopener noreferrer" title="Current position on a public AIS map (opens in a new tab)">Where is it now?</a> : null}</td>
                  <td className="small">{r.port}</td>
                  <td><span className="tag mono" title={r.kind}>{r.code}</span><div className="small muted">{r.kind}</div></td>
                  <td className="num small"><div className="nowrap">{fmtDate(r.due)}</div><div className="muted nowrap">{relDays(r.due)}</div></td>
                  <td><SurveyWindow from={r.windowFrom} to={r.windowTo} due={r.due} on={r.planned?.date ?? TODAY} planned={!!r.planned} /></td>
                  <td className="small num nowrap">{r.last ? fmtDate(r.last) : '–'}</td>
                  <td>{r.planned ? <><span className="pill status good">Planned {fmtDate(r.planned.date)}</span><div className="small muted">{r.planned.person}</div></> : <span className={`pill status ${status.tone}`}>{status.label}</span>}</td>
                  <td className="actions">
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
