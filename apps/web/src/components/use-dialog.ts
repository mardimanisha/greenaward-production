'use client';

import { useEffect, useRef, type RefObject } from 'react';

/* Open dialogs, oldest first. Only the newest one reacts to the keyboard, so Escape in a confirmation does not also close the drawer behind it. */
const stack: symbol[] = [];
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/**
 * Keyboard behaviour every dialog and drawer shares: focus moves in when it opens, Tab stays inside, Escape closes
 * it, and focus goes back to where it was. Put the returned ref on the element with role="dialog".
 */
export function useDialog<T extends HTMLElement>(onClose: () => void): RefObject<T | null> {
  const box = useRef<T>(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    const id = Symbol('dialog');
    stack.push(id);
    const before = document.activeElement as HTMLElement | null;
    const items = () => [...(box.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])].filter((el) => el.getClientRects().length > 0);
    (box.current?.querySelector<HTMLElement>('input:not([disabled]),select:not([disabled]),textarea:not([disabled])') ?? items().find((el) => !el.matches('.infotip-btn')))?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== id) return;
      if (e.key === 'Escape') { e.stopPropagation(); close.current(); return; }
      if (e.key !== 'Tab') return;
      const all = items();
      if (!all.length) return;
      const first = all[0], last = all[all.length - 1], at = document.activeElement;
      if (!box.current?.contains(at)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && at === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', key);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', key);
      stack.splice(stack.indexOf(id), 1);
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
  }, []);
  return box;
}
