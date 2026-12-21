'use client';

import { useEffect, useRef, useState } from 'react';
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

/**
 * Endless scrolling instead of pages: the list shows the first rows and adds more when its end comes into view.
 * `shown` is how many rows to show; put <MoreRows> after the table.
 */
export function useMoreRows(step = 40) {
  const [shown, setShown] = useState(step);
  return { shown, more: () => setShown((n) => n + step), reset: () => setShown(step) };
}

export function MoreRows({ total, shown, onMore, label }: { total: number; shown: number; onMore: () => void; label: string }) {
  const end = useRef<HTMLDivElement>(null);
  const left = total > shown;
  useEffect(() => {
    const el = end.current;
    if (!el || !left || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) onMore(); }, { rootMargin: '300px' });
    io.observe(el);
    return () => io.disconnect();
  }, [left, onMore, shown]);
  return (
    <div ref={end} className="co-pager" style={{ justifyContent: 'center' }}>
      <span aria-live="polite">{Math.min(shown, total)} of {total} {label}</span>
      {left ? <button className="btn sm" onClick={onMore}>Show more</button> : null}
    </div>
  );
}
