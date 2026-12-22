/**
 * Checklists and their versions: a published version is never changed, a change makes the next version. The versions of
 * one checklist share a key (`family`), so its history can be shown and it is deleted as one.
 */
import { makeIndex, questionIn, type BankIndex, type Checklist, type Question, type SchemeKey } from '@gaf/checklist-schema';
import { limitsFor } from '@gaf/scoring-engine';
import { assignFrom, checklistOn, matrixToday, upcoming } from './assignments';
import { TODAY } from './format';
import type { SchemeData } from './seed';

export const familyOf = (c: Checklist) => c.key ?? c.id;

export interface Family {
  key: string;
  /** Newest first. */
  versions: Checklist[];
  latest: Checklist;
  /** Deleted: every version is out of use. */
  removed: boolean;
}

const newestFirst = (a: Checklist, b: Checklist) => b.published.localeCompare(a.published) || b.version.localeCompare(a.version, 'en', { numeric: true });

export function families(list: Checklist[]): Family[] {
  const m = new Map<string, Checklist[]>();
  for (const c of list) m.set(familyOf(c), [...(m.get(familyOf(c)) ?? []), c]);
  return [...m].map(([key, all]) => {
    const versions = [...all].sort(newestFirst);
    return { key, versions, latest: versions.find((c) => !c.removed) ?? versions[0], removed: versions.every((c) => !!c.removed) };
  });
}

/** One higher than the last version of this checklist, also one that has not started yet: 2026.1, 2026.2 … */
export function nextVersion(list: Checklist[], key?: string): string {
  const year = TODAY.slice(0, 4);
  const used = list.filter((c) => key && familyOf(c) === key).map((c) => /^(\d{4})\.(\d+)$/.exec(c.version)).filter((m) => m?.[1] === year).map((m) => Number(m![2]));
  return `${year}.${1 + Math.max(0, ...used)}`;
}

export function nextId(list: Checklist[], scheme: SchemeKey): string {
  const prefix = scheme === 'sea' ? 'CLS' : 'CLI';
  let n = list.length + 1;
  const id = () => `${prefix}${String(n).padStart(2, '0')}`;
  while (list.some((c) => c.id === id())) n++;
  return id();
}

export const questionsOf = (ix: BankIndex, c: Checklist): Question[] => c.items.map((id) => questionIn(ix, c, id)).filter((q): q is Question => !!q);

export interface VersionChanges { added: Question[]; removed: Question[]; reworded: { before: Question; after: Question }[]; moved: boolean }

/** What a version changed compared with the one before it. */
export function versionChanges(ix: BankIndex, before: Checklist, after: Checklist): VersionChanges {
  const a = new Set(before.items), b = new Set(after.items);
  const get = (c: Checklist, id: string) => questionIn(ix, c, id);
  const known = (q: Question | undefined): q is Question => !!q;
  const kept = after.items.filter((id) => a.has(id));
  const words = (q: Question) => JSON.stringify([q.text, q.points ?? null, q.guidance ?? '', q.interpretation ?? '', q.ship, q.interview ?? [], q.tags ?? [], q.subElement ?? '']);
  return {
    added: after.items.filter((id) => !a.has(id)).map((id) => get(after, id)).filter(known),
    removed: before.items.filter((id) => !b.has(id)).map((id) => get(before, id)).filter(known),
    reworded: kept.flatMap((id) => { const x = get(before, id), y = get(after, id); return x && y && x !== y && words(x) !== words(y) ? [{ before: x, after: y }] : []; }),
    moved: before.items.filter((id) => b.has(id)).some((id, i) => id !== kept[i]),
  };
}

/* ---------- editing a question that checklists use ---------- */

/** Which checklists take over an edited question, and from which date. */
export interface QuestionUpdate { families: string[]; from: string }
/** A version that has to take over the question: a new version from `at`, or itself when it has not been used yet. */
interface Job { base: Checklist; at: string; keys: string[]; inPlace: boolean }

function jobsFor(sd: SchemeData, qid: string, plan: QuestionUpdate): Job[] {
  const jobs = new Map<string, Job>();
  const keys = new Set([...Object.keys(sd.assignments), ...(sd.scheduled ?? []).map((s) => s.key)]);
  for (const key of keys) {
    const line = [{ id: checklistOn(sd, key, plan.from), at: plan.from }, ...upcoming(sd, key, plan.from).map((u) => ({ id: u.checklistId as string | null, at: u.from }))];
    for (const { id, at } of line) {
      const base = sd.checklists.find((c) => c.id === id);
      if (!base || !base.items.includes(qid) || !plan.families.includes(familyOf(base))) continue;
      const k = `${base.id}|${at}`;
      const job = jobs.get(k) ?? { base, at, keys: [], inPlace: base.startsOn === at && !sd.audits.some((a) => a.checklistId === base.id) };
      job.keys.push(key);
      jobs.set(k, job);
    }
  }
  return [...jobs.values()];
}

/** The checklists that use a question now, or will from a later date. */
export function checklistsUsing(sd: SchemeData, qid: string): Family[] {
  const live = new Set([...Object.values(sd.assignments), ...(sd.scheduled ?? []).filter((s) => s.from > TODAY).map((s) => s.checklistId)]);
  return families(sd.checklists).filter((f) => f.versions.some((c) => live.has(c.id) && c.items.includes(qid)));
}

/**
 * Saves an edited question. Versions already published keep the wording they had. With a plan, the chosen checklists get
 * a new version with the new wording from the plan's date; several edits for the same date end up in the same new version.
 */
export function applyQuestionEdit(scheme: SchemeKey, sd: SchemeData, next: Question, plan: QuestionUpdate | null, by: string): { sd: SchemeData; made: { list: Checklist; at: string }[] } {
  const before = sd.questions.find((q) => q.id === next.id);
  if (!before) return { sd, made: [] };
  const old: Question = { ...before, history: undefined };
  const questions = sd.questions.map((q) => (q.id === next.id ? next : q));
  const limits = (items: string[], was?: Checklist['was']) => limitsFor(makeIndex({ questions: questions.map((q) => was?.[q.id] ?? q), elements: sd.elements }), items);
  const without = (was: Checklist['was']) => { const rest = { ...was }; delete rest[next.id]; return Object.keys(rest).length ? rest : undefined; };
  const jobs = plan ? jobsFor(sd, next.id, plan) : [];
  const updated = new Set(jobs.filter((j) => j.inPlace).map((j) => j.base.id));
  let out: SchemeData = {
    ...sd, questions,
    checklists: sd.checklists.map((c) => {
      if (!c.items.includes(next.id)) return c;
      if (updated.has(c.id)) { const was = without(c.was); return { ...c, was, limits: limits(c.items, was) }; }
      return c.was?.[next.id] ? c : { ...c, was: { ...c.was, [next.id]: old } };
    }),
  };
  const made: { list: Checklist; at: string }[] = jobs.filter((j) => j.inPlace).map((j) => ({ list: j.base, at: j.at }));
  for (const j of jobs.filter((x) => !x.inPlace)) {
    const was = without(j.base.was);
    const list: Checklist = {
      ...j.base, id: nextId(out.checklists, scheme), key: familyOf(j.base), version: nextVersion(out.checklists, familyOf(j.base)), published: TODAY,
      from: j.base.id, startsOn: j.at, by, source: undefined, was, limits: limits(j.base.items, was),
    };
    out = { ...assignFrom(out, j.keys, list.id, j.at), checklists: [...out.checklists, list] };
    made.push({ list, at: j.at });
  }
  return { sd: out, made };
}

/** Deletes a checklist: it leaves the matrix and can no longer be chosen. Audits planned with it and its history stay. */
export function removeFamily(sd: SchemeData, key: string, by: string): SchemeData {
  const now = matrixToday(sd);
  const ids = new Set(now.checklists.filter((c) => familyOf(c) === key).map((c) => c.id));
  const emptied = new Set(Object.entries(now.assignments).filter(([, id]) => id && ids.has(id)).map(([k]) => k));
  return {
    ...now,
    assignments: Object.fromEntries(Object.entries(now.assignments).map(([k, id]) => [k, emptied.has(k) ? null : id])),
    scheduled: now.scheduled?.filter((s) => !ids.has(s.checklistId) && !(emptied.has(s.key) && s.from <= TODAY)),
    checklists: now.checklists.map((c) => (ids.has(c.id) && !c.removed ? { ...c, removed: { on: TODAY, by } } : c)),
  };
}

/* ---------- versions of a matrix cell ---------- */

/** current: used now · upcoming: takes over on `from` · retired: an older version · other: a newer version not used here. */
export type VersionState = 'current' | 'upcoming' | 'retired' | 'other';
export interface CellVersion { list: Checklist; state: VersionState; from?: string }

/** The versions a matrix cell knows: the one in use, the ones scheduled for it and the other versions of the same checklist. */
export function cellVersions(sd: SchemeData, key: string): CellVersion[] {
  const current = sd.checklists.find((c) => c.id === sd.assignments[key]);
  const up = upcoming(sd, key).flatMap((u) => { const list = sd.checklists.find((c) => c.id === u.checklistId); return list ? [{ list, state: 'upcoming' as const, from: u.from }] : []; });
  const seen = new Set([current?.id, ...up.map((u) => u.list.id)]);
  const rest = current ? sd.checklists.filter((c) => familyOf(c) === familyOf(current) && !seen.has(c.id) && !c.removed).sort(newestFirst) : [];
  const newer = rest.filter((c) => newestFirst(c, current!) < 0).map((list) => ({ list, state: 'other' as const }));
  const older = rest.filter((c) => newestFirst(c, current!) > 0).map((list) => ({ list, state: 'retired' as const }));
  return [...(current ? [{ list: current, state: 'current' as const }] : []), ...up, ...newer, ...older];
}

/* ---------- order ---------- */

/** The given order, with every other question put behind its neighbour from the question bank (same element first). */
export function fullOrder(order: string[], bank: Question[]): string[] {
  const has = new Set(order);
  const known = new Set(bank.map((q) => q.id));
  const out = order.filter((id) => known.has(id));
  bank.forEach((q, i) => {
    if (has.has(q.id)) return;
    let p = i - 1;
    while (p >= 0 && !(bank[p].element === q.element && bank[p].type === q.type && bank[p].scope === q.scope)) p--;
    const prev = bank[p >= 0 ? p : i - 1]?.id;
    out.splice(prev ? out.indexOf(prev) + 1 : 0, 0, q.id);
    has.add(q.id);
  });
  return out;
}

/** Puts one group of questions directly before another, in the places the two had. */
export function putBefore(order: string[], first: string[], second: string[]): string[] {
  const both = new Set([...first, ...second]);
  const next = [...first, ...second];
  let i = 0;
  return order.map((id) => (both.has(id) ? next[i++] : id));
}
