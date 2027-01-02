/**
 * @gaf/checklist-schema
 * Shared data shapes for the question bank, checklists and audits.
 * Used by the web app, the field app and the API so all three read checklists the same way.
 */

export * from './ship-waste';
export * from './bank-rules';
export * from './certificate-labels';
export * from './ghg';
export * from './incentives';

export type SchemeKey = 'sea' | 'inland';

/** Office audit (company) or ship / vessel survey. Inland only uses 'ship'. */
export type Scope = 'office' | 'ship';

/** Basic = statutory yes/no, Ranking = points, Visual = inspection guidance (not scored). */
export type RequirementType = 'basic' | 'ranking' | 'visual';

export interface Question {
  id: string;
  /** Norm item code as printed in GAF's checklist, e.g. "1200.1" or "B10 a". */
  code: string;
  scope: Scope;
  type: RequirementType;
  /** Section code, e.g. "1000" (seagoing) or "B10" (inland). */
  section: string;
  /** Element (norm group) code, e.g. "1200". */
  element: string;
  text: string;
  /** Ranking points for this item (ranking only). */
  points?: number;
  /** Alternative to another item in the same element. */
  alt?: boolean;
  /** Visual inspection focus. */
  guidance?: string;
  /** What the surveyor has to check, or how to read the question. For staff: not on the filled-in sheet. */
  interpretation?: string;
  /** Lead-in question shown above inland items. */
  prompt?: string;
  /** Ship types this requirement applies to, or 'all'. */
  ship: 'all' | string[];
  /** Added in the question bank rather than imported. */
  added?: boolean;
  /** Inland: the element (sub-group) inside the section, e.g. B10 Fuels > "Alternative fuels". Seagoing elements are real elements with their own code. */
  subElement?: string;
  /** Free tags to group and filter requirements, e.g. hardware, documentation, crew. */
  tags?: string[];
  /** Seagoing: the crew roles or office departments this question is asked to. Empty: the element's (Element.roles). */
  interview?: string[];
  /** Taken out of use. It stays in the bank and in checklists already published, but new checklists cannot pick it. */
  inactive?: boolean;
  /** What happened to it in the question bank, oldest first. */
  history?: QuestionChange[];
}

export interface QuestionChange {
  /** ISO date and time. */
  at: string;
  by: string;
  action: 'added' | 'changed' | 'deactivated' | 'reactivated';
  changes?: { field: string; from: string; to: string }[];
}

export interface Section {
  key: string;
  code: string;
  name: string;
  scope: Scope;
  type: RequirementType;
}

export interface Element {
  key: string;
  code: string;
  name: string;
  section?: string;
  scope?: Scope;
  type?: RequirementType;
  /** Crew roles or office departments to interview. */
  roles?: string[];
  /** Maximum points the element can reach (alternatives already accounted for). */
  max?: number;
  /** Minimum points required; below this a finding is raised. */
  min?: number;
}

export interface ElementLimit {
  max: number;
  min: number;
}

export interface Checklist {
  id: string;
  /** Shared by all versions of the same checklist, e.g. "CLS01". Missing on older saved data: the id. */
  key?: string;
  name: string;
  version: string;
  auditTypes: string[];
  shipTypes: string[];
  /** Question ids, in display order. */
  items: string[];
  /** Per element key: max and min points for this checklist. */
  limits: Record<string, ElementLimit>;
  /** Inland: includes the List A engine table. */
  engine?: boolean;
  published: string;
  /** Source file when imported from GAF. */
  source?: string;
  /** The version this one was made from (its id). */
  from?: string | null;
  /** Who published the version. Null when not known (imported). */
  by?: string | null;
  /** First day (yyyy-mm-dd) the version is used; empty when it never replaced another one by date. */
  startsOn?: string | null;
  /** Deleted: it can no longer be chosen. Audits that use it, and its history, stay. */
  removed?: { on: string; by?: string | null } | null;
  /** Questions edited in the bank after this version was published, as they were in this version. */
  was?: Record<string, Question>;
}

/** A question the way a checklist version has it: a published version keeps the wording it was published with. */
export const questionIn = (ix: BankIndex, c: Checklist | undefined, id: string): Question | undefined => c?.was?.[id] ?? ix.q.get(id);

/** 'pts' = Inland List B: the inspector entered points (see Answer.pts). */
export type AnswerValue = 'yes' | 'no' | 'na' | 'ok' | 'nok' | 'pts';
export const SEVERITIES = ['Critical', 'Major', 'Minor', 'Observation', 'ImprovementNote'] as const;
export type Severity = (typeof SEVERITIES)[number];
export const severityLabel = (s: string): string => (s === 'ImprovementNote' ? 'Improvement note' : s);

export interface Answer {
  v?: AnswerValue;
  /** Points given, 0 to the question's maximum. Inland List B only (v === 'pts'). */
  pts?: number;
  remark?: string;
  photos?: number;
  finding?: Severity | null;
  /** Seagoing: the crew roles or departments the surveyor asked this question to. */
  asked?: string[];
}

export type EmissionLevel = 'Unknown' | 'CCR 1' | 'CCR 2' | 'EU Stage V' | 'Zero';

export interface Engine {
  name: string;
  app: string;
  fuel: string;
  after: string;
  nox: EmissionLevel;
  pm: EmissionLevel;
  kw: string;
  hours: string;
}

export type AuditStatus = 'Planned' | 'In progress' | 'Submitted' | 'Approved';

export interface Audit {
  id: string;
  ref: string;
  vesselId: string;
  auditType: string;
  /** Checklist version pinned when the audit was planned. */
  checklistId: string;
  person: string;
  date: string;
  /** Where it takes place, stored as "Port, CC" (country code), or as typed. */
  place?: string | null;
  /** Others who also attend and may open and fill it, such as a second auditor on an office audit. */
  team?: string[];
  status: AuditStatus;
  answers: Record<string, Answer>;
  engines: Engine[];
  /** Inland: the inspector's notes on the engines and running hours. */
  engineNotes?: string;
}

export interface Vessel {
  id: string;
  name: string;
  type: string;
  ref: string;
  /** The certificate holder. */
  company: string;
  /** The registered owner of the ship, when it differs from the certificate holder. */
  owner?: string;
  flag: string;
}

/** Lookup maps over one scheme's question bank. */
export interface BankIndex {
  q: Map<string, Question>;
  el: Map<string, Element>;
  sec: Map<string, Section>;
}

/** Shape of the imported GAF checklist data file. */
export interface ChecklistData {
  source: {
    sea: { office: string; ship: string; version: string; url: string };
    inland: { file: string; version: string; url: string };
    retrieved: string;
  };
  sea: {
    questions: Question[];
    sections: Section[];
    elements: Element[];
    totals: Record<string, { max: number; min: number }>;
  };
  inland: {
    questions: Question[];
    elements: Element[];
    engineMax: number;
    listBMax: number;
  };
}

export const elKey = (q: Pick<Question, 'scope' | 'type' | 'element'>): string => `${q.scope}|${q.type}|${q.element}`;
export const secKey = (q: Pick<Question, 'scope' | 'type' | 'section'>): string => `${q.scope}|${q.type}|${q.section}`;

export function makeIndex(bank: { questions: Question[]; elements: Element[]; sections?: Section[] }): BankIndex {
  return {
    q: new Map(bank.questions.map((q) => [q.id, q])),
    el: new Map(bank.elements.map((e) => [e.key, e])),
    sec: new Map((bank.sections ?? []).map((s) => [s.key, s])),
  };
}

/** Does a requirement apply to any of these ship types? */
export const applies = (q: Pick<Question, 'ship'>, types: string[]): boolean =>
  q.ship === 'all' || types.some((t) => (q.ship as string[]).includes(t));
