'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Audit, SchemeKey } from '@gaf/checklist-schema';
import { Person } from '@/components/Person';
import { attends, can } from '@/lib/access';
import type { ApiAudit } from '@/lib/api-data';
import { availabilityOn, leaveOf } from '@/lib/availability';
import { fmtDate, statusLabel, statusTone, TODAY } from '@/lib/format';
import { portOf } from '@/lib/operations';
import { useOps } from '@/lib/ops-store';
import { useWorkspace } from '@/lib/platform';
import { routes } from '@/lib/routes';
import { atName, personFor, typeName } from '@/lib/schemes';
import { shipCodes } from '@/lib/ship-code';
import { briefName } from '@/features/operations/reportKinds';
import { RescheduleDialog } from './RescheduleDialog';

/* Audit type → the code staff know from the paper planning, and its colour family (UX spec J1). */
const CODE: Record<string, string> = { office: 'O', initial: 'I', annual1: 'A1', annual2: 'A2', intermediate: 'IM', renewal: 'R', reinsp: 'RI', interim: 'IN' };
const FAMILY: Record<string, string> = { office: 'office', initial: 'initial', annual1: 'annual', annual2: 'annual', intermediate: 'intermediate', renewal: 'renewal', reinsp: 'reinsp', interim: 'interim' };
const LEGEND: Record<string, [string, string]> = {
  office: ['O', 'Office audit'], initial: ['I', 'Initial'], annual: ['A1/A2', 'Annual'], intermediate: ['IM', 'Intermediate'], renewal: ['R', 'Renewal'], interim: ['IN', 'Interim'], reinsp: ['RI', 'Re-inspection'],
};

type Leave = { reason: string; from: string; to: string };
type Proposal = { id: string; vesselId: string; date: string; by: string };
type Item =
  | { kind: 'audit'; audit: Audit }
  | { kind: 'leave'; leave: Leave }
  | { kind: 'proposal'; proposal: Proposal };
type Pop = { key: string; person: string; date: string; item?: Item; list?: Item[]; rect: DOMRect; pinned: boolean; anchor: HTMLElement };

const addDays = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const mondayOf = (d: string) => { const wd = new Date(`${d}T00:00:00Z`).getUTCDay(); return addDays(d, -((wd + 6) % 7)); };

/**
 * The planning calendar (UX spec J1): one row per surveyor, compact chips "I · NAU" (audit type and a three-letter ship
 * code) coloured by audit type, leave and training as grey stripes. Hover, keyboard focus or a tap opens a details card as
 * in Google or Outlook calendar; more than two items on a day collapse to "+N more". Month or week.
 */
export function PlanningCalendar({ scheme, people, proposals, shared }: { scheme: SchemeKey; people: string[]; proposals: Proposal[]; shared: boolean }) {
  const { S, sd, user, update, toast, remote, auditors } = useWorkspace(scheme);
  const { ops } = useOps();
  const planner = can(user, 'audits.plan');
  const [view, setView] = useState<'month' | 'week'>('month');
  const [anchor, setAnchor] = useState(TODAY);
  const [pop, setPop] = useState<Pop | null>(null);
  const [moving, setMoving] = useState<Audit | null>(null);
  /* Hover delay, and the chip whose focus comes back after Escape (it must not open its card again). */
  const hover = useRef<{ timer: number | null; quiet: HTMLElement | null }>({ timer: null, quiet: null });

  const month = anchor.slice(0, 7);
  const [y, m] = month.split('-').map(Number);
  const dates = view === 'week'
    ? Array.from({ length: 7 }, (_, i) => addDays(mondayOf(anchor), i))
    : Array.from({ length: new Date(Date.UTC(y, m, 0)).getUTCDate() }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
  const shift = (n: number) => {
    if (view === 'week') { setAnchor(addDays(mondayOf(anchor), 7 * n)); return; }
    const d = new Date(Date.UTC(y, m - 1 + n, 1)); setAnchor(d.toISOString().slice(0, 10));
  };
  const title = view === 'week'
    ? `${fmtDate(dates[0])} – ${fmtDate(dates[6])}`
    : new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

  const vesselOf = (id: string) => S.vessels.find((v) => v.id === id);
  const itemsOf = (person: string, date: string): Item[] => {
    const out: Item[] = sd.audits.filter((a) => attends(a, person) && a.date === date).map((audit) => ({ kind: 'audit', audit }));
    const l = leaveOf(person, ops.leave).find((x) => date >= x.from && date <= x.to);
    if (l) out.push({ kind: 'leave', leave: l });
    if (shared) proposals.filter((p) => p.by === person && p.date === date).forEach((proposal) => out.push({ kind: 'proposal', proposal }));
    return out;
  };
  /* Ship codes are unique among the ships shown in this month or week. */
  const first = dates[0], last = dates[dates.length - 1];
  const codes = useMemo(() => {
    const ids = new Set([...sd.audits.filter((a) => a.date >= first && a.date <= last).map((a) => a.vesselId), ...proposals.filter((p) => p.date >= first && p.date <= last).map((p) => p.vesselId)]);
    return shipCodes(S.vessels.filter((v) => ids.has(v.id)).map((v) => ({ id: v.id, name: v.name, ref: v.ref })));
  }, [sd.audits, proposals, S.vessels, first, last]);

  /* Families of the workspace's audit types, for the legend. */
  const families = [...new Set(S.auditTypes.map((t) => FAMILY[t.id]).filter(Boolean))];

  const close = (focusBack?: boolean) => { if (focusBack && pop && document.activeElement !== pop.anchor) { hover.current.quiet = pop.anchor; pop.anchor.focus(); } setPop(null); };
  const open = (p: Omit<Pop, 'rect'>, pinned = p.pinned) => {
    if (!pinned && hover.current.quiet === p.anchor) { hover.current.quiet = null; return; }
    if (hover.current.timer) window.clearTimeout(hover.current.timer); setPop({ ...p, pinned, rect: p.anchor.getBoundingClientRect() }); };
  const hoverOpen = (p: Omit<Pop, 'rect' | 'pinned'>) => {
    if (pop?.pinned) return;
    if (hover.current.timer) window.clearTimeout(hover.current.timer);
    hover.current.timer = window.setTimeout(() => open({ ...p, pinned: false }), 180);
  };
  const hoverClose = () => {
    if (hover.current.timer) window.clearTimeout(hover.current.timer);
    hover.current.timer = window.setTimeout(() => setPop((x) => (x && !x.pinned ? null : x)), 220);
  };
  const keep = () => { if (hover.current.timer) window.clearTimeout(hover.current.timer); };

  /* Place the card under the chip, or above it when there is no room; keep it on screen. */
  const place = (el: HTMLDivElement | null) => {
    if (!el || !pop) return;
    const h = el.offsetHeight, w = el.offsetWidth;
    const below = pop.rect.bottom + 6;
    el.style.left = `${Math.max(8, Math.min(pop.rect.left, window.innerWidth - w - 8))}px`;
    el.style.top = `${below + h > window.innerHeight - 8 ? Math.max(8, pop.rect.top - h - 6) : below}px`;
  };
  useEffect(() => {
    if (!pop) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); close(true); } };
    const away = (e: PointerEvent) => { const t = e.target as Node; if (!document.querySelector('.pc-pop')?.contains(t) && !pop.anchor.contains(t)) close(); };
    const scroll = () => close();
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', away);
    window.addEventListener('scroll', scroll, true);
    return () => { document.removeEventListener('keydown', key); document.removeEventListener('pointerdown', away); window.removeEventListener('scroll', scroll, true); };
  });

  const canMove = (a: Audit) => planner && (can(user, 'audits.viewAll') || attends(a, user.name)) && (a.status === 'Planned' || a.status === 'In progress');
  const chipLabel = (it: Item) => {
    if (it.kind === 'audit') { const v = vesselOf(it.audit.vesselId); return `${atName(S, it.audit.auditType)}, ${v?.name ?? ''}, ${fmtDate(it.audit.date)}, ${statusLabel(it.audit.status)}`; }
    if (it.kind === 'leave') return `${it.leave.reason}, ${fmtDate(it.leave.from)} to ${fmtDate(it.leave.to)}`;
    return `Proposed date, ${vesselOf(it.proposal.vesselId)?.name ?? ''}`;
  };
  const chipBody = (it: Item, full = false): ReactNode => {
    if (it.kind === 'audit') {
      const v = vesselOf(it.audit.vesselId);
      return <>
        <span className="cd"><span>{CODE[it.audit.auditType] ?? '•'}</span><span className="sep">{"\u00a0·\u00a0"}</span><span>{codes.get(it.audit.vesselId) ?? '—'}</span></span>
        {full || view === 'week' ? <span className="nm">{v?.name}</span> : null}
      </>;
    }
    if (it.kind === 'leave') return <span>{it.leave.reason === 'Training' ? 'T' : it.leave.reason === 'Other work' ? 'W' : 'L'}{full || view === 'week' ? <span className="nm"> {it.leave.reason}</span> : null}</span>;
    return <><span className="cd"><span>?</span><span className="sep">{"\u00a0·\u00a0"}</span><span>{codes.get(it.proposal.vesselId) ?? '—'}</span></span>{full || view === 'week' ? <span className="nm">{vesselOf(it.proposal.vesselId)?.name}</span> : null}</>;
  };
  const chipClass = (it: Item) => (it.kind === 'audit' ? `pc-chip t-${FAMILY[it.audit.auditType] ?? 'initial'}${it.audit.status === 'Approved' ? ' done' : ''}` : it.kind === 'leave' ? 'pc-chip off' : 'pc-chip prop');

  const details = (it: Item): ReactNode => {
    if (it.kind === 'audit') {
      const a = it.audit;
      const v = vesselOf(a.vesselId);
      const cl = sd.checklists.find((c) => c.id === a.checklistId);
      const answered = Object.values(a.answers).filter((x) => x?.v).length;
      const pct = cl?.items.length ? Math.min(100, Math.round((answered / cl.items.length) * 100)) : null;
      return <>
        <h3 className={`t-${FAMILY[a.auditType] ?? 'initial'}`}><i aria-hidden="true" />{v?.name ?? a.vesselId}</h3>
        <div>{atName(S, a.auditType)} · <span className="mono">{a.ref}</span></div>
        <div className="muted">{fmtDate(a.date)} · {a.place || (a.auditType === 'office' ? "Ship manager's office" : portOf(a.vesselId))}</div>
        <div className="muted">{personFor(S, a.auditType)}: {a.person}{a.team?.length ? ` with ${a.team.join(', ')}` : ''}</div>
        {v ? <div className="muted">{typeName(S, v.type)} · {v.company}</div> : null}
        <div className="pc-pop-actions">
          <span className={`pill status ${statusTone(a.status)}`}>{statusLabel(a.status)}{a.status === 'In progress' && pct != null ? ` · ${pct} %` : ''}</span>
          {canMove(a) ? <button type="button" className="btn sm" onClick={() => { setMoving(a); close(); }}>Reschedule</button> : null}
          <Link className="btn sm primary" href={routes.auditSheet(scheme, a.id)}>Open {S.audit.toLowerCase()}</Link>
        </div>
        <Link className="small" href={routes.brief(scheme, a.id)}>{briefName(S, a)}</Link>
      </>;
    }
    if (it.kind === 'leave') {
      return <>
        <h3 className="off"><i aria-hidden="true" style={{ background: 'var(--line)' }} />{it.leave.reason}</h3>
        <div>{pop?.person}</div>
        <div className="muted">{fmtDate(it.leave.from)}{it.leave.to !== it.leave.from ? ` – ${fmtDate(it.leave.to)}` : ''}</div>
        <div className="muted small">Not offered for {S.audits.toLowerCase()} on these days.</div>
      </>;
    }
    const p = it.proposal, v = vesselOf(p.vesselId);
    return <>
      <h3><i aria-hidden="true" style={{ background: 'var(--surface)', border: '1.5px dashed var(--brand)' }} />{v?.name ?? p.vesselId}</h3>
      <div>Proposed date · {fmtDate(p.date)}</div>
      <div className="muted">Proposed by {p.by}{v ? ` · ${typeName(S, v.type)} · ${v.company}` : ''}</div>
      {planner ? <div className="pc-pop-actions"><Link className="btn sm primary" href={`${routes.newAudit(scheme, p.vesselId)}&date=${p.date}&person=${encodeURIComponent(p.by)}&proposal=${p.id}`}>Plan</Link></div> : null}
    </>;
  };

  const popNode = (p: Pop) => (
    <div ref={place} className="pc-pop" role="dialog" aria-label={p.item ? chipLabel(p.item) : `${p.person}, ${fmtDate(p.date)}`}
      onMouseEnter={keep} onMouseLeave={() => { if (!p.pinned) hoverClose(); }}>
      <button type="button" className="pc-pop-x" aria-label="Close" onClick={() => close(true)}>×</button>
      {p.item ? details(p.item) : (
        <>
          <h3>{p.person} · {fmtDate(p.date)}</h3>
          <div className="pc-day">
            {(p.list ?? []).map((it, i) => (
              <button key={i} type="button" className={chipClass(it)} aria-label={chipLabel(it)} onClick={() => open({ ...p, item: it, list: undefined }, true)}>{chipBody(it, true)}</button>
            ))}
          </div>
        </>
      )}
    </div>
  );

  const ctx: CellCtx = { pop, open, close, hoverOpen, hoverClose, chipBody, chipClass, chipLabel, popNode };
  const cell = (person: string, date: string) => <CalCell items={itemsOf(person, date)} person={person} date={date} ctx={ctx} />;

  return (
    <div className="card cal-card">
      <div className="pc-head">
        <div>
          <h2>{title}</h2>
          <ul className="pc-legend" aria-label="Legend">
            {families.map((f) => <li key={f} className={`t-${f}`}><i aria-hidden="true" /><b>{LEGEND[f]?.[0]}</b> {LEGEND[f]?.[1]}</li>)}
            <li className="off"><i aria-hidden="true" />Leave / training</li>
            {shared ? <li className="prop"><i aria-hidden="true" /><b>?</b> Proposed date</li> : null}
          </ul>
        </div>
        <div className="pc-nav">
          <div className="seg" role="group" aria-label="Calendar view">
            <button type="button" className={view === 'month' ? 'on' : ''} aria-pressed={view === 'month'} onClick={() => setView('month')}>Month</button>
            <button type="button" className={view === 'week' ? 'on' : ''} aria-pressed={view === 'week'} onClick={() => setView('week')}>Week</button>
          </div>
          <button type="button" className="btn sm" aria-label={view === 'week' ? 'Previous week' : 'Previous month'} onClick={() => shift(-1)}>‹</button>
          <button type="button" className="btn sm" onClick={() => setAnchor(TODAY)}>Today</button>
          <button type="button" className="btn sm" aria-label={view === 'week' ? 'Next week' : 'Next month'} onClick={() => shift(1)}>›</button>
        </div>
      </div>
      <div className="tablewrap cal-wrap" style={{ border: 0, borderRadius: 0 }}>
        <table className={`cal pc${view === 'week' ? ' week' : ''}`}>
          <thead><tr><th className="who">{S.person}</th>{dates.map((d) => {
            const wd = new Date(`${d}T00:00:00Z`).getUTCDay();
            return <th key={d} className={`${wd === 0 || wd === 6 ? 'we' : ''}${d === TODAY ? ' today' : ''}`}>
              {view === 'week' ? <span className="wd">{new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' })}</span> : null}{Number(d.slice(8))}
            </th>;
          })}</tr></thead>
          <tbody>
            {people.map((p) => (
              <tr key={p}><th className="who"><Person name={p} label={<>{p}{p === user.name ? <span className="small muted"> (you)</span> : null}</>} /></th>{dates.map((d) => {
                const wd = new Date(`${d}T00:00:00Z`).getUTCDay();
                return <td key={d} className={`${wd === 0 || wd === 6 ? 'we' : ''}${d === TODAY ? ' today' : ''}`}>{cell(p, d)}</td>;
              })}</tr>
            ))}
          </tbody>
        </table>
      </div>
      {moving ? (
        <RescheduleDialog S={S} audit={moving as ApiAudit} onClose={() => setMoving(null)} remote={remote}
          people={can(user, 'audits.viewAll') ? (d) => availabilityOn(S, { ...sd, audits: sd.audits.filter((x) => x.id !== moving.id) }, d, ops.leave).map((x) => ({ ...x, userId: auditors.find((a) => a.name === x.name)?.userId })) : undefined}
          onSaved={(res) => { update((d) => ({ ...d, audits: d.audits.map((a) => (a.id === res.id ? res : a)) })); setMoving(null); toast(`${moving.ref} moved to ${fmtDate(res.date)}.`); }} />
      ) : null}
    </div>
  );
}

interface CellCtx {
  pop: Pop | null;
  open: (p: Omit<Pop, 'rect'>, pinned?: boolean) => void;
  close: (focusBack?: boolean) => void;
  hoverOpen: (p: Omit<Pop, 'rect' | 'pinned'>) => void;
  hoverClose: () => void;
  chipBody: (it: Item, full?: boolean) => ReactNode;
  chipClass: (it: Item) => string;
  chipLabel: (it: Item) => string;
  popNode: (p: Pop) => ReactNode;
}

/* One person's day: up to two chips, then "+N more", which opens the day's list. */
function CalCell({ items, person, date, ctx }: { items: Item[]; person: string; date: string; ctx: CellCtx }) {
  const { pop, open, close, hoverOpen, hoverClose } = ctx;
  if (!items.length) return null;
  const shown = items.length > 2 ? items.slice(0, 2) : items;
  const moreKey = `${person}|${date}|more`;
  return (
    <div className="pc-cell">
      {shown.map((it, i) => {
        const key = `${person}|${date}|${i}`;
        const isOpen = pop?.key === key;
        const base = { key, person, date, item: it };
        return (
          <span key={i} style={{ display: 'contents' }}>
            <button type="button" className={ctx.chipClass(it)} aria-label={ctx.chipLabel(it)} aria-haspopup="dialog" aria-expanded={isOpen}
              onMouseEnter={(e) => hoverOpen({ ...base, anchor: e.currentTarget })} onMouseLeave={hoverClose}
              onFocus={(e) => { if (!pop?.pinned) open({ ...base, anchor: e.currentTarget, pinned: false }); }}
              onClick={(e) => (isOpen && pop?.pinned ? close() : open({ ...base, anchor: e.currentTarget, pinned: true }))}>
              {ctx.chipBody(it)}
            </button>
            {isOpen && pop ? ctx.popNode(pop) : null}
          </span>
        );
      })}
      {items.length > 2 ? <>
        <button type="button" className="pc-more" aria-haspopup="dialog" aria-expanded={pop?.key === moreKey} aria-label={`${items.length - 2} more on ${fmtDate(date)} for ${person}`}
          onClick={(e) => (pop?.key === moreKey ? close() : open({ key: moreKey, person, date, list: items, anchor: e.currentTarget, pinned: true }))}>+{items.length - 2} more</button>
        {pop?.key === moreKey ? ctx.popNode(pop) : null}
      </> : null}
    </div>
  );
}
