'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';

const EDGE = 8;

/**
 * Help text behind an (i): shown on hover and keyboard focus, and on tap for touch screens. Escape closes it.
 * Use it for explanations; keep warnings that need action, and why something is blocked, visible on the page.
 * The text is drawn on top of the page, so cards, tables and drawers never cut it off.
 */
export function InfoTip({ children, label = 'More information', align = 'start', className }: { children: ReactNode; label?: string; align?: 'start' | 'end'; className?: string }) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const id = useId();
  const box = useRef<HTMLSpanElement>(null);
  const pop = useRef<HTMLSpanElement>(null);
  /* Under the (i), or above it when there is no room below; always inside the window. */
  useLayoutEffect(() => {
    if (!open || !box.current || !pop.current) return;
    const b = box.current.getBoundingClientRect(), p = pop.current.getBoundingClientRect();
    const left = align === 'end' ? b.right + EDGE - p.width : b.left - EDGE;
    const below = b.bottom + 4;
    pop.current.style.left = `${Math.max(EDGE, Math.min(left, document.documentElement.clientWidth - p.width - EDGE))}px`;
    pop.current.style.top = `${below + p.height > window.innerHeight - EDGE && b.top - p.height - 4 > EDGE ? b.top - p.height - 4 : below}px`;
  }, [open, align, children]);
  useEffect(() => {
    if (!open) return;
    const close = () => { setOpen(false); setPinned(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node) && !pop.current?.contains(e.target as Node)) close(); };
    document.addEventListener('keydown', key, true);
    document.addEventListener('pointerdown', away);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => { document.removeEventListener('keydown', key, true); document.removeEventListener('pointerdown', away); window.removeEventListener('scroll', close, true); window.removeEventListener('resize', close); };
  }, [open]);
  return (
    <span className={`infotip${className ? ` ${className}` : ''}`} ref={box} onMouseEnter={() => setOpen(true)} onMouseLeave={() => { if (!pinned) setOpen(false); }}>
      <button type="button" className="infotip-btn" aria-label={label} aria-describedby={open ? id : undefined} aria-expanded={open}
        onFocus={() => setOpen(true)} onBlur={() => { if (!pinned) setOpen(false); }}
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); setPinned((p) => !p); setOpen((o) => !pinned || !o); }}>
        <Icon n="info" s={15} />
      </button>
      {open ? createPortal(<span role="tooltip" id={id} ref={pop} className="infotip-pop" onClick={(e) => e.stopPropagation()}>{children}</span>, document.body) : null}
    </span>
  );
}

/** The explanation of one form field: an (i) at the right end of the field's label line. Put it anywhere inside `.field`. */
export const FieldTip = ({ children, label = 'About this field', id }: { children: ReactNode; label?: string; /** The field's aria-describedby: screen readers hear the text with the field. */ id?: string }) => (
  <>
    <InfoTip className="field-tip" align="end" label={label}>{children}</InfoTip>
    {id ? <span className="sr-only" id={id}>{children}</span> : null}
  </>
);
