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

/** Element (norm group) header: name, who to interview on one line and, for ranking, the element score on one line. */
export function ElementHead({ el, score, compact, items }: { el: Pick<Element, 'code' | 'name' | 'roles'>; score?: ElementScore; compact?: boolean; /** Seagoing: the element's requirements and answers, to explain a shortfall. */ items?: ElementItem[] }) {
  const lang = useLang();
  const t = useT();
  const roles = el.roles ?? [];
  return (
    <div className={`el-h${score ? ' scored' : ''}`}>
      <div className="el-name">
        <div style={{ fontWeight: 650 }}><span className="mono muted">{el.code}</span> {elementName(lang, el.code, el.name)}</div>
        <div className="el-sub">
          {score?.status === 'pass' ? <span className="pts-flag good">✓ {t('el.pass')}</span> : null}
          {score?.status === 'na' ? <span className="pts-flag req">{t('el.na')}</span> : null}
          {!compact && roles.length ? (
            <span className="small muted el-roles" title={roles.join(', ')}>{t('el.interview')} {roles.slice(0, 3).join(', ')}{roles.length > 3 ? ` +${roles.length - 3}` : ''}</span>
          ) : null}
        </div>
      </div>
      {score && score.status !== 'na' ? (
        <div className="el-pts">
          <PointsLine score={score.score} max={score.max} min={score.min} tone={TONE[score.status]} />
          {items ? <Shortfall score={score} items={items} /> : null}
        </div>
      ) : null}
    </div>
  );
}
