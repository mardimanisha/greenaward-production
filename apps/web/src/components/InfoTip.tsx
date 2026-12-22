'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Icon } from './Icon';

/**
 * Help text behind an (i): shown on hover and keyboard focus, and on tap for touch screens. Escape closes it.
 * Use it for explanations users need once; keep warnings that need action visible on the page.
 */
export function InfoTip({ children, label = 'More information', align = 'start' }: { children: ReactNode; label?: string; align?: 'start' | 'end' }) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const id = useId();
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); setPinned(false); } };
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) { setOpen(false); setPinned(false); } };
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', away);
    return () => { document.removeEventListener('keydown', key); document.removeEventListener('pointerdown', away); };
  }, [open]);
  return (
    <span className="infotip" ref={box} onMouseEnter={() => setOpen(true)} onMouseLeave={() => { if (!pinned) setOpen(false); }}>
      <button type="button" className="infotip-btn" aria-label={label} aria-describedby={open ? id : undefined} aria-expanded={open}
        onFocus={() => setOpen(true)} onBlur={() => { if (!pinned) setOpen(false); }}
        onClick={(e) => { e.stopPropagation(); setPinned((p) => !p); setOpen((o) => !pinned || !o); }}>
        <Icon n="info" s={15} />
      </button>
      {open ? <span role="tooltip" id={id} className={`infotip-pop${align === 'end' ? ' end' : ''}`}>{children}</span> : null}
    </span>
  );
}
