'use client';

import type { ReactNode } from 'react';

/**
 * Shown directly above the selected rows, inside the table card, while rows are selected (UX spec H1).
 * The action label names the number and the result, e.g. "Create 2 draft invoices".
 */
export function BulkBar({ count, total, children, onClear, note }: { count: number; total?: string; children: ReactNode; onClear: () => void; note?: string }) {
  if (!count) return null;
  return (
    <div className="bulkbar" role="region" aria-label="Selected rows">
      <b>{count} selected</b>
      {total ? <span className="muted">{total}</span> : null}
      {children}
      <button type="button" className="btn sm" onClick={onClear}>Clear</button>
      {note ? <span className="small muted bulkbar-note">{note}</span> : null}
    </div>
  );
}
