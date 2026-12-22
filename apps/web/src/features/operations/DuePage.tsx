'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import type { Audit, SchemeKey } from '@gaf/checklist-schema';
import { Icon } from '@/components/Icon';
import { MultiSelect } from '@/components/MultiSelect';
import { PageHead } from '@/components/PageHead';
import { RescheduleDialog } from '@/features/audits/RescheduleDialog';
import { MoreRows, useMoreRows } from '@/features/register/Pager';
import { attends, can } from '@/lib/access';
import type { ApiAudit } from '@/lib/api-data';
import { availabilityOn } from '@/lib/availability';
import { CONFIRM_STATES, confirmOf, type ConfirmState } from '@/lib/client-confirm';
import { DUE_STATES, DUE_TONE, DUE_TYPES, DUE_WHEN, dueState, filterDue, horizonFor, kindOf, VESSEL_KINDS, type DueFilter, type DueState, type DueWhen, type VesselKind } from '@/lib/due';
import { fmtDate, relDays, TODAY } from '@/lib/format';
import { daysFrom, dueList, type DueRow } from '@/lib/operations';
import { useOps } from '@/lib/ops-store';
import { useWorkspace } from '@/lib/platform';
import { routes } from '@/lib/routes';
import { downloadCsv } from '@/lib/vessel-report';
import { ClientCell, CommentsDialog } from './DueClient';
import { briefName } from './reportKinds';
import { SurveyWindow, positionUrl, windowOf } from '@/components/SurveyWindow';

/**
 * Due and overdue: every ship that is due for a survey (inland: an inspection), on its own page so surveyors and the
 * certification team can work from it. Filter by when it is due (overdue, this month, next month, the next few months),
 * by survey type and by status. The dashboard card shows the first five and links here with the same filters.
 */
export function DuePage({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, user, remote, update, toast, auditors } = useWorkspace(scheme);
  const { ops } = useOps();
  const planner = can(user, 'audits.plan');
  const params = useSearchParams();
  const types = DUE_TYPES[scheme];
  const pick = <T extends string>(v: string | null, ok: readonly T[], d: T) => (v && (ok as readonly string[]).includes(v) ? v as T : d);
  const inland = scheme === 'inland';
  const states = DUE_STATES[scheme];
  /* Opened from the menu the page starts with what is due; a link from the dashboard brings its own filters. */
  const linked = ['when', 'type', 'state'].some((k) => params.get(k));
  const [f, setF] = useState<DueFilter>(() => ({
    when: (params.get('when') ?? '').split(',').filter((w): w is DueWhen => w !== 'all' && DUE_WHEN.some((x) => x.id === w)),
    type: pick(params.get('type'), ['all', ...types.map((t) => t.code)], 'all'),
    state: pick(params.get('state'), ['all', ...states], (linked ? 'all' : 'Due') as 'all' | DueState),
  }));
  const [q, setQ] = useState('');
  /* Inland: the kind of vessel, and whether the client confirmed the next inspection. */
  const [kind, setKind] = useState<'all' | VesselKind>('all');
  const [confirm, setConfirm] = useState<'all' | ConfirmState>('all');
  const rows = useMoreRows();
  const [notes, setNotes] = useState<string | null>(null);
  const [moving, setMoving] = useState<Audit | null>(null);
  const set = (patch: Partial<DueFilter>) => { setF((x) => ({ ...x, ...patch })); rows.reset(); };
  /* The time and the status cannot contradict each other: choosing "Overdue" in one widens the other. */
  const setWhen = (when: DueWhen[]) => set({ when, ...(when.includes('overdue') && f.state !== 'all' && f.state !== 'Overdue' ? { state: 'all' as const } : {}) });
  const setState = (state: 'all' | DueState) => set({ state, ...(state === 'Overdue' && f.when.length && !f.when.includes('overdue') ? { when: [] } : state !== 'all' && state !== 'Overdue' ? { when: f.when.filter((w) => w !== 'overdue') } : {}) });

  const horizon = horizonFor(f.when, true);
  const due = useMemo(() => dueList(S, sd, ops, horizon), [S, sd, ops, horizon]);
  const needle = q.trim().toLowerCase();
  const client = (r: DueRow) => confirmOf(r, sd.applications, ops);
  const list = due.filter((r) => (kind === 'all' || kindOf(r.vessel.type) === kind) && (confirm === 'all' || client(r).state === confirm)
    && (!needle || [r.vessel.name, r.vessel.company, r.vessel.ref, r.port, r.kind].some((x) => x?.toLowerCase().includes(needle))));
  const shown = filterDue(list, f);
  const base = filterDue(list, { ...f, state: 'all' });
  const countOf = (when: DueWhen) => filterDue(list, { ...f, when: [when], state: 'all' }).length;
  const kindCount = (k: VesselKind) => filterDue(due, f).filter((r) => kindOf(r.vessel.type) === k).length;
  const filtered = !!f.when.length || f.type !== 'all' || f.state !== 'all' || !!needle || kind !== 'all' || confirm !== 'all';
  const units = S.units.toLowerCase();

  const mayNote = planner || can(user, 'audits.fillOwn') || can(user, 'certificates.issue');
  const comments = (r: DueRow) => ops.dueComments?.[r.vessel.id] ?? [];
  const clip = (x: string) => (x.length > 80 ? `${x.slice(0, 80).trimEnd()}…` : x);
  /* Inland planning is never frozen: also on the day itself, and once it has started, it can be moved. */
  const mayMove = (a: Audit) => planner && (can(user, 'audits.viewAll') || attends(a, user.name)) && (a.status === 'Planned' || a.status === 'In progress');

  const exportCsv = () => downloadCsv(`gaf-${scheme}-due-${TODAY}.csv`, [
    [S.unit, S.idLabel, 'Company', 'Port', 'Survey type', 'Code', 'Due', 'Window from', 'Window to', 'Window', 'Certificate issued', 'Status', 'Planned on', S.person, ...(inland ? ['Client confirmation', 'Client confirmation since', 'Internal comments'] : [])],
    ...shown.map((r) => [r.vessel.name, r.vessel.ref, r.vessel.company, r.port, r.kind, r.code, r.due, r.windowFrom, r.windowTo, windowOf(r.windowFrom, r.windowTo, r.planned?.date ?? TODAY, !!r.planned).label, r.last ?? '', dueState(r), r.planned?.date ?? '', r.planned?.person ?? '', ...(inland ? [client(r).state, client(r).on ?? '', comments(r).map((c) => `${c.on} ${c.by}: ${c.text}`).join(' | ')] : [])]),
  ]);

  return (
    <>
      <PageHead icon="calendar" title="Due and overdue" sub={`${S.units} due for ${scheme === 'sea' ? 'a survey or audit' : 'an inspection'}${scheme === 'sea' ? ', overdue first' : ''}. Filter by when it is due and by ${scheme === 'sea' ? 'survey' : 'inspection'} type.`}>
        <button className="btn" onClick={exportCsv} disabled={!shown.length}><Icon n="file" s={16} />Export to Excel (CSV)</button>
        {planner ? <Link className="btn primary" href={routes.newAudit(scheme)}><Icon n="plus" s={16} />Plan {S.audit.toLowerCase()}</Link> : null}
      </PageHead>

      <div className="kpis">
        {((inland ? ['this-month', 'next-month', 'overdue'] : ['overdue', 'this-month', 'next-month']) as DueWhen[]).map((id) => {
          const n = countOf(id);
          const on = f.when.length === 1 && f.when[0] === id;
          const label = { overdue: 'Overdue', 'this-month': 'Due this month' }[id as string] ?? 'Due next month';
          return (
            <button key={id} type="button" className="card kpi kpi-link" style={{ textAlign: 'left', font: 'inherit', color: 'inherit', cursor: 'pointer', outline: on ? '2px solid var(--brand)' : undefined }} aria-pressed={on} title={on ? 'Show all again' : `Show only: ${label.toLowerCase()}`} onClick={() => set({ when: on ? [] : [id], state: 'all' })}>
              <div className="h"><span>{label}</span><span className={`ico ${n ? { overdue: 'bad', 'this-month': 'warn' }[id as string] ?? '' : ''}`}><Icon n={id === 'overdue' ? 'alert' : 'calendar'} s={18} /></span></div>
              <div className="foot"><div className="v num">{n}<small>{f.type === 'all' ? `all ${scheme === 'sea' ? 'survey' : 'inspection'} types` : types.find((t) => t.code === f.type)?.label}</small></div></div>
            </button>
          );
        })}
      </div>

      <div className="toolbar">
        <div className="seg" role="group" aria-label="Status">
          {(['all', ...states] as const).map((x) => <button key={x} className={f.state === x ? 'on' : ''} aria-pressed={f.state === x} onClick={() => setState(x)}>{x === 'all' ? 'All' : x} <span className="muted num">{x === 'all' ? base.length : base.filter((r) => dueState(r) === x).length}</span></button>)}
        </div>
        <MultiSelect label="When it is due" all="Overdue and next 12 months" options={DUE_WHEN.filter((w) => w.id !== 'all')} value={f.when} onChange={setWhen} />
        <select className="input co-type" aria-label={`${scheme === 'sea' ? 'Survey' : 'Inspection'} type`} value={f.type} onChange={(e) => set({ type: e.target.value })}>
          <option value="all">All {scheme === 'sea' ? 'survey' : 'inspection'} types</option>
          {types.map((t) => <option key={t.code} value={t.code}>{t.label} ({t.code})</option>)}
        </select>
        {inland ? <>
          <select className="input co-type" aria-label="Vessel kind" value={kind} onChange={(e) => { setKind(e.target.value as 'all' | VesselKind); rows.reset(); }}>
            <option value="all">All vessels and terminals</option>
            {VESSEL_KINDS.map((x) => <option key={x.id} value={x.id}>{x.label} ({kindCount(x.id)})</option>)}
          </select>
          <select className="input co-type" aria-label="Client confirmation" value={confirm} onChange={(e) => { setConfirm(e.target.value as 'all' | ConfirmState); rows.reset(); }}>
            <option value="all">Client: all</option>
            {CONFIRM_STATES.map((x) => <option key={x} value={x}>Client: {x.toLowerCase()}</option>)}
          </select>
        </> : null}
        <input className="input" aria-label={`Search ${units}`} placeholder={`Search ${units}, ${S.idLabel}, company, port`} value={q} onChange={(e) => { setQ(e.target.value); rows.reset(); }} />
        <span className="small muted" aria-live="polite">{shown.length} {(shown.length === 1 ? S.unit : S.units).toLowerCase()}</span>
        {filtered ? <button className="btn sm ghost" onClick={() => { set({ when: [], type: 'all', state: 'all' }); setQ(''); setKind('all'); setConfirm('all'); }}>Clear filters</button> : null}
      </div>

      <p className="small muted" style={{ margin: '0 0 8px' }}>Window: {scheme === 'sea' ? 'annual and intermediate surveys from 3 months before to 3 months after the due date; initial and renewal surveys in the 3 months up to the due date' : 'the 3 months up to the due date'}. The coloured part is the window, the line is the due date and the marker is today (or the planned date).</p>
      <div className="tablewrap">
        <table>
          <thead><tr><th>{S.unit}</th><th><span className="sr-only">Actions</span></th><th>Port</th><th>{scheme === 'sea' ? 'Survey' : 'Inspection'} type</th><th>Due</th><th>{scheme === 'sea' ? 'Survey' : 'Inspection'} window</th><th>Certificate issued</th><th>Status</th>{inland ? <><th title="The client applies again or confirms before the inspection is planned">Client confirmation</th><th>Internal comments</th></> : null}</tr></thead>
          <tbody>
            {shown.slice(0, rows.shown).map((r) => {
              const st = dueState(r);
              return (
                <tr key={r.vessel.id}>
                  <td><div style={{ fontWeight: 600 }}>{r.vessel.name}</div><div className="small muted">{r.vessel.company}{r.vessel.ref ? ` · ${r.vessel.ref}` : ''}</div>
                    {r.vessel.ref ? <a className="small" href={positionUrl(r.vessel.ref, r.vessel.name)} target="_blank" rel="noopener noreferrer" title="Where it is now, on the public MarineTraffic map (opens in a new tab)" aria-label={`Where ${r.vessel.name} is now, on a map (opens in a new tab)`}>Map</a> : null}</td>
                  {/* Right after the name: the table is wide, and planning is what people come here for. */}
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {r.planned ? <><Link className="btn sm ghost" href={routes.brief(scheme, r.planned.id)}>{briefName(S, r.planned)}</Link>{inland && mayMove(r.planned) ? <> <button className="btn sm" onClick={() => setMoving(r.planned!)}>Replan</button></> : null}</>
                      : planner ? <Link className="btn sm" href={routes.newAudit(scheme, r.vessel.id)}>Plan</Link>
                      : <span className="small muted">Not planned yet</span>}
                  </td>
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
                  {inland ? <ClientCell r={r} scheme={scheme} edit={mayNote} /> : null}
                  {inland ? <td>
                    {comments(r).length ? <div className="small" style={{ maxWidth: 200, overflowWrap: 'anywhere' }}>{clip(comments(r)[comments(r).length - 1]!.text)}</div> : null}
                    <button className="btn sm ghost" aria-label={`Internal comments on ${r.vessel.name}`} onClick={() => setNotes(r.vessel.id)}>{comments(r).length ? `Comments (${comments(r).length})` : 'Add comment'}</button>
                  </td> : null}
                </tr>
              );
            })}
            {!shown.length ? <tr><td colSpan={inland ? 10 : 8} className="empty">{due.length ? 'Nothing matches these filters.' : `Nothing due in the next ${horizon > 200 ? '12' : 'six'} months.`}</td></tr> : null}
          </tbody>
        </table>
        <MoreRows total={shown.length} shown={rows.shown} onMore={rows.more} label={units} />
      </div>
      {notes ? <CommentsDialog scheme={scheme} vesselId={notes} edit={mayNote} onClose={() => setNotes(null)} /> : null}
      {moving ? (
        <RescheduleDialog S={S} audit={moving as ApiAudit} onClose={() => setMoving(null)} remote={remote}
          people={can(user, 'audits.viewAll') ? (d) => availabilityOn(S, { ...sd, audits: sd.audits.filter((x) => x.id !== moving.id) }, d, ops.leave).map((x) => ({ ...x, userId: auditors.find((a) => a.name === x.name)?.userId })) : undefined}
          onSaved={(res) => { update((d) => ({ ...d, audits: d.audits.map((a) => (a.id === res.id ? res : a)) })); setMoving(null); toast(`${moving.ref} moved to ${fmtDate(res.date)}.`); }} />
      ) : null}
    </>
  );
}
