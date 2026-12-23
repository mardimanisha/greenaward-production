'use client';

import { useEffect, useRef, useState } from 'react';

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
