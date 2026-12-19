/* The audit sheet's part cards (Basic, Ranking, Visual …) and section list, each showing its result, not only a count. */

export type Tone = 'good' | 'bad' | 'warn' | 'neutral' | 'brand';

export interface PartCard {
  id: string;
  name: string;
  hint?: string;
  pill?: { text: string; tone: Tone };
  sub: string;
  right?: { text: string; tone?: Tone };
  /** Bar: share filled (0–100), its tone and, for ranking, the minimum mark. */
  bar: { pct: number; tone: Tone; min?: number };
}

const pc = (n: number) => `${Math.max(0, Math.min(100, n))}%`;

export function PartCards({ cards, current, onPick, answered }: { cards: PartCard[]; current: string | null; onPick: (id: string) => void; answered: { answered: number; total: number } }) {
  const open = answered.total - answered.answered;
  return (
    <div className="pcards" role="tablist" aria-label="Parts of the checklist">
      {cards.map((c) => (
        <button key={c.id} id={`part-${c.id}`} role="tab" aria-controls="part-panel" aria-selected={current === c.id} className={`pcard${current === c.id ? ' on' : ''}`} onClick={() => onPick(c.id)} title={c.hint}>
          <span className="pcard-h"><b>{c.name}</b>{c.pill ? <span className={`pill ${c.pill.tone}`}>{c.pill.text}</span> : null}</span>
          <span className="pcard-l small"><span className="muted">{c.sub}</span>{c.right ? <b className={`num ${c.right.tone ?? ''}`}>{c.right.text}</b> : null}</span>
          <span className="pts-bar thin"><i className={c.bar.tone} style={{ width: pc(c.bar.pct) }} />{c.bar.min != null ? <em style={{ left: pc(c.bar.min) }} /> : null}</span>
        </button>
      ))}
      <div className="pcard info" role="status">
        <span className="pcard-h"><b>Answered</b><span className="small muted num">{open ? `${open} open` : '✓ All answered'}</span></span>
        <span className="pcard-l small"><span className="muted">{answered.answered} of {answered.total} requirements</span><b className="num">{answered.total ? Math.round((answered.answered / answered.total) * 100) : 0}%</b></span>
        <span className="pts-bar thin"><i className={open ? '' : 'good'} style={{ width: pc(answered.total ? (answered.answered / answered.total) * 100 : 0) }} /></span>
      </div>
    </div>
  );
}

export interface SectionItem {
  key: string;
  code: string;
  name: string;
  n: number;
  done: number;
  /** good: met (every element at its minimum, or all answered and none failed); bad: something below or failed; open: not started. */
  dot: 'good' | 'bad' | 'open' | 'partial';
  /** Seagoing ranking: points of the section. */
  pts?: { score: number; max: number; min: number; below: number };
  failed?: number;
}

const DOT_LABEL: Record<SectionItem['dot'], string> = { good: 'Minimum met', bad: 'Below minimum', open: 'Not started', partial: 'In progress' };

export function SectionNav({ sections, current, onPick, ranking }: { sections: SectionItem[]; current?: string; onPick: (k: string) => void; ranking: boolean }) {
  return (
    <nav className="secnav" aria-label="Sections">
      {ranking ? <div className="secnav-h">Ranking sections</div> : null}
      {sections.map((s) => (
        <button key={s.key} className={`${current === s.key ? 'on' : ''} dot-${s.dot}`} onClick={() => onPick(s.key)} title={`${s.code} ${s.name}${s.pts ? ` · ${s.pts.score} / ${s.pts.max} · minimum ${s.pts.min}` : ''}`}>
          <span className="sn-row">
            <span className={`sn-dot ${s.dot}`} role="img" aria-label={DOT_LABEL[s.dot]} />
            <span className="sn-name"><span className="mono muted">{s.code}</span> {s.name}</span>
            <span className="c">{s.pts ? `${s.pts.score}/${s.pts.max}` : `${s.done}/${s.n}`}</span>
          </span>
          {s.pts ? (
            <span className="pts-bar thin"><i className={s.pts.below ? 'bad' : s.dot === 'good' ? 'good' : ''} style={{ width: pc(s.pts.max ? (s.pts.score / s.pts.max) * 100 : 0) }} />{s.pts.min && s.pts.min !== s.pts.max ? <em style={{ left: pc((s.pts.min / s.pts.max) * 100) }} /> : null}</span>
          ) : null}
          {s.pts?.below ? <span className="sn-below">{s.pts.below} below minimum</span> : s.failed ? <span className="sn-below">{s.failed} not met</span> : null}
        </button>
      ))}
      <div className="sn-legend small muted"><span><i className="sn-dot good" /> Met</span><span><i className="sn-dot bad" /> Below</span><span><i className="sn-dot open" /> Not started</span></div>
    </nav>
  );
}
