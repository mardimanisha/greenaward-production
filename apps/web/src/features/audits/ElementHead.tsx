import type { Answer, Element, Question } from '@gaf/checklist-schema';
import type { ElementScore } from '@gaf/scoring-engine';
import { elementName } from '@gaf/translations';
import { useLang, useT } from '@/lib/i18n';

/**
 * Score, maximum and minimum of a ranking element or section on one line, as in the checklist's Total Score Review:
 * "65 / 80 · min 80", a bar with the minimum marked, and at most one flag: elements below minimum,
 * Min = Max (every item must score) or no minimum (no finding is issued).
 */
export function PointsLine({ score, max, min, tone, below, label = 'Score / max · min' }: { score: number; max: number; min: number; tone: string; below?: number; label?: string }) {
  const allRequired = min > 0 && min === max;
  const pct = (v: number) => `${max ? Math.min(100, (v / max) * 100) : 0}%`;
  return (
    <div className="ptl">
      <div className="ptl-top">
        <span className="small muted">{label}</span>
        <span className={`ptl-num num ${tone}`}><b>{score}</b> / {max} · min {min || '–'}</span>
      </div>
      <div className="pts-bar" role="img" aria-label={`${score} of ${max} points${min ? `, minimum ${min}` : ', no minimum'}`}>
        <i className={tone} style={{ width: pct(score) }} />
        {min && !allRequired ? <em style={{ left: pct(min) }} title={`Minimum ${min}`} /> : null}
      </div>
      {below ? <span className="pts-flag bad">{below} element{below === 1 ? '' : 's'} below minimum: a finding is issued for each</span>
        : allRequired ? <span className="pts-flag req">Min = Max: every item must score</span>
        : !min ? <span className="pts-flag nomin">No minimum: no finding is issued</span> : null}
    </div>
  );
}

export type ElementItem = { q: Pick<Question, 'code' | 'points'>; a?: Pick<Answer, 'v'> };

/** Requirements of an element that lost their points (not complied, or N/A on a seagoing sheet). */
export const lostItems = (items: ElementItem[]) => items.filter(({ q, a }) => (q.points ?? 0) > 0 && (a?.v === 'no' || a?.v === 'na'));
/** Points still open in an element, and whether its minimum can still be reached. */
export const openPoints = (score: Pick<ElementScore, 'score' | 'max' | 'min'>, items: ElementItem[]) => {
  const open = items.reduce((t, { q, a }) => t + (a?.v ? 0 : q.points ?? 0), 0);
  return { open, reachable: Math.min(score.max, score.score + open) >= score.min };
};

/**
 * Why a seagoing ranking element is short of its minimum: how many points, which requirements lost them,
 * and, while questions are open, whether the minimum can still be reached.
 */
export function Shortfall({ score, items }: { score: ElementScore; items: ElementItem[] }) {
  if (score.status === 'na' || !score.min || score.score >= score.min) return null;
  const short = score.min - score.score;
  const lost = lostItems(items);
  const { open, reachable } = openPoints(score, items);
  return (
    <div className="shortfall" role="note">
      <b>{short} point{short === 1 ? '' : 's'} short</b>
      {lost.length ? <> · lost on {lost.map(({ q, a }, i) => <span key={q.code}>{i ? ', ' : ''}<span className="mono">{q.code}</span> ({a?.v === 'na' ? 'N/A' : 'not complied'})</span>)}</> : null}
      {open ? <span className={reachable ? 'can' : 'cant'}> · {reachable ? `can still reach the minimum (${open} points open)` : `can't reach the minimum any more (${open} points open)`}</span> : null}
    </div>
  );
}

const TONE: Record<ElementScore['status'], string> = { pass: 'good', below: 'bad', open: 'neutral', na: 'neutral' };

/**
 * Element (norm group) header on one line: code and name, then for ranking "65 / 80 · min 80" and, when short, "15 short",
 * and how many of its requirements are answered. A complete element can fold to this one line (UX spec E3).
 */
export function ElementHead({ el, score, compact, progress, collapsed, onToggle }: {
  el: Pick<Element, 'code' | 'name' | 'roles'>; score?: ElementScore; compact?: boolean; items?: ElementItem[];
  /** Answered and total requirements of the element on this sheet. */
  progress?: { done: number; n: number };
  /** Folded to one line; `onToggle` folds or unfolds it. */
  collapsed?: boolean; onToggle?: () => void;
}) {
  const lang = useLang();
  const t = useT();
  const scored = score && score.status !== 'na';
  const short = scored && score.min ? Math.max(0, score.min - score.score) : 0;
  return (
    <div className={`el-h one${compact ? ' compact' : ''}${collapsed ? ' folded' : ''}`}>
      <div className="el-line">
        <span className="el-title"><span className="mono">{el.code}</span> {elementName(lang, el.code, el.name)}</span>
        {scored ? <span className={`el-score num ${TONE[score.status]}`}><b>{score.score}</b> / {score.max} · {score.min ? `min ${score.min}` : 'no minimum'}</span> : null}
        {score?.status === 'na' ? <span className="pts-flag req">{t('el.na')}</span> : null}
        {short ? <span className={`pts-flag ${score?.status === 'below' ? 'bad' : 'short'}`}>{short} short</span> : null}
        {progress ? <span className={`el-count small${progress.done === progress.n ? ' good' : ''}`}>{collapsed ? `✓ ${t('sheet.elDone', { n: progress.n })}` : t('sheet.answeredOf', progress)}</span> : null}
        {onToggle ? <button type="button" className="btn sm el-fold" aria-expanded={!collapsed} onClick={onToggle}>{t(collapsed ? 'sheet.expand' : 'sheet.collapse')}</button> : null}
      </div>
    </div>
  );
}
