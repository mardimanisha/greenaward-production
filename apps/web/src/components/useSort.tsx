'use client';

import { useState, type ReactNode, type ThHTMLAttributes } from 'react';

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

/** A column name that sorts by one click: first click the first order, second click the other way round, third click back to the usual order. */
function SortButton({ name, label, by, words, onPick }: { name: string; label: ReactNode; by: By | null; words: () => [string, string]; onPick: (by: By | null) => void }) {
  const next = () => {
    if (by?.desc) { onPick(null); return; }
    const w = words();
    onPick({ col: name, desc: !!by, text: w[by ? 1 : 0] });
  };
  return (
    <button type="button" className={`th-sort${by ? (by.desc ? ' desc' : ' asc') : ''}`} title={`Sort by ${name.toLowerCase()}`} onClick={next}>
      <span className="th-name">{label}{by ? <small>{by.text}</small> : null}</span>
      <svg aria-hidden="true" width="8" height="12" viewBox="0 0 8 12"><path className="up" d="M4 1l3 4H1z" /><path className="dn" d="M4 11L1 7h6z" /></svg>
    </button>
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
 * Sorting for a list: `th` makes a column heading that sorts by a click, `rows` puts the rows in the chosen one. Rows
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
  /* The rows as last drawn: the heading looks at them to name its orders. */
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
