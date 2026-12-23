/**
 * Filters for the ships that are due for a survey or inspection (operations.ts dueList): when it is due
 * (overdue, this month, next month, the next few months) and which survey type is due. Shared by the
 * dashboard card and the Due and overdue page.
 */
import type { SchemeKey } from '@gaf/checklist-schema';
import { fmtDate, relDays, TODAY } from './format';
import { addDays, daysFrom, type DueRow } from './operations';

export type DueWhen = 'all' | 'overdue' | 'window' | 'this-month' | 'next-month' | '3m' | '6m' | '12m';
export const DUE_WHEN: { id: DueWhen; label: string }[] = [
  { id: 'all', label: 'Overdue and next 12 months' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'window', label: 'Window open now' },
  { id: 'this-month', label: 'Due this month' },
  { id: 'next-month', label: 'Due next month' },
  { id: '3m', label: 'Due in the next 3 months' },
  { id: '6m', label: 'Due in the next 6 months' },
  { id: '12m', label: 'Due in the next 12 months' },
];

/** Survey types in the order of the certification cycle, as coded in dueList. */
export const DUE_TYPES: Record<SchemeKey, { code: string; label: string }[]> = {
  sea: [
    { code: 'I', label: 'Initial survey' }, { code: 'A1', label: 'Annual survey 1' }, { code: 'A2', label: 'Annual survey 2' },
    { code: 'IM', label: 'Intermediate survey' }, { code: 'R', label: 'Renewal survey' },
  ],
  inland: [{ code: 'I', label: 'Initial inspection' }, { code: 'RI', label: 'Re-inspection' }],
};

export type DueState = 'Overdue' | 'Due' | 'Proposed' | 'Planned';
/** The statuses in the order they are shown. Inland does not work with proposed dates, and starts from what is due. */
export const DUE_STATES: Record<SchemeKey, DueState[]> = { sea: ['Overdue', 'Due', 'Proposed', 'Planned'], inland: ['Due', 'Overdue', 'Planned'] };
export const DUE_TONE: Record<DueState, string> = { Overdue: 'bad', Due: 'neutral', Proposed: 'brand', Planned: 'good' };
export const dueState = (r: DueRow): DueState => (r.planned ? 'Planned' : r.overdue ? 'Overdue' : r.proposals.length ? 'Proposed' : 'Due');

/** Inland: regular inland vessels, river cruise vessels or river cruise terminals. */
export type VesselKind = 'inland' | 'cruise' | 'terminal';
export const VESSEL_KINDS: { id: VesselKind; label: string }[] = [{ id: 'inland', label: 'Inland vessels' }, { id: 'cruise', label: 'River cruise vessels' }, { id: 'terminal', label: 'River cruise terminals' }];
export const kindOf = (type: string): VesselKind => (type === 'cruise' || type === 'terminal' ? type : 'inland');

const monthOf = (n: number) => {
  const d = new Date(`${TODAY.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
};

/** Whether a row falls in the chosen time frame. Overdue rows only show under "Any time", "Overdue" and "Window open now". */
export function inWhen(r: DueRow, when: DueWhen): boolean {
  switch (when) {
    case 'all': return true;
    case 'overdue': return r.overdue;
    case 'window': return r.windowFrom <= TODAY && TODAY <= r.windowTo;
    case 'this-month': return !r.overdue && r.due.slice(0, 7) === monthOf(0);
    case 'next-month': return r.due.slice(0, 7) === monthOf(1);
    case '3m': return !r.overdue && r.due <= addDays(TODAY, 91);
    case '6m': return !r.overdue && r.due <= addDays(TODAY, 183);
    case '12m': return !r.overdue && r.due <= addDays(TODAY, 366);
  }
}

/** `when`: one or more time frames, a ship in any of them is shown. Empty means all. */
export interface DueFilter { when: DueWhen[]; type: string; state: 'all' | DueState }

export const filterDue = (rows: DueRow[], f: DueFilter) =>
  rows.filter((r) => (!f.when.length || f.when.some((w) => inWhen(r, w))) && (f.type === 'all' || r.code === f.type) && (f.state === 'all' || dueState(r) === f.state));

/** How far ahead to look for a time frame: a year for "next 12 months" and "any time" on the page, otherwise six months. */
export const horizonFor = (when: DueWhen[], page: boolean) => (when.includes('12m') || (page && !when.length) ? 366 : 184);

/**
 * The status text and tone of one row, with the rules of the Status column on the Due and overdue page, so the dashboard
 * card and the page say the same: planned, overdue, "Window closes in 7 days" once the due date passed, proposed dates,
 * or "Due" (amber within 30 days).
 */
export function dueStatus(r: DueRow): { label: string; tone: string } {
  const st = dueState(r);
  if (r.planned) return { label: `Planned ${fmtDate(r.planned.date)} · ${r.planned.person}`, tone: 'good' };
  if (st === 'Overdue') return { label: 'Overdue', tone: 'bad' };
  if (r.due < TODAY) return { label: `Window closes ${relDays(r.windowTo)}`, tone: 'warn' };
  if (st === 'Proposed') return { label: `${r.proposals.length} date${r.proposals.length > 1 ? 's' : ''} proposed`, tone: DUE_TONE.Proposed };
  return { label: 'Due', tone: daysFrom(r.due) <= 30 ? 'warn' : 'neutral' };
}
