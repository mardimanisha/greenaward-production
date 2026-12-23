'use client';

import type { ReactNode } from 'react';
import { Icon } from './Icon';
import { FilterSelect } from './FilterSelect';

/*
 * The one toolbar every list page uses (UX spec S1): search first, then the scheme, the status and the other filters as
 * dropdowns ("All" first, a count on each option). The result count is not shown, only read out.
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

/** Status (or other) choices, as a dropdown. The first option should be "All". */
export function Segments<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: SegOption<T>[]; onChange: (v: T) => void }) {
  return <FilterSelect label={label} value={value} onChange={(v) => onChange(v as T)} options={options.map((o) => ({ value: o.id, label: o.label, count: o.count }))} />;
}

export type SchemeFilter = 'all' | 'sea' | 'inland';

/** All · Seagoing · Inland, on lists that span both schemes. */
export function SchemeToggle({ value, onChange, counts }: { value: SchemeFilter; onChange: (v: SchemeFilter) => void; counts?: Partial<Record<SchemeFilter, number>> }) {
  return <Segments label="Scheme" value={value} onChange={onChange} options={[{ id: 'all', label: 'All', count: counts?.all }, { id: 'sea', label: 'Seagoing', count: counts?.sea }, { id: 'inland', label: 'Inland', count: counts?.inland }]} />;
}

/** A filter that reads "Ship type: All". An empty value means All. */
export function FilterChip({ label, value, options, onChange, allLabel = 'All' }: { label: string; value: string; options: { value: string; label: string; count?: number }[]; onChange: (v: string) => void; allLabel?: string }) {
  return <FilterSelect label={label} value={value} onChange={onChange} options={[{ value: '', label: allLabel }, ...options]} />;
}

/** The toolbar row. `count` is the result count ("10 people", "61 of 305 ships"), read out to screen readers only; `onClear` shows "Clear" while a filter is on. */
export function ListToolbar({ children, count, onClear, label = 'Filters' }: { children: ReactNode; count?: ReactNode; onClear?: () => void; label?: string }) {
  return (
    <div className="toolbar list-toolbar" aria-label={label}>
      {children}
      {onClear ? <button type="button" className="lt-clear" onClick={onClear}>Clear</button> : null}
      {count !== undefined ? <span className="sr-only" aria-live="polite">{count}</span> : null}
    </div>
  );
}
