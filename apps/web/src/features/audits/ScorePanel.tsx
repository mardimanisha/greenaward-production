import { elKey, type Answer, type BankIndex, type Question } from '@gaf/checklist-schema';
import { getEngineConfig, type AuditScore, type ElementScore } from '@gaf/scoring-engine';
import { Ring } from '@/components/charts';
import { InfoTip } from '@/components/InfoTip';
import type { SchemeConfig } from '@/lib/schemes';
import { lostItems, openPoints } from './ElementHead';

/**
 * The panel beside the questions. Seagoing: the minimum of every section first (the one place section scores and minimums
 * are shown), then what to fix or, once submitted, the findings to be issued. The audit's total and
 * verdict are at the top, for the administration and the surveyor alike. Inland: List A and List B points. Same numbers in the laptop and field-app views.
 */
export function ScorePanel({ S, r, ix, onJump, answers = {}, mode = 'fill', onNextOpen, onLocate, current }: {
  S: SchemeConfig; r: AuditScore; ix: BankIndex; onJump: (e: ElementScore) => void;
  answers?: Record<string, Answer>;
  /** Filling: what is left and what will fall short. Review: the findings to be issued. */
  mode?: 'fill' | 'review';
  onNextOpen?: () => void;
  onLocate?: (q: Question) => void;
  /** Key of the section open in the sheet, highlighted in the list. */
  current?: string;
}) {
  const sea = S.key === 'sea';
  const enginePts = r.engine?.score ?? 0;
  const open = r.total - r.answered;
  const items = (e: ElementScore) => r.qs.filter((q) => q.type === 'ranking' && elKey(q) === e.key).map((q) => ({ q, a: answers[q.id] }));
  /* Ranking elements grouped by section (1000 General, 2000 Navigation …): score, maximum and minimum of each. */
  const ranked = r.els.filter((e) => e.status !== 'na' && e.key.split('|')[1] === 'ranking');
  const bySection: { key: string; code: string; name: string; score: number; max: number; min: number; below: number; n: number; answered: number; first: ElementScore }[] = [];
  for (const e of ranked) {
    const key = `${e.key.split('|')[0]}|ranking|${e.section}`;
    let g = bySection.find((x) => x.key === key);
    if (!g) { g = { key, code: e.section, name: ix.sec.get(key)?.name ?? '', score: 0, max: 0, min: 0, below: 0, n: 0, answered: 0, first: e }; bySection.push(g); }
    g.score += e.score; g.max += e.max; g.min += e.min; g.n += e.n; g.answered += e.answered; if (e.status === 'below') g.below += 1;
  }
  /* Elements to fix: below minimum, plus (while filling) open elements that can no longer reach it. */
  const fix = ranked
    .filter((e) => e.status === 'below' || (mode === 'fill' && e.status === 'open' && e.score < e.min && !openPoints(e, items(e)).reachable))
    .sort((a, b) => (b.min - b.score) - (a.min - a.score));
  const basicFailed = r.qs.filter((q) => q.type === 'basic' && answers[q.id]?.v === 'no');
  const raised = r.qs.filter((q) => !!answers[q.id]?.finding);
  const short = Math.max(0, r.min - r.score);
  const failing = r.basic.failed > 0 || r.below.length > 0;
  const verdict = failing ? (open ? 'Not passing yet' : 'Not passing') : r.score >= r.min ? (open ? 'On track' : 'Passing') : 'Not passing yet';
  const vTone = failing ? 'bad' : r.score >= r.min ? (open ? 'brand' : 'good') : 'neutral';
  const fixTitle = mode === 'review' ? 'Findings to be issued' : 'Below minimum';

  return (
    <div className="card score">
      {sea ? (
        <div className="sec tot-ring">
          {/* The audit's total as a circle chart with the result, then the totals: the same for the administration and the surveyor. */}
          <div className="ring">
            <Ring pct={r.max ? r.pct : r.basic.total ? (r.basic.met / r.basic.total) * 100 : 0} />
            <div style={{ display: 'grid', gap: 4 }}>
              <span className="small muted">{r.max ? 'Ranking score' : 'Basic requirements met'}</span>
              <span className={`pill ${vTone === 'brand' ? 'brand' : vTone}`} style={{ justifySelf: 'start' }}>{r.max ? verdict : r.basic.failed ? (open ? 'Not passing yet' : 'Not passing') : open ? 'On track' : 'Passing'}</span>
            </div>
          </div>
          {r.max ? (
            <>
              <div className="kv"><span>Ranking points</span><span className="num"><b>{r.score}</b> / {r.max}</span></div>
              <div className="kv"><span>Minimum required</span><span className="num">{r.min}{short ? <b className="bad"> · {short} short</b> : null}</span></div>
            </>
          ) : null}
          {r.basic.total ? <div className="kv"><span>Basic requirements</span><span className={`num${r.basic.failed ? ' bad' : ''}`}>{r.basic.met} / {r.basic.total} met{r.basic.failed ? ` · ${r.basic.failed} not` : ''}</span></div> : null}
          {r.visual.total ? <div className="kv"><span>Visual satisfactory</span><span className="num">{r.visual.ok} / {r.visual.total}{r.visual.nok ? ` · ${r.visual.nok} not` : ''}</span></div> : null}
        </div>
      ) : null}

      {sea && bySection.length ? (
        <div className="sec mins">
          <span className="mins-h">Minimum per section</span>
          <div className="by-sec">
            {bySection.map((g) => (
              <button key={g.key} className={current === g.key ? 'on' : ''} aria-current={current === g.key ? 'true' : undefined} onClick={() => onJump(g.first)} title={`Open ${g.code} ${g.name}`}>
                <span className="nm"><span className="mono muted">{g.code}</span> {g.name}</span>
                <span className={`num${g.below ? ' bad' : g.min && g.score >= g.min ? ' good' : ''}`}><b>{g.score}</b> / {g.max}</span>
                <span className={`min${g.below ? ' bad' : ''}`}>{!g.min ? 'No minimum' : `Minimum ${g.min}`}{!g.min ? '' : g.below ? ` · ${g.below} element${g.below === 1 ? '' : 's'} below` : g.score >= g.min ? ' · met' : ` · ${g.min - g.score} to go`}</span>
                <span className="min">{g.answered} of {g.n} question{g.n === 1 ? '' : 's'} answered</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {!sea ? (
        <div className="sec">
          <div className="ring">
            <Ring pct={enginePts / 6} label={enginePts} />
            <div style={{ display: 'grid', gap: 4 }}>
              <span className="small muted">List A points</span>
              <span className={`pill ${r.tone}`} style={{ justifySelf: 'start' }}>{r.result}</span>
            </div>
          </div>
        </div>
      ) : null}

      {!sea && mode === 'fill' && open ? (
        <div className="sec left-box">
          <div className="kv"><span><b>{open}</b> requirement{open === 1 ? '' : 's'} still open</span>{onNextOpen ? <button className="btn sm" onClick={onNextOpen}>Next open →</button> : null}</div>
        </div>
      ) : null}

      {sea && (fix.length || basicFailed.length || (mode === 'review' && raised.length)) ? (
        <div className="sec fix">
          <div className="fix-h"><span className="small" style={{ fontWeight: 650 }}>{fixTitle}</span><span className="small muted">a finding is issued for each</span></div>
          {basicFailed.length ? (
            <button className="fix-row" onClick={() => onLocate?.(basicFailed[0])}>
              <span><b>Basic requirements</b><span className="small">{basicFailed.map((q) => q.code).slice(0, 4).join(', ')}{basicFailed.length > 4 ? ` +${basicFailed.length - 4}` : ''} not met</span></span>
              <b className="num">{basicFailed.length} not met</b>
            </button>
          ) : null}
          {fix.map((e) => {
            const lost = lostItems(items(e));
            return (
              <button key={e.key} className="fix-row" onClick={() => onJump(e)} title={`Open ${e.code}`}>
                <span><b><span className="mono">{e.code}</span> {ix.el.get(e.key)?.name ?? ''}</b>
                  <span className="small">{e.score} / {e.max} · {e.min === e.max ? 'Min = Max' : `min ${e.min}`}{lost.length ? ` · ${lost.map((x) => x.q.code).slice(0, 3).join(', ')}${lost.length > 3 ? ` +${lost.length - 3}` : ''}` : ''}{e.status === 'open' ? " · can't reach the minimum" : ''}</span></span>
                <b className="num">{e.min - e.score} short</b>
              </button>
            );
          })}
          {mode === 'review' && raised.length ? <div className="small muted">{raised.length} finding{raised.length === 1 ? '' : 's'} raised on requirements</div> : null}
        </div>
      ) : null}

      {!sea ? (
        <>
          <div className="sec">
            <div className="kv"><span>List A · engines</span><span className="num"><b>{enginePts}</b> / {getEngineConfig().max}</span></div>
            <div className="kv"><span>List B · additional</span><span className="num"><b>{r.score}</b> / {r.max}</span></div>
            <div className="kv"><span>Answered</span><span className="num">{r.answered} / {r.total}</span></div>
            <div className="bar"><i style={{ width: `${r.total ? (r.answered / r.total) * 100 : 0}%` }} /></div>
          </div>
          <div className="sec hint">List B sections are capped at their maximum, because alternatives exclude each other.</div>
        </>
      ) : null}
    </div>
  );
}

/** How scoring works, once, behind a link in the toolbar instead of repeated across the sheet. */
export function ScoringHelp({ sea, label = 'How scoring works' }: { sea: boolean; label?: string }) {
  return (
    <InfoTip label={label}>
      {sea ? (
        <>
          <span className="sh-p"><b>Basic</b> requirements are statutory: every one must be met.</span>
          <span className="sh-p"><b>Ranking</b> requirements earn points. They are grouped in elements, and every element has its own minimum; an element below its minimum raises a finding. Each section&apos;s minimum is the sum of its elements&apos; minimums. Min = Max means every item in the element must score.</span>
          <span className="sh-p">N/A and Not complied both earn no points. An element is capped at its maximum, because alternative items exclude each other.</span>
          <span className="sh-p"><b>Visual</b> items are inspection guidance and are not scored.</span>
          <span className="sh-p">Keyboard: C complied or yes, N not complied or no, A N/A; the sheet moves on to the next open requirement. ↓ / ↑ move between requirements, R opens the remark.</span>
        </>
      ) : (
        <span className="sh-p">List A scores the engines. List B sections are capped at their maximum, because alternatives exclude each other.</span>
      )}
    </InfoTip>
  );
}
