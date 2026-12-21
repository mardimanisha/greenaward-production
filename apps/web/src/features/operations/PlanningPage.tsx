'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import type { SchemeKey } from '@gaf/checklist-schema';
import { PageHead } from '@/components/PageHead';
import { can } from '@/lib/access';
import { availabilityOn, leaveOf } from '@/lib/availability';
import { attends } from '@/lib/access';
import { fmtDate, relDays, statusLabel, TODAY } from '@/lib/format';
import { daysFrom, dueList } from '@/lib/operations';
import { newId, useOps } from '@/lib/ops-store';
import { useWorkspace } from '@/lib/platform';
import { routes } from '@/lib/routes';
import { atName } from '@/lib/schemes';
import { briefName } from './reportKinds';

type Tab = 'calendar' | 'due' | 'proposals' | 'availability';
const CODE: Record<string, string> = { office: 'O', initial: 'I', annual1: 'A1', annual2: 'A2', intermediate: 'IM', renewal: 'R', reinsp: 'RI', interim: 'IN' };

/**
 * Survey planning, after "2024 Planning from surveyors" and the "Ships due-overdue list":
 * a month grid per surveyor, the ships that are due, proposed dates and leave.
 * Surveyors see their own row; the certification team sees everyone's.
 */
export function PlanningPage({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, user, toast, remote } = useWorkspace(scheme);
  const { ops, save } = useOps();
  const planner = can(user, 'audits.plan');
  const [tab, setTab] = useState<Tab>('calendar');
  const [month, setMonth] = useState(TODAY.slice(0, 7));
  /* The certification team plans for everyone; a surveyor or inspector plans only their own. */
  const everyone = can(user, 'audits.viewAll');
  /* Leave, training and proposed dates are not stored in the service yet: signed in, they are kept in this browser, and the page says so. */
  const shared = true;
  const [day, setDay] = useState(TODAY);
  const people = planner && everyone ? S.people : S.people.filter((p) => p === user.name).concat(S.people.includes(user.name) ? [] : [user.name]);
  const free = availabilityOn(S, sd, day, ops.leave).filter((d) => people.includes(d.name));
  const due = useMemo(() => dueList(S, sd, ops), [S, sd, ops]);
  const proposals = ops.proposals.filter((p) => !p.planned && S.vessels.some((v) => v.id === p.vesselId));

  const [y, m] = month.split('-').map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const dates = Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
  const shift = (n: number) => { const d = new Date(Date.UTC(y, m - 1 + n, 1)); setMonth(d.toISOString().slice(0, 7)); };
  const monthName = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

  const cell = (person: string, date: string) => {
    const a = sd.audits.find((x) => attends(x, person) && x.date === date);
    if (a) {
      const v = S.vessels.find((x) => x.id === a.vesselId);
      return <Link href={routes.brief(scheme, a.id)} className={`cal-a ${a.status === 'Approved' ? 'done' : ''}`} title={`${a.ref} · ${v?.name} · ${atName(S, a.auditType)} · ${statusLabel(a.status)}`} aria-label={`${atName(S, a.auditType)}, ${v?.name}, ${fmtDate(date)}`}>{CODE[a.auditType] ?? '•'}</Link>;
    }
    const l = leaveOf(person, ops.leave).find((x) => date >= x.from && date <= x.to);
    if (l) return <span className="cal-l" title={l.reason}>{l.reason === 'Training' ? 'T' : 'L'}</span>;
    const p = proposals.find((x) => x.by === person && x.date === date);
    if (p) return <span className="cal-p" title={`Proposed: ${S.vessels.find((v) => v.id === p.vesselId)?.name}`}>?</span>;
    return null;
  };

  const [propose, setPropose] = useState<Record<string, string>>({});
  const sendProposal = (vesselId: string) => {
    const date = propose[vesselId];
    if (!date) return;
    save((o) => ({ ...o, proposals: [...o.proposals, { id: newId(), vesselId, date, by: user.name }] }));
    setPropose((p) => ({ ...p, [vesselId]: '' }));
    toast(`Proposed ${fmtDate(date)} to the certification team. They confirm it when they plan the ${S.audit.toLowerCase()}.`);
  };
  const planHref = (vesselId: string, date?: string, person?: string, proposal?: string) =>
    `${routes.newAudit(scheme, vesselId)}${date ? `&date=${date}` : ''}${person ? `&person=${encodeURIComponent(person)}` : ''}${proposal ? `&proposal=${proposal}` : ''}`;

  const [lv, setLv] = useState({ person: planner && everyone ? S.people[0] ?? user.name : user.name, from: '', to: '', reason: 'Leave' });
  const addLeave = () => {
    if (!lv.from) return;
    const to = lv.to && lv.to >= lv.from ? lv.to : lv.from;
    save((o) => ({ ...o, leave: [...o.leave, { id: newId(), person: lv.person, from: lv.from, to, reason: lv.reason }] }));
    setLv({ ...lv, from: '', to: '' });
    toast(`Added ${lv.reason.toLowerCase()} for ${lv.person}. The planner no longer offers them on those days.`);
  };
  const myLeave = (planner && everyone ? S.people : [user.name]).flatMap((p) => leaveOf(p, ops.leave).map((l) => ({ ...l, person: p, own: 'id' in l })));

  const tabs: [Tab, string, number?][] = [['calendar', 'Calendar'], ['due', 'Due and overdue', due.filter((d) => d.overdue).length], ...(planner && shared ? [['proposals', 'Proposed dates', proposals.length] as [Tab, string, number]] : []), ...(shared ? [['availability', planner && everyone ? 'Leave and training' : 'My availability'] as [Tab, string]] : [])];

  return (
    <>
      <PageHead icon="calendar" title="Planning overview" sub={`${everyone ? 'Everyone\'s' : 'Your'} ${S.audits.toLowerCase()}${shared ? ' and leave' : ''} by day, and the ${S.units.toLowerCase()} that are due. ${planner
        ? `Plan from a due ${S.unit.toLowerCase()}${shared && everyone ? `, or from a date ${scheme === 'inland' ? 'an inspector' : 'a surveyor'} proposed` : ''}.`
        : shared ? 'Propose a date; the certification team confirms it when they plan.' : 'The certification team plans them.'}`}>
        {planner ? <Link className="btn primary" href={routes.newAudit(scheme)}>Plan {S.audit.toLowerCase()}</Link> : null}
      </PageHead>
      {remote ? <p className="notice small">Leave, training and proposed dates are kept in this browser for now. Colleagues see them once the Green Award service stores them; planned {S.audits.toLowerCase()} are shared already.</p> : null}
      <section className="card" style={{ padding: '12px 16px', marginBottom: 12, display: 'grid', gap: 8 }} aria-label="Who is available">
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <h2 style={{ margin: 0 }}>Who is available on</h2>
          <input type="date" className="input" aria-label="Day" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} style={{ width: 160 }} />
          <span className="small muted">{free.filter((d) => d.available).length} of {free.length} free</span>
        </div>
        <div className="chips">
          {free.map((d) => <span key={d.name} className={`pill status ${d.available ? 'good' : 'warn'}`} title={d.reason}>{d.name}{d.available ? ' · free' : ` · ${d.reason}`}</span>)}
        </div>
        <p className="small muted" style={{ margin: 0 }}>{everyone ? `Add or change leave and training under "Leave and training". ${S.person}s update their own under "My availability".` : 'Update your own leave and training under "My availability"; the planner then only offers you on days you are free.'}</p>
      </section>
      <div className="toolbar">
        <div className="seg" role="tablist" aria-label="Planning view">
          {tabs.map(([id, label, n]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{label}{n ? ` (${n})` : ''}</button>)}
        </div>
      </div>

      {tab === 'calendar' ? (
        <div className="card cal-card">
          <div className="card-h" style={{ padding: '12px 16px' }}>
            <div><h2>{monthName}</h2><p className="small muted">{scheme === 'inland' ? 'I initial · IN interim · RI re-inspection' : 'O office audit · I initial · A1/A2 annual · IM intermediate · R renewal'}{shared ? ' · L leave · T training · ? proposed date' : ''}</p></div>
            <div className="chips"><button className="btn sm" onClick={() => shift(-1)}>Previous</button><button className="btn sm" onClick={() => setMonth(TODAY.slice(0, 7))}>This month</button><button className="btn sm" onClick={() => shift(1)}>Next</button></div>
          </div>
          <div className="tablewrap cal-wrap" style={{ border: 0, borderRadius: 0 }}>
            <table className="cal">
              <thead><tr><th className="who">{S.person}</th>{dates.map((d) => {
                const wd = new Date(`${d}T00:00:00Z`).getUTCDay();
                return <th key={d} className={`${wd === 0 || wd === 6 ? 'we' : ''}${d === TODAY ? ' today' : ''}`}>{Number(d.slice(8))}</th>;
              })}</tr></thead>
              <tbody>
                {people.map((p) => (
                  <tr key={p}><th className="who">{p}{p === user.name ? <span className="small muted"> (you)</span> : null}</th>{dates.map((d) => {
                    const wd = new Date(`${d}T00:00:00Z`).getUTCDay();
                    return <td key={d} className={`${wd === 0 || wd === 6 ? 'we' : ''}${d === TODAY ? ' today' : ''}`}>{cell(p, d)}</td>;
                  })}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {tab === 'due' ? (
        <div className="tablewrap">
          <table>
            <thead><tr><th>{S.unit}</th><th>Port</th><th>Type</th><th>Due</th><th>Certificate issued</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {due.map((r) => {
                const mine = r.proposals.find((p) => p.by === user.name);
                return (
                  <tr key={r.vessel.id}>
                    <td><div style={{ fontWeight: 600 }}>{r.vessel.name}</div><div className="small muted">{r.vessel.company}</div></td>
                    <td className="small">{r.port}</td>
                    <td><span className="tag mono" title={r.kind}>{r.code}</span><div className="small muted">{r.kind}</div></td>
                    <td className="num small nowrap">{fmtDate(r.due)}<div className="small muted">window {fmtDate(r.windowFrom).slice(0, 6)} – {fmtDate(r.windowTo)}</div></td>
                    <td className="small num nowrap">{fmtDate(r.last)}</td>
                    <td>{r.planned
                      ? <span className="pill status good">Planned {fmtDate(r.planned.date)} · {r.planned.person}</span>
                      : r.overdue ? <span className="pill status bad">Overdue</span>
                      : r.due < TODAY ? <span className="pill status warn">Window closes {relDays(r.windowTo)}</span>
                      : r.proposals.length ? <span className="pill status brand">{r.proposals.length} date{r.proposals.length > 1 ? 's' : ''} proposed</span>
                      : <span className={`pill status ${daysFrom(r.due) <= 30 ? 'warn' : 'neutral'}`}>Due</span>}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {r.planned ? <Link className="btn sm ghost" href={routes.brief(scheme, r.planned.id)}>{briefName(S, r.planned)}</Link>
                        : planner ? <Link className="btn sm" href={planHref(r.vessel.id, r.proposals[0]?.date, r.proposals[0]?.by, r.proposals[0]?.id)}>Plan</Link>
                        : !shared ? <span className="small muted">Not planned yet</span>
                        : mine ? <span className="small muted">You proposed {fmtDate(mine.date)}</span>
                        : <span className="chips" style={{ flexWrap: 'nowrap' }}><input type="date" className="input" aria-label={`Proposed date for ${r.vessel.name}`} style={{ width: 150, padding: '4px 8px' }} min={TODAY} value={propose[r.vessel.id] ?? ''} onChange={(e) => setPropose((p) => ({ ...p, [r.vessel.id]: e.target.value }))} /><button className="btn sm" disabled={!propose[r.vessel.id]} onClick={() => sendProposal(r.vessel.id)}>Propose</button></span>}
                    </td>
                  </tr>
                );
              })}
              {!due.length ? <tr><td colSpan={7} className="empty">Nothing due in the next six months.</td></tr> : null}
            </tbody>
          </table>
        </div>
      ) : null}

      {tab === 'proposals' ? (
        <div className="tablewrap">
          <table>
            <thead><tr><th>{S.unit}</th><th>Proposed date</th><th>By</th><th>Available that day</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {proposals.map((p) => {
                const v = S.vessels.find((x) => x.id === p.vesselId)!;
                const off = leaveOf(p.by, ops.leave).find((l) => p.date >= l.from && p.date <= l.to);
                const booked = sd.audits.find((a) => a.person === p.by && a.date === p.date);
                return (
                  <tr key={p.id}>
                    <td><b>{v.name}</b><div className="small muted">{v.company}</div></td>
                    <td className="num">{fmtDate(p.date)}</td>
                    <td>{p.by}</td>
                    <td>{off ? <span className="pill status warn">{off.reason}</span> : booked ? <span className="pill status warn">Booked on {booked.ref}</span> : <span className="pill status good">Yes</span>}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <Link className="btn sm primary" href={planHref(v.id, p.date, p.by, p.id)}>Plan</Link>{' '}
                      <button className="btn sm ghost" onClick={() => { save((o) => ({ ...o, proposals: o.proposals.filter((x) => x.id !== p.id) })); toast('Proposal dismissed.'); }}>Dismiss</button>
                    </td>
                  </tr>
                );
              })}
              {!proposals.length ? <tr><td colSpan={5} className="empty">No proposed dates. {S.person}s propose dates from the due list.</td></tr> : null}
            </tbody>
          </table>
        </div>
      ) : null}

      {tab === 'availability' ? (
        <div className="grid2">
          <div className="tablewrap">
            <table>
              <thead><tr>{planner && everyone ? <th>{S.person}</th> : null}<th>From</th><th>To</th><th>Reason</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {myLeave.sort((a, b) => a.from.localeCompare(b.from)).map((l, i) => (
                  <tr key={i}>
                    {planner && everyone ? <td>{l.person}</td> : null}
                    <td className="num">{fmtDate(l.from)}</td><td className="num">{fmtDate(l.to)}</td>
                    <td><span className={`pill ${l.reason === 'Training' ? 'brand' : 'neutral'}`}>{l.reason}</span></td>
                    <td>{l.own ? <button className="btn sm ghost" onClick={() => save((o) => ({ ...o, leave: o.leave.filter((x) => !('id' in l) || x.id !== (l as { id: string }).id) }))}>Remove</button> : null}</td>
                  </tr>
                ))}
                {!myLeave.length ? <tr><td colSpan={5} className="empty">No leave or training planned.</td></tr> : null}
              </tbody>
            </table>
          </div>
          <div className="card pad" style={{ display: 'grid', gap: 10, alignContent: 'start' }}>
            <h2>Add leave or training</h2>
            <p className="small muted">The planner only offers people who are free on the chosen date.</p>
            {planner && everyone ? <div className="field"><label htmlFor="lv-p">{S.person}</label><select id="lv-p" className="input" value={lv.person} onChange={(e) => setLv({ ...lv, person: e.target.value })}>{S.people.map((p) => <option key={p}>{p}</option>)}</select></div> : null}
            <div className="field"><label htmlFor="lv-f">From</label><input id="lv-f" type="date" className="input" value={lv.from} onChange={(e) => setLv({ ...lv, from: e.target.value })} /></div>
            <div className="field"><label htmlFor="lv-t">To</label><input id="lv-t" type="date" className="input" value={lv.to} min={lv.from} onChange={(e) => setLv({ ...lv, to: e.target.value })} /></div>
            <div className="field"><label htmlFor="lv-r">Reason</label><select id="lv-r" className="input" value={lv.reason} onChange={(e) => setLv({ ...lv, reason: e.target.value })}><option>Leave</option><option>Training</option><option>Other work</option></select></div>
            <button className="btn primary" disabled={!lv.from} onClick={addLeave}>Add</button>
          </div>
        </div>
      ) : null}
    </>
  );
}
