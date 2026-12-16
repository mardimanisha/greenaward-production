/**
 * @gaf/scoring-engine
 * One scoring implementation for every client: the web app and field app use it for the live score,
 * the API runs it again on sync for the official result.
 *
 * Seagoing rules (from GAF's checklists):
 *  - every Basic requirement must be met;
 *  - Ranking items earn fixed points; each element is capped at its maximum (alternatives exclude
 *    each other) and must reach its minimum, otherwise a finding is raised;
 *  - Visual items are recorded but not scored.
 * Inland rules: List A = engine table, List B = points per section, capped at the section maximum.
 */
import {
  applies,
  elKey,
  type Audit,
  type BankIndex,
  type Checklist,
  type ElementLimit,
  type EmissionLevel,
  type Engine,
  type Answer,
  type Question,
  type SchemeKey,
  type Vessel,
} from '@gaf/checklist-schema';

/**
 * Inland List B points for one question: the points the inspector entered (0 to the question's
 * maximum), or null while unanswered or N/A. Older yes/no answers still read: yes = full points.
 */
export function inlandPoints(q: Pick<Question, 'points'>, a?: Pick<Answer, 'v' | 'pts'>): number | null {
  if (!a?.v || a.v === 'na') return null;
  if (a.v === 'pts') return Math.max(0, Math.min(Number(a.pts) || 0, q.points ?? 0));
  return a.v === 'yes' ? (q.points ?? 0) : 0;
}

/* ---------- Inland List A: engine table ---------- */

/**
 * The engine table's scoring rules and option lists. GAF's published values are the default; admins can
 * edit them on the Question bank page, and the console applies its copy with setEngineConfig().
 */
export interface EngineConfig {
  /** Maximum List A score. */
  max: number;
  /** Points per emission level, for NOx and for PM each. */
  levels: Record<EmissionLevel, number>;
  /** CCR 2 NOx with SCR, or CCR 2 PM with DPF. */
  ccr2Bonus: number;
  /** Full electric (battery), for NOx and for PM each. */
  electric: number;
  applications: string[];
  fuels: string[];
  afterTreatment: string[];
}

export const ENGINE_DEFAULT: EngineConfig = {
  max: 600,
  levels: { Unknown: -100, 'CCR 1': 0, 'CCR 2': 100, 'EU Stage V': 200, Zero: 300 },
  ccr2Bonus: 200,
  electric: 300,
  applications: ['Drive', 'Generator', 'Bow thruster', 'Battery'],
  fuels: [
    'Diesel (fossil)', 'LNG as a mono fuel', 'LNG as a dual fuel', 'LBM (Bio-LNG)', 'GTL', 'HVO (Biofuel)',
    'Hydrogen (as fuel)', 'Hydrogen (fuel cell)', 'Methanol (as fuel)', 'Methanol (fuel cell)', 'Battery (full electric)',
  ],
  afterTreatment: ['No', 'SCR', 'DPF', 'SCR+DPF'],
};

let active: EngineConfig = ENGINE_DEFAULT;
/** Use this engine table for every score from now on (undefined = GAF's defaults). */
export function setEngineConfig(cfg?: EngineConfig | null): void { active = cfg ?? ENGINE_DEFAULT; }
export const getEngineConfig = (): EngineConfig => active;

export const EM_LEVELS: EmissionLevel[] = ['Unknown', 'CCR 1', 'CCR 2', 'EU Stage V', 'Zero'];
export const EM_POINTS = ENGINE_DEFAULT.levels;
export const ENGINE_APPLICATIONS = ENGINE_DEFAULT.applications;
export const ENGINE_FUELS = ENGINE_DEFAULT.fuels;
export const AFTER_TREATMENT = ENGINE_DEFAULT.afterTreatment;
export const ENGINE_MAX = ENGINE_DEFAULT.max;

export interface EnginePoints { nox: number; pm: number; total: number }

/** Points for one engine, per the score table on GAF's "A. Engine performance" sheet. */
export function enginePoints(e: Pick<Engine, 'nox' | 'pm' | 'after' | 'fuel' | 'app'>): EnginePoints {
  const { levels, ccr2Bonus, electric } = active;
  let nox = levels[e.nox] ?? levels.Unknown ?? -100;
  let pm = levels[e.pm] ?? levels.Unknown ?? -100;
  if (e.nox === 'CCR 2' && /SCR/.test(e.after)) nox = ccr2Bonus;
  if (e.pm === 'CCR 2' && /DPF/.test(e.after)) pm = ccr2Bonus;
  if (/battery/i.test(e.fuel ?? '') || /battery/i.test(e.app ?? '')) { nox = electric; pm = electric; }
  return { nox, pm, total: nox + pm };
}

export interface EngineScore {
  rows: (EnginePoints & { share: number; kwh: number })[];
  score: number;
  max: number;
  /** A main engine with unknown or no certification rules the vessel out. */
  stopper: boolean;
  sumKwh: number;
}

/** List A score: each engine's points weighted by its share of annual energy use. */
export function engineScore(list: Engine[]): EngineScore {
  const kwh = list.map((e) => (Number(e.kw) || 0) * (Number(e.hours) || 0));
  const sumKwh = kwh.reduce((a, b) => a + b, 0);
  let score = 0;
  const rows = list.map((e, i) => {
    const p = enginePoints(e);
    const share = sumKwh ? kwh[i] / sumKwh : 0;
    score += share * p.total;
    return { ...p, share, kwh: kwh[i] };
  });
  return { rows, score: Math.round(score), max: active.max, stopper: list.some((e) => e.app === 'Drive' && e.nox === 'Unknown'), sumKwh };
}

/* ---------- checklist limits ---------- */

/** Element max/min for a set of items: bank values, capped by the points the selected items can reach. */
export function limitsFor(ix: BankIndex, items: string[]): Record<string, ElementLimit> {
  const sum: Record<string, number> = {};
  for (const id of items) {
    const q = ix.q.get(id);
    if (q && q.type === 'ranking') { const k = elKey(q); sum[k] = (sum[k] ?? 0) + (q.points ?? 0); }
  }
  const out: Record<string, ElementLimit> = {};
  for (const k of Object.keys(sum)) {
    const e = ix.el.get(k);
    const max = Math.min(e?.max ?? sum[k], sum[k]);
    out[k] = { max, min: Math.min(e?.min ?? 0, max) };
  }
  return out;
}

/* ---------- audit scoring ---------- */

export type ElementStatus = 'pass' | 'below' | 'open' | 'na';

export interface ElementScore {
  key: string;
  code: string;
  section: string;
  pts: number;
  sum: number;
  /** Maximum points of questions marked N/A (Inland). */
  naPts: number;
  max: number;
  min: number;
  n: number;
  answered: number;
  na: number;
  score: number;
  status: ElementStatus;
}

export type ResultTone = 'good' | 'bad' | 'brand';

export interface AuditScore {
  qs: Question[];
  basic: { total: number; met: number; failed: number; open: number };
  visual: { total: number; ok: number; nok: number; open: number };
  els: ElementScore[];
  score: number;
  max: number;
  min: number;
  below: ElementScore[];
  answered: number;
  total: number;
  engine: EngineScore | null;
  result: string;
  tone: ResultTone;
  pct: number;
}

export function scoreAudit(scheme: SchemeKey, ix: BankIndex, cl: Checklist | undefined, audit: Pick<Audit, 'answers' | 'engines'>, vessel: Pick<Vessel, 'type'>): AuditScore {
  const qs = cl ? cl.items.map((id) => ix.q.get(id)).filter((q): q is Question => !!q && applies(q, [vessel.type])) : [];
  const A = audit.answers ?? {};
  const basic = { total: 0, met: 0, failed: 0, open: 0 };
  const visual = { total: 0, ok: 0, nok: 0, open: 0 };
  const els = new Map<string, Omit<ElementScore, 'score' | 'status' | 'max'> & { max?: number }>();
  let answered = 0;

  for (const q of qs) {
    const v = A[q.id]?.v;
    if (v) answered++;
    if (q.type === 'basic') {
      basic.total++;
      if (v === 'yes') basic.met++; else if (v === 'no') basic.failed++; else if (!v) basic.open++;
    } else if (q.type === 'visual') {
      visual.total++;
      if (v === 'ok') visual.ok++; else if (v === 'nok') visual.nok++; else if (!v) visual.open++;
    } else {
      const k = elKey(q);
      let e = els.get(k);
      if (!e) {
        const lim = cl?.limits?.[k];
        e = { key: k, code: q.element, section: q.section, pts: 0, sum: 0, naPts: 0, max: lim?.max, min: lim?.min ?? 0, n: 0, answered: 0, na: 0 };
        els.set(k, e);
      }
      e.n++;
      e.sum += q.points ?? 0;
      if (v) {
        e.answered++;
        if (v === 'na') { e.na++; e.naPts += q.points ?? 0; }
        else if (scheme === 'inland') e.pts += inlandPoints(q, A[q.id]) ?? 0;
        else if (v === 'yes') e.pts += q.points ?? 0;
      }
    }
  }

  let score = 0, max = 0, min = 0;
  const below: ElementScore[] = [];
  const scored: ElementScore[] = [...els.values()].map((raw) => {
    let emax = raw.max ?? raw.sum;
    /* Inland: a question marked N/A comes off the element's maximum. */
    if (scheme === 'inland' && raw.naPts) emax = Math.max(0, Math.min(emax, raw.sum - raw.naPts));
    const escore = Math.min(raw.pts, emax);
    const status: ElementStatus = raw.na === raw.n ? 'na' : escore >= raw.min ? 'pass' : raw.answered < raw.n ? 'open' : 'below';
    const e: ElementScore = { ...raw, max: emax, score: escore, status };
    if (status !== 'na') { score += escore; max += emax; min += raw.min; }
    if (status === 'below') below.push(e);
    return e;
  });

  let total = qs.length;
  let engine: EngineScore | null = null;
  if (scheme === 'inland' && cl?.engine) {
    engine = engineScore(audit.engines ?? []);
    total += 1;
    if ((audit.engines ?? []).length) answered += 1;
  }

  let result: string, tone: ResultTone;
  if (basic.failed) { result = `${basic.failed} basic requirement${basic.failed > 1 ? 's' : ''} not met`; tone = 'bad'; }
  else if (engine?.stopper) { result = 'Main engine unknown or not certified'; tone = 'bad'; }
  else if (below.length) { result = `${below.length} element${below.length > 1 ? 's' : ''} below minimum`; tone = 'bad'; }
  else if (answered < total) { result = 'In progress'; tone = 'brand'; }
  else if (scheme === 'sea') { result = 'Meets the requirements'; tone = 'good'; }
  else { result = 'Complete'; tone = 'good'; }

  return { qs, basic, visual, els: scored, score, max, min, below, answered, total, engine, result, tone, pct: max ? (score / max) * 100 : 0 };
}
