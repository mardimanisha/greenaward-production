'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ApiError } from '@gaf/auth';
import type { Audit, SchemeKey } from '@gaf/checklist-schema';
import { InfoTip } from '@/components/InfoTip';
import { Modal } from '@/components/Modal';
import { attends, can, canOpen } from '@/lib/access';
import { loadCalendar, type CalendarVisit } from '@/lib/api-data';
import { fmtDate, TODAY } from '@/lib/format';
import { usePlatform, useWorkspace } from '@/lib/platform';
import { routes } from '@/lib/routes';
import { atName } from '@/lib/schemes';
import { SAMPLE_WASTE } from '@/lib/ship-waste-sample';

const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (date: string, n: number) => iso(new Date(Date.parse(`${date}T00:00:00Z`) + n * 864e5));
const lastDay = (v: CalendarVisit) => addDays(v.date, Math.max(1, v.days) - 1);
const weekday = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' });
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** The weeks (Monday to Sunday) that show a month. */
function weeksOf(month: string): string[] {
  const first = `${month}-01`;
  const [y, m] = month.split('-').map(Number);
  const start = addDays(first, -((new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7));
  const end = iso(new Date(Date.UTC(y, m, 0)));
  const days: string[] = [];
  for (let d = start; d <= end || days.length % 7; d = addDays(d, 1)) days.push(d);
  return days;
}

/** Everyone's visits in a period. An audit's answers and score are not part of it: a colleague only sees who goes where, and when. */
function useVisits(scheme: SchemeKey, from: string, to: string) {
  const { S, sd, remote } = useWorkspace(scheme);
  const key = `${scheme}|${from}|${to}`;
  const [loaded, setLoaded] = useState<{ key: string; visits: CalendarVisit[] | null; old?: boolean } | null>(null);
  useEffect(() => {
    if (!remote) return;
    let live = true;
    loadCalendar(scheme, from, to)
      .then((visits) => { if (live) setLoaded({ key, visits }); })
      .catch((e: unknown) => { if (live) setLoaded({ key, visits: null, old: e instanceof ApiError && e.status === 404 }); });
    return () => { live = false; };
  }, [remote, scheme, from, to, key]);
  /* The audits this console already holds: all sample audits in the preview; with the API on, those this person may open. */
  const known = useMemo<CalendarVisit[]>(() => [
    ...sd.audits.map((a: Audit & { days?: number }) => {
      const v = S.vessels.find((x) => x.id === a.vesselId);
      return { id: a.id, kind: 'audit' as const, ref: a.ref, vessel: v?.name ?? '', vesselRef: v?.ref ?? '', auditType: a.auditType, person: a.person, team: a.team, date: a.date, days: a.days ?? 1, place: a.place ?? null, status: a.status };
    }),
    ...(remote || scheme !== 'sea' ? [] : (sd.waste ?? SAMPLE_WASTE).filter((w) => w.visitOn && !w.closedOn).map((w) => ({
      id: w.id, kind: 'ship-waste' as const, ref: null, vessel: w.name ?? '', vesselRef: w.imo, auditType: null, person: w.verifier ?? '', date: w.visitOn!, days: 1, place: w.port, status: w.verifiedOn ? 'Visited' : 'Planned',
    }))),
  ], [sd.audits, sd.waste, S.vessels, remote, scheme]);
  const current = loaded?.key === key ? loaded : null;
  /* The API's calendar does not return who else attends yet: add it from the audits this console holds. */
  const extra = new Map(known.map((k) => [k.id, k]));
  const withTeam = (list: CalendarVisit[]) => list.map((v) => (extra.get(v.id)?.team ? { ...v, team: extra.get(v.id)!.team } : v));
  return {
    visits: withTeam(remote && current?.visits ? current.visits : known).filter((v) => v.date <= to && lastDay(v) >= from),
    loading: remote && !current,
    /** Colleagues' visits are missing. */
    partial: remote && !!current && !current.visits ? (current.old ? 'old' as const : 'failed' as const) : null,
  };
}

/**
 * The shared calendar: every surveyor, inspector and auditor sees who attends which ship, and when.
 * `date` marks a day and opens its month, and `today` is the real date (used while planning; the sample data has its own).
 */
export function SharedCalendar({ scheme, date, today = TODAY }: { scheme: SchemeKey; date?: string; today?: string }) {
  const { S, user } = useWorkspace(scheme);
  const { data } = usePlatform();
  const [month, setMonth] = useState((date || today).slice(0, 7));
  const [seen, setSeen] = useState(date);
  if (seen !== date) { setSeen(date); if (date) setMonth(date.slice(0, 7)); }
  const [who, setWho] = useState('');
  const [open, setOpen] = useState<CalendarVisit | null>(null);
  /* Month: the weeks of one month. Year: the twelve months with what is planned in each, to look further ahead. */
  const [view, setView] = useState<'month' | 'year'>('month');
  const days = useMemo(() => weeksOf(month), [month]);
  const year = month.slice(0, 4);
  const { visits, loading, partial } = useVisits(scheme, view === 'year' ? `${year}-01-01` : days[0], view === 'year' ? `${year}-12-31` : days[days.length - 1]);
  const shown = visits.filter((v) => !who || attends(v, who));
  const people = [...new Set([...S.people, ...visits.map((v) => v.person)])].filter(Boolean).sort((a, b) => a.localeCompare(b));
  const [y, m] = month.split('-').map(Number);
  const title = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const shift = (n: number) => setMonth(iso(new Date(Date.UTC(y, m - 1 + (view === 'year' ? 12 * n : n), 1))).slice(0, 7));
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
  const kindOf = (v: CalendarVisit) => (v.kind === 'ship-waste' ? 'Ship waste verification' : atName(S, v.auditType ?? ''));
  const person = (v: CalendarVisit) => (v.person ? [v.person, ...(v.team ?? [])].join(' + ') : 'Nobody assigned yet');
  const inMonth = shown.some((v) => v.date.slice(0, 7) <= month && lastDay(v).slice(0, 7) >= month);
  /* A colleague's audit cannot be opened: only its place in the calendar is shared. */
  const link = (v: CalendarVisit) => (v.kind === 'ship-waste' ? (canOpen(user, 'shipwaste') ? { href: routes.shipWaste(scheme, v.vesselRef), label: 'Open in Ship waste module' } : null)
    : (can(user, 'audits.viewAll') || (can(user, 'audits.fillOwn') && attends(v, user.name))) && data[scheme].audits.some((a) => a.id === v.id) ? { href: routes.auditSheet(scheme, v.id), label: `Open ${S.audit.toLowerCase()}` } : null);
  const to = open ? link(open) : null;

  return (
    <section className="card sc" aria-label="Shared calendar">
      <div className="card-h sc-head">
        <div><h2 aria-live="polite" className="ph-title">{view === 'year' ? year : title} <InfoTip label="About the shared calendar">Who attends which {S.unit.toLowerCase()}. Everyone who does {S.audits.toLowerCase()} sees this calendar.</InfoTip></h2></div>
        <div className="sc-tools">
          <select className="input" aria-label={`Show ${S.person.toLowerCase()}`} value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">Everyone</option>{people.map((p) => <option key={p} value={p}>{p}{p === user.name ? ' (you)' : ''}</option>)}
          </select>
          <div className="seg" role="group" aria-label="Calendar view">
            <button type="button" className={view === 'month' ? 'on' : ''} aria-pressed={view === 'month'} onClick={() => setView('month')}>Month</button>
            <button type="button" className={view === 'year' ? 'on' : ''} aria-pressed={view === 'year'} onClick={() => setView('year')}>Months</button>
          </div>
          <input type="month" className="input" aria-label="Go to month" value={month} onChange={(e) => { if (e.target.value) setMonth(e.target.value); }} style={{ width: 150 }} />
          <button type="button" className="btn sm" onClick={() => shift(-1)}>Previous</button>
          <button type="button" className="btn sm" onClick={() => setMonth(today.slice(0, 7))}>{view === 'year' ? 'This year' : 'This month'}</button>
          <button type="button" className="btn sm" onClick={() => shift(1)}>Next</button>
        </div>
      </div>
      {partial ? <p className="notice small sc-note">{partial === 'old'
        ? `Colleagues' ${S.audits.toLowerCase()} are not in this calendar yet. You see the ones you can open.`
        : `Colleagues' ${S.audits.toLowerCase()} could not be loaded. You see the ones already on this device. Check the connection and reload the page.`}</p> : null}
      {view === 'year' ? (
        <div className="sc-year" aria-busy={loading}>
          {months.map((mm) => {
            const list = shown.filter((v) => v.date.slice(0, 7) <= mm && lastDay(v).slice(0, 7) >= mm).sort((a, b) => a.date.localeCompare(b.date));
            const mine = list.filter((v) => attends(v, user.name)).length;
            const name = new Date(`${mm}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' });
            return (
              <button type="button" key={mm} className={`sc-month${mm === today.slice(0, 7) ? ' now' : ''}`} onClick={() => { setMonth(mm); setView('month'); }} aria-label={`${name} ${year}: ${list.length} planned. Open the month.`}>
                <span className="small muted">{name}</span>
                <b className="num">{list.length}</b>
                <span className="small muted">{list.length ? `${S.audits.toLowerCase()} and visits${mine ? ` · ${mine} yours` : ''}` : 'Nothing planned'}</span>
                {list.slice(0, 3).map((v) => <span key={v.id} className="small" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{Number(v.date.slice(8))} · {v.vessel}</span>)}
                {list.length > 3 ? <span className="small muted">+{list.length - 3} more</span> : null}
              </button>
            );
          })}
        </div>
      ) : <>
      <div className="sc-week" aria-hidden="true">{WEEK.map((d) => <span key={d}>{d}</span>)}</div>
      <ol className="sc-grid" aria-busy={loading}>
        {days.map((d) => {
          const list = shown.filter((v) => v.date <= d && lastDay(v) >= d).sort((a, b) => person(a).localeCompare(person(b)));
          return (
            <li key={d} className={`sc-day${d.slice(0, 7) === month ? '' : ' out'}${d === today ? ' today' : ''}${d === date ? ' picked' : ''}${list.length ? '' : ' none'}`}>
              <span className="sc-date"><span className="sc-wd">{weekday(d)} </span>{Number(d.slice(8))}{d === today ? <span className="sc-today"> Today</span> : null}</span>
              {list.map((v) => (
                <button type="button" key={v.id} className={`sc-v${attends(v, user.name) ? ' me' : ''}${['Submitted', 'Approved', 'Visited'].includes(v.status) ? ' done' : ''}`} onClick={() => setOpen(v)}
                  aria-label={`${person(v)}, ${v.vessel}, ${kindOf(v)}, ${fmtDate(v.date)}`}>
                  <b>{v.vessel}</b><span>{person(v)}</span>
                </button>
              ))}
            </li>
          );
        })}
      </ol>
      </>}
      <p className="small muted sc-foot">{loading ? 'Loading colleagues’ visits…' : view === 'month' && !inMonth ? `Nothing planned in ${title}${who ? ` for ${who}` : ''}.` : <><i className="sc-key me" />Yours <i className="sc-key" />Colleagues <i className="sc-key done" />Visit done</>}</p>
      {open ? (
        <Modal title={open.vessel} onClose={() => setOpen(null)} actions={to ? <Link className="btn primary" href={to.href}>{to.label}</Link> : null}>
          <div className="kv"><span className="muted">{open.kind === 'ship-waste' || open.auditType !== 'office' ? S.person : 'Auditor'}</span><b>{person(open)}</b></div>
          <div className="kv"><span className="muted">{S.audit} type</span><span>{kindOf(open)}</span></div>
          <div className="kv"><span className="muted">Date</span><span>{fmtDate(open.date)}{open.days > 1 ? ` – ${fmtDate(lastDay(open))}` : ''}</span></div>
          <div className="kv"><span className="muted">Place</span><span>{open.place || '–'}</span></div>
          <div className="kv"><span className="muted">{S.idLabel}</span><span className="mono">{open.vesselRef}</span></div>
          <div className="kv"><span className="muted">Status</span><span>{open.status === 'Submitted' ? 'Submitted for review' : open.status}</span></div>
          {to ? null : <p className="hint">Only {person(open)} and the certification team can open this {S.audit.toLowerCase()}.</p>}
        </Modal>
      ) : null}
    </section>
  );
}
