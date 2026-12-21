/** Question bank helpers: the change history of a requirement, and the tag and interview lists. */
import type { Element, Question, QuestionChange, Scope, Section } from '@gaf/checklist-schema';
import { shipList, type SchemeConfig } from '@/lib/schemes';
import type { SchemeData } from '@/lib/seed';

export const DEFAULT_TAGS = ['Hardware', 'Documentation', 'Procedure', 'Crew', 'Environment', 'Safety'];

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Every tag that can be picked: the kept list plus any used on a requirement. */
export const tagsOf = (sd: SchemeData): string[] => [...new Set([...(sd.tagList ?? DEFAULT_TAGS), ...sd.questions.flatMap((q) => q.tags ?? [])])];

/** Every crew role (ship) or department (office) that can be interviewed, most used first. */
export function rolesOf(sd: SchemeData, scope: Scope): string[] {
  const n = new Map<string, number>((sd.roleList?.[scope] ?? []).map((r) => [r, 0]));
  for (const r of [...sd.elements.filter((e) => e.scope === scope).flatMap((e) => e.roles ?? []), ...sd.questions.filter((q) => q.scope === scope).flatMap((q) => q.interview ?? [])]) n.set(r, (n.get(r) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).map(([r]) => r);
}

/** Renames an entry (to null: removes it). A name that is already in the list is not listed twice. */
export function replaceIn(list: string[], from: string, to: string | null): string[] {
  const out: string[] = [];
  for (const x of list) {
    const v = x === from ? to : x;
    if (v && !out.some((y) => same(y, v))) out.push(v);
  }
  return out;
}

const FIELDS: { label: string; of: (q: Question, S: SchemeConfig) => string }[] = [
  { label: 'Requirement', of: (q) => q.text },
  { label: 'Question interpretation', of: (q) => q.interpretation ?? '' },
  { label: 'Inspection focus', of: (q) => q.guidance ?? '' },
  { label: 'Points', of: (q) => (q.type === 'ranking' ? String(q.points ?? 0) : '') },
  { label: 'Element', of: (q) => q.subElement ?? '' },
  { label: 'Applies to', of: (q, S) => shipList(S, q.ship) },
  { label: 'Interview', of: (q) => (q.interview ?? []).join(', ') },
  { label: 'Tags', of: (q) => (q.tags ?? []).join(', ') },
];

const log = (q: Question, by: string, entry: Omit<QuestionChange, 'at' | 'by'>): Question => ({ ...q, history: [...(q.history ?? []), { at: new Date().toISOString(), by, ...entry }] });

export const created = (q: Question, by: string): Question => log(q, by, { action: 'added' });

/** What differs between two wordings of a requirement, field by field. */
export const changesBetween = (a: Question, b: Question, S: SchemeConfig) => FIELDS.map((f) => ({ field: f.label, from: f.of(a, S), to: f.of(b, S) })).filter((c) => c.from !== c.to);

/** Adds a requirement, with its new element or section if it has one. */
export const addQuestion = (d: SchemeData, q: Question, extra: { element?: Element | null; section?: Section | null }, by: string): SchemeData => ({
  ...d, questions: [...d.questions, created(q, by)],
  elements: extra.element ? [...d.elements, extra.element] : d.elements,
  sections: extra.section ? [...d.sections, extra.section] : d.sections,
});

/** The edited requirement with what changed added to its history. Returns `before` itself when nothing changed. */
export function edited(before: Question, after: Question, by: string, S: SchemeConfig): Question {
  const changes = changesBetween(before, after, S);
  return changes.length ? log(after, by, { action: 'changed', changes }) : before;
}

export const setInactive = (q: Question, inactive: boolean, by: string): Question =>
  log({ ...q, inactive: inactive || undefined }, by, { action: inactive ? 'deactivated' : 'reactivated' });
