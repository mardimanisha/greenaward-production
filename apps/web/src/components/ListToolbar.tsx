'use client';

import type { ReactNode } from 'react';
import { Icon } from './Icon';

/*
 * The one toolbar every list page uses (UX spec S1): search first, then the scheme toggle, the status segments with
 * "All" first and a count on each option, other filters as chips, and the result count at the end.
 */

/** Search field: always first, one width, with a magnifier icon. */
export function SearchField({ value, onChange, placeholder, label }: { value: string; onChange: (v: string) => void; placeholder: string; label?: string }) {
  return (
    <div className="lt-search" role="search">
      <Icon n="search" s={16} />
      <input className="input" type="search" aria-label={label ?? placeholder} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

export interface SegOption<T extends string> { id: T; label: string; count?: number }

/** Status (or other) segments: the first option should be "All". */
export function Segments<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: SegOption<T>[]; onChange: (v: T) => void }) {
  return (
    <div className="seg lt-seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" className={value === o.id ? 'on' : ''} aria-pressed={value === o.id} onClick={() => onChange(o.id)}>
          {o.label}{o.count !== undefined ? <span className="lt-n">{o.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

export type SchemeFilter = 'all' | 'sea' | 'inland';

/** All · Seagoing · Inland, on lists that span both schemes. */
export function SchemeToggle({ value, onChange, counts }: { value: SchemeFilter; onChange: (v: SchemeFilter) => void; counts?: Partial<Record<SchemeFilter, number>> }) {
  return <Segments label="Scheme" value={value} onChange={onChange} options={[{ id: 'all', label: 'All', count: counts?.all }, { id: 'sea', label: 'Seagoing', count: counts?.sea }, { id: 'inland', label: 'Inland', count: counts?.inland }]} />;
}

/** A filter as a chip that reads "Ship type: All". An empty value means All. */
export function FilterChip({ label, value, options, onChange, allLabel = 'All' }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void; allLabel?: string }) {
  const current = options.find((o) => o.value === value)?.label ?? allLabel;
  return (
    <label className={`fchip${value ? ' on' : ''}`}>
      <span className="fchip-txt">{label}: <b>{current}</b></span>
      <Icon n="caretD" s={13} />
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{allLabel}</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}

/** The toolbar row. `count` is the result count ("10 people", "61 of 305 ships"); `onClear` shows "Clear" while a filter is on. */
export function ListToolbar({ children, count, onClear, label = 'Filters' }: { children: ReactNode; count?: ReactNode; onClear?: () => void; label?: string }) {
  return (
    <div className="toolbar list-toolbar" aria-label={label}>
      {children}
      {onClear ? <button type="button" className="lt-clear" onClick={onClear}>Clear</button> : null}
      {count !== undefined ? <span className="lt-count" aria-live="polite">{count}</span> : null}
    </div>
  );
}
