'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';

export interface RowMenuItem {
  label: string;
  onSelect?: () => void;
  href?: string;
  /** Risky actions (withdraw, delete, deactivate) go last, in red. The caller asks for confirmation. */
  danger?: boolean;
  disabled?: boolean;
  /** Why the item is disabled, shown under it. */
  reason?: string;
}

/** The "⋯" menu on a row: secondary actions, with risky ones last and red (UX spec S1). */
export function RowMenu({ items, label = 'More actions' }: { items: (RowMenuItem | null | false | undefined)[]; label?: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const list = items.filter(Boolean) as RowMenuItem[];
  const safe = list.filter((i) => !i.danger), risky = list.filter((i) => i.danger);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); box.current?.querySelector<HTMLButtonElement>('.rowmenu-btn')?.focus(); } };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    box.current?.querySelector<HTMLElement>('[role=menuitem]:not([aria-disabled=true])')?.focus();
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key); };
  }, [open]);
  if (!list.length) return null;
  const move = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const all = [...(box.current?.querySelectorAll<HTMLElement>('[role=menuitem]') ?? [])];
    const at = all.indexOf(document.activeElement as HTMLElement);
    all[(at + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]?.focus();
  };
  const item = (i: RowMenuItem) => {
    const cls = `rowmenu-item${i.danger ? ' danger' : ''}`;
    const body = <><span>{i.label}</span>{i.disabled && i.reason ? <span className="small muted">{i.reason}</span> : null}</>;
    if (i.href && !i.disabled) return <Link key={i.label} role="menuitem" className={cls} href={i.href} onClick={() => setOpen(false)}>{body}</Link>;
    return <button key={i.label} type="button" role="menuitem" className={cls} aria-disabled={i.disabled || undefined}
      onClick={() => { if (i.disabled) return; setOpen(false); i.onSelect?.(); }}>{body}</button>;
  };
  return (
    <div className="rowmenu" ref={box} onClick={(e) => e.stopPropagation()} onKeyDown={move}>
      <button type="button" className="rowmenu-btn" aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}><Icon n="dots" s={16} /></button>
      {open ? (
        <div className="rowmenu-list" role="menu" aria-label={label}>
          {safe.map(item)}
          {safe.length && risky.length ? <hr /> : null}
          {risky.map(item)}
        </div>
      ) : null}
    </div>
  );
}
