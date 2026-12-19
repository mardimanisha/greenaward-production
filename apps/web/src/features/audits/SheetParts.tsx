import { useEffect, useState } from 'react';

/* The audit sheet's part cards (Basic, Ranking, Visual …), which are its tabs, and the section list beside the questions. */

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

export function PartCards({ cards, current, onPick }: { cards: PartCard[]; current: string | null; onPick: (id: string) => void }) {
  return (
    <div className="pcards" role="tablist" aria-label="Parts of the checklist">
      {cards.map((c) => (
        <button key={c.id} id={`part-${c.id}`} role="tab" aria-controls="part-panel" aria-selected={current === c.id} className={`pcard${current === c.id ? ' on' : ''}`} onClick={() => onPick(c.id)} title={c.hint}>
          <span className="pcard-h"><b>{c.name}</b>{c.pill ? <span className={`pill ${c.pill.tone}`}>{c.pill.text}</span> : null}</span>
          <span className="pcard-l small"><span className="muted">{c.sub}</span>{c.right ? <b className={`num ${c.right.tone ?? ''}`}>{c.right.text}</b> : null}</span>
          <span className="pts-bar thin"><i className={c.bar.tone} style={{ width: pc(c.bar.pct) }} />{c.bar.min != null ? <em style={{ left: pc(c.bar.min) }} /> : null}</span>
        </button>
      ))}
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

/** The sections of the open part, by name only: it is for moving around. Scores and minimums are in the panel on the right. */
export function SectionNav({ sections, current, onPick, title }: { sections: SectionItem[]; current?: string; onPick: (k: string) => void; title?: string }) {
  return (
    <nav className="secnav names" aria-label="Sections">
      {title ? <div className="secnav-h">{title}</div> : null}
      {sections.map((s) => (
        <button key={s.key} className={current === s.key ? 'on' : ''} aria-current={current === s.key ? 'true' : undefined} onClick={() => onPick(s.key)} title={`${s.code} ${s.name}`}>
          <span className="sn-name"><span className="mono muted">{s.code}</span> {s.name}</span>
        </button>
      ))}
    </nav>
  );
}

export interface NavPart { id: string; name: string; count?: string; sections: { key: string; code: string; name: string }[] }

/**
 * Every part of the checklist (Basic, Ranking, Visual) as a collapsible group with its sections, so any section is one click away.
 * The open part starts expanded; the others open on a click and stay as the user left them.
 */
export function PartNav({ parts, part, current, onPick }: { parts: NavPart[]; part: string; current?: string; onPick: (part: string, sec: string) => void }) {
  const [open, setOpen] = useState<Record<string, boolean>>({ [part]: true });
  useEffect(() => { setOpen((o) => (o[part] ? o : { ...o, [part]: true })); }, [part]);
  return (
    <nav className="secnav names partnav" aria-label="Parts and sections">
      {parts.map((p) => {
        const isOpen = !!open[p.id];
        return (
          <div key={p.id} className={`pn-group${p.id === part ? ' cur' : ''}`}>
            <button className="pn-head" aria-expanded={isOpen} onClick={() => setOpen({ ...open, [p.id]: !isOpen })}>
              <span className="pn-caret" aria-hidden="true">{isOpen ? '▾' : '▸'}</span>
              <span className="pn-name">{p.name}</span>
              {p.count ? <span className="pn-count small muted">{p.count}</span> : null}
            </button>
            {isOpen ? p.sections.map((s) => {
              const on = p.id === part && current === s.key;
              return (
                <button key={s.key} className={on ? 'on' : ''} aria-current={on ? 'true' : undefined} onClick={() => onPick(p.id, s.key)} title={`${s.code} ${s.name}`}>
                  <span className="sn-name"><span className="mono muted">{s.code}</span> {s.name}</span>
                </button>
              );
            }) : null}
          </div>
        );
      })}
    </nav>
  );
}
