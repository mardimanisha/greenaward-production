'use client';

import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type ThHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';

export type SortValue = string | number | boolean | null | undefined;
type Get<T> = (row: T) => SortValue;
interface By { col: string; desc: boolean; /** The chosen order in words, shown under the column name. */ text: string }

const empty = (v: SortValue) => v === null || v === undefined || v === '' || Number.isNaN(v);
/** Text by alphabet (numbers inside it by value, so 9 comes before 10), dates as YYYY-MM-DD, numbers by size. */
const compare = (a: SortValue, b: SortValue) => (typeof a === 'string' && typeof b === 'string'
  ? a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
  : Number(a) - Number(b));

/** The two orders of a column in words, from what is in it. */
const wordsFor = (values: SortValue[]): [string, string] => {
  const v = values.find((x) => !empty(x));
  if (typeof v === 'number' || (typeof v === 'string' && /^\d+(\.\d+)*$/.test(v))) return ['Lowest first', 'Highest first'];
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? ['Earliest date first', 'Latest date first'] : ['A to Z', 'Z to A'];
};

/** A column name that opens a menu with the orders to choose from; the chosen one stays visible under the name. */
function SortButton({ name, label, by, words, onPick }: { name: string; label: ReactNode; by: By | null; words: () => [string, string]; onPick: (by: By | null) => void }) {
  const [menu, setMenu] = useState<{ words: [string, string]; pos: CSSProperties } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const open = !!menu;
  useEffect(() => {
    if (!open) return;
    const close = () => setMenu(null);
    const away = (e: PointerEvent) => { if (!btn.current?.contains(e.target as Node) && !pop.current?.contains(e.target as Node)) close(); };
    /* Before a drawer or dialog around the table hears it: Escape closes only this menu. */
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); btn.current?.focus(); } else if (e.key === 'Tab') close(); };
    pop.current?.querySelector<HTMLElement>('[aria-checked=true], [role=menuitemradio]')?.focus({ preventScroll: true });
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('resize', close); window.removeEventListener('scroll', close, true);
      document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key, true);
    };
  }, [open]);
  const toggle = () => {
    const r = btn.current?.getBoundingClientRect();
    setMenu(menu || !r ? null : { words: words(), pos: { ...(window.innerHeight - r.bottom < 170 && r.top > 170 ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }), left: Math.max(8, Math.min(r.left, window.innerWidth - 228)) } });
  };
  const move = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const all = [...(pop.current?.querySelectorAll<HTMLElement>('[role=menuitemradio]') ?? [])];
    all[(all.indexOf(document.activeElement as HTMLElement) + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]?.focus();
  };
  const item = (text: string, on: boolean, next: By | null) => (
    <button key={text} type="button" role="menuitemradio" aria-checked={on} className={`rowmenu-item sort-item${on ? ' on' : ''}`} onClick={() => { setMenu(null); onPick(next); btn.current?.focus({ preventScroll: true }); }}>
      <span className="sort-tick">{on ? <Icon n="check" s={14} /> : null}</span>{text}
    </button>
  );
  return (
    <>
      <button ref={btn} type="button" className={`th-sort${by ? (by.desc ? ' desc' : ' asc') : ''}`} aria-haspopup="menu" aria-expanded={open} title={`Choose how to sort by ${name.toLowerCase()}`} onClick={toggle}>
        <span className="th-name">{label}{by ? <small>{by.text}</small> : null}</span>
        <svg aria-hidden="true" width="8" height="12" viewBox="0 0 8 12"><path className="up" d="M4 1l3 4H1z" /><path className="dn" d="M4 11L1 7h6z" /></svg>
      </button>
      {menu ? createPortal(
        <div ref={pop} className="rowmenu-list" role="menu" aria-label={`Sort by ${name}`} style={menu.pos} onClick={(e) => e.stopPropagation()} onKeyDown={move}>
          {item(menu.words[0], !!by && !by.desc, { col: name, desc: false, text: menu.words[0] })}
          {item(menu.words[1], !!by?.desc, { col: name, desc: true, text: menu.words[1] })}
          <hr />
          {item('Usual order', !by, null)}
        </div>, document.body) : null}
    </>
  );
}

interface ThOptions extends ThHTMLAttributes<HTMLTableCellElement> {
  /** After the name, such as an (i). */
  extra?: ReactNode;
  /** What the heading shows, when that differs from its name. */
  label?: ReactNode;
  /** Columns that sort by step, not by alphabet (a status): the names of the first and the last step. */
  steps?: readonly string[];
}

/**
 * Sorting for a list: `th` makes a column heading with a menu of orders, `rows` puts the rows in the chosen one. Rows
 * without a value always come last.
 *
 *   const sort = useSort<Ship>();
 *   <thead><tr>{sort.th('Ship', (v) => v.name)}</tr></thead>
 *   <tbody>{sort.rows(list).map(…)}</tbody>
 *
 * The headings have to be drawn before the rows, as in any table: `rows` uses the values of the chosen heading.
 */
export function useSort<T>() {
  const [by, setBy] = useState<By | null>(null);
  const cols = new Map<string, Get<T>>();
  /* The rows as last drawn: opening a menu looks at them to name its orders. */
  const drawn: T[] = [];
  return {
    /** Whether a column is chosen: the list is then not in its own order. */
    on: !!by,
    /** The name of the chosen column. */
    col: by?.col ?? null,
    th: (col: string, get: Get<T>, { extra, label, steps, ...rest }: ThOptions = {}) => {
      cols.set(col, get);
      const mine = by?.col === col ? by : null;
      return (
        <th {...rest} aria-sort={mine ? (mine.desc ? 'descending' : 'ascending') : undefined}>
          <span className="th-in">
            <SortButton name={col} label={label ?? col} by={mine} onPick={setBy}
              words={() => (steps?.length ? [`${steps[0]} first`, `${steps[steps.length - 1]} first`] : wordsFor(drawn.map(get)))} />{extra}
          </span>
        </th>
      );
    },
    rows: (list: readonly T[]): T[] => {
      drawn.push(...list);
      const get = by ? cols.get(by.col) : undefined;
      if (!by || !get) return [...list];
      return list.map((row) => ({ row, v: get(row) })).sort((a, b) => {
        const x = empty(a.v), y = empty(b.v);
        if (x || y) return Number(x) - Number(y);
        return compare(a.v, b.v) * (by.desc ? -1 : 1);
      }).map((x) => x.row);
    },
  };
}
