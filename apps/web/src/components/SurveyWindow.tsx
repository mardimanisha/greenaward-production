'use client';

import type { SchemeKey } from '@gaf/checklist-schema';
import { fmtDate } from '@/lib/format';
import { InfoTip } from './InfoTip';

const DAY = 864e5;
const at = (d: string) => Date.parse(`${d}T00:00:00Z`);

export type WindowState = 'before' | 'open' | 'closed';

/** Where a date stands against a survey window: before it opens, inside it, or after it closed, with the days. */
export function windowOf(from: string, to: string, on: string, planned = false): { state: WindowState; days: number; label: string; tone: string } {
  const d = (n: number) => `${n} day${n === 1 ? '' : 's'}`;
  if (planned) {
    if (on < from) return { state: 'before', days: 0, label: `Planned ${d(Math.round((at(from) - at(on)) / DAY))} before the window opens`, tone: 'warn' };
    if (on > to) return { state: 'closed', days: 0, label: `Planned ${d(Math.round((at(on) - at(to)) / DAY))} after the window closed`, tone: 'bad' };
    return { state: 'open', days: 0, label: 'Planned inside the window', tone: 'good' };
  }
  if (on < from) { const n = Math.round((at(from) - at(on)) / DAY); return { state: 'before', days: n, label: `Window opens in ${n} day${n === 1 ? '' : 's'}`, tone: 'neutral' }; }
  if (on > to) { const n = Math.round((at(on) - at(to)) / DAY); return { state: 'closed', days: n, label: `Window closed ${n} day${n === 1 ? '' : 's'} ago`, tone: 'bad' }; }
  const n = Math.round((at(to) - at(on)) / DAY);
  return { state: 'open', days: n, label: n ? `Window open, ${n} day${n === 1 ? '' : 's'} left` : 'Window open, last day', tone: n <= 30 ? 'warn' : 'good' };
}

/**
 * The survey window as a bar, as in the due-overdue report: the window from its first to its last day, the due date
 * as a tick and today (or the planned date) as a marker, with a short line saying where it stands.
 */
export function SurveyWindow({ from, to, due, on, compact, planned }: { from: string; to: string; due: string; on: string; compact?: boolean; /** `on` is the planned date, not today. */ planned?: boolean }) {
  const w = windowOf(from, to, on, planned);
  /* The bar shows 30 days either side of the window, so a date just outside it still shows. */
  const start = at(from) - 30 * DAY, end = at(to) + 30 * DAY;
  const pct = (d: string) => Math.max(0, Math.min(100, ((at(d) - start) / (end - start)) * 100));
  return (
    <div className="sw" title={`Window ${fmtDate(from)} – ${fmtDate(to)} · due ${fmtDate(due)}`}>
      <div className="sw-bar" aria-hidden="true">
        <span className={`sw-win ${w.tone}`} style={{ left: `${pct(from)}%`, width: `${pct(to) - pct(from)}%` }} />
        <span className="sw-due" style={{ left: `${pct(due)}%` }} />
        <span className={`sw-now ${w.state}`} style={{ left: `${pct(on)}%` }} />
      </div>
      <span className={`small sw-label ${w.tone}`}>{w.label}</span>
      {compact ? null : <span className="small muted">Window {fmtDate(from)} – {fmtDate(to)}</span>}
    </div>
  );
}

/** How the survey window works and how to read the bar, behind an (i) (UX spec S2). */
export function WindowHelp({ scheme }: { scheme: SchemeKey }) {
  return (
    <InfoTip label={`About the ${scheme === 'sea' ? 'survey' : 'inspection'} window`} align="end">
      Window: {scheme === 'sea' ? 'annual and intermediate surveys from 3 months before to 3 months after the due date; initial and renewal surveys in the 3 months up to the due date' : 'the 3 months up to the due date'}.
      The coloured part is the window, the line is the due date and the marker is today (or the planned date).
    </InfoTip>
  );
}

/** Just the window status as a pill ("Window open, 7 days left"), for cards and lists without room for the bar. */
export function WindowPill({ from, to, on, planned }: { from: string; to: string; on: string; planned?: boolean }) {
  const w = windowOf(from, to, on, planned);
  return <span className={`pill status ${w.tone}`} title={`Window ${fmtDate(from)} – ${fmtDate(to)}`}>{w.label}</span>;
}

/** A link to the ship's current position on a public AIS map, by IMO number (or ENI / name for inland vessels). */
export const positionUrl = (ref: string, name?: string) => (/^\d{7}$/.test(ref.trim())
  ? `https://www.marinetraffic.com/en/ais/details/ships/imo:${ref.trim()}`
  : `https://www.marinetraffic.com/en/ais/index/search/all/keyword:${encodeURIComponent(ref.trim() || name || '')}`);
