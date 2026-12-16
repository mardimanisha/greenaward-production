'use client';

import type { CSSProperties, ReactNode } from 'react';
import { useDialog } from './use-dialog';

/** A panel at the side of the page. Same keyboard behaviour as a dialog: Escape closes it and focus stays inside. */
export function Drawer({ label, onClose, className, style, children }: { label: string; onClose: () => void; className?: string; style?: CSSProperties; children: ReactNode }) {
  const box = useDialog<HTMLDivElement>(onClose);
  return (
    <div className="drawer-back" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`drawer${className ? ` ${className}` : ''}`} style={style} role="dialog" aria-modal="true" aria-label={label} ref={box}>{children}</div>
    </div>
  );
}
