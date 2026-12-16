'use client';

import { Icon } from '@/components/Icon';

export const PAGE_SIZES = [10, 20, 30, 40, 50];

/** Rows-per-page choice, the range shown and previous/next arrows for a paged list. `page` is zero-based. */
export function Pager({ total, size, page, onSize, onPage, label }: { total: number; size: number; page: number; onSize: (n: number) => void; onPage: (p: number) => void; label: string }) {
  const pages = Math.max(1, Math.ceil(total / size));
  const at = Math.min(page, pages - 1);
  return (
    <div className="co-pager">
      <label>Rows per page
        <select className="input" value={size} onChange={(e) => onSize(Number(e.target.value))} aria-label={label}>
          {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
      <span aria-live="polite">{total ? at * size + 1 : 0}–{Math.min(total, at * size + size)} of {total}</span>
      <span className="arrows">
        <button className="btn" onClick={() => onPage(at - 1)} disabled={at <= 0} aria-label="Previous page"><Icon n="caretL" s={16} /></button>
        <button className="btn" onClick={() => onPage(at + 1)} disabled={at >= pages - 1} aria-label="Next page"><Icon n="caretR" s={16} /></button>
      </span>
    </div>
  );
}
