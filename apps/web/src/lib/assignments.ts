import type { SchemeData } from './seed';
import { TODAY } from './format';

/** A published checklist that takes over a matrix cell on a date. Until then the cell keeps the checklist it has. */
export interface ScheduledChecklist {
  /** `${shipType}|${auditType}` */
  key: string;
  checklistId: string;
  /** First day (yyyy-mm-dd) the checklist is used. */
  from: string;
}

type Matrix = Pick<SchemeData, 'assignments' | 'scheduled'>;

/** The checklist a cell uses on a date: the last one that started by then, otherwise the one assigned by hand or at once. */
export function checklistOn(sd: Matrix, key: string, date: string): string | null {
  const started = (sd.scheduled ?? []).filter((c) => c.key === key && c.from <= date).sort((a, b) => b.from.localeCompare(a.from))[0];
  return started?.checklistId ?? sd.assignments[key] ?? null;
}

/** The new versions still to come for a cell, first one first. */
export const upcoming = (sd: Matrix, key: string, after = TODAY): ScheduledChecklist[] =>
  (sd.scheduled ?? []).filter((c) => c.key === key && c.from > after).sort((a, b) => a.from.localeCompare(b.from));

/** Whether a cell has a checklist, now or later. */
export const inMatrix = (sd: Matrix, key: string) => !!sd.assignments[key] || (sd.scheduled ?? []).some((c) => c.key === key);

/** The matrix as it stands today: versions whose date has come have replaced the old ones. */
export function matrixToday<T extends Matrix>(sd: T): T {
  const started = (sd.scheduled ?? []).filter((c) => c.from <= TODAY);
  if (!started.length) return sd;
  return { ...sd, assignments: { ...sd.assignments, ...Object.fromEntries(started.map((c) => [c.key, checklistOn(sd, c.key, TODAY)])) } };
}

/** Puts a checklist into cells: at once, or from a later date. Later changes planned for the same cells stay. */
export function assignFrom<T extends Matrix>(sd: T, keys: string[], checklistId: string | null, from = TODAY): T {
  if (from > TODAY && checklistId) {
    const others = (sd.scheduled ?? []).filter((c) => !(keys.includes(c.key) && c.from === from));
    return { ...sd, scheduled: [...others, ...keys.map((key) => ({ key, checklistId, from }))] };
  }
  return {
    ...sd,
    assignments: { ...sd.assignments, ...Object.fromEntries(keys.map((k) => [k, checklistId])) },
    // What started before is replaced by this choice.
    scheduled: sd.scheduled?.filter((c) => !(keys.includes(c.key) && c.from <= TODAY)),
  };
}
