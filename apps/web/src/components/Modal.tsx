'use client';

import type { ReactNode } from 'react';
import { InfoTip } from './InfoTip';
import { useDialog } from './use-dialog';

/**
 * A centred dialog over the page. Closes with Escape, the Close button or a click on the dark background.
 * Every dialog ends with its actions and a red-edged Cancel: pass `actions` (null for none) to have that row drawn here,
 * always in view; forms that draw their own row use the same `btn cancel`.
 */
export function Modal({ title, tip, onClose, wide, actions, children }: { title: string; /** What the dialog is for: behind an (i) next to the title. */ tip?: ReactNode; onClose: () => void; /** For documents. */ wide?: boolean; actions?: ReactNode; children: ReactNode }) {
  const box = useDialog<HTMLDivElement>(onClose);
  return (
    <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={wide ? 'modal wide' : 'modal'} role="dialog" aria-modal="true" aria-label={title} ref={box}>
        <div className="modal-head"><h2 className="ph-title">{title}{tip ? <InfoTip label="About this dialog">{tip}</InfoTip> : null}</h2><button className="btn sm" onClick={onClose} aria-label="Close dialog">Close</button></div>
        <div className="modal-body">{children}</div>
        {actions !== undefined ? <div className="modal-foot">{actions}<button type="button" className="btn cancel" onClick={onClose}>Cancel</button></div> : null}
      </div>
    </div>
  );
}
