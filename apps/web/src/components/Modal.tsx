'use client';

import type { ReactNode } from 'react';
import { useDialog } from './use-dialog';

/** A centred dialog over the page. Closes with Escape, the Close button or a click on the dark background. */
export function Modal({ title, onClose, wide, children }: { title: string; onClose: () => void; /** For documents. */ wide?: boolean; children: ReactNode }) {
  const box = useDialog<HTMLDivElement>(onClose);
  return (
    <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={wide ? 'modal wide' : 'modal'} role="dialog" aria-modal="true" aria-label={title} ref={box}>
        <div className="modal-head"><h2>{title}</h2><button className="btn sm" onClick={onClose} aria-label="Close dialog">Close</button></div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}
