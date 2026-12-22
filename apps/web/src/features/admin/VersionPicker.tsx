'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import type { VersionState } from '@/lib/checklists';

export interface VersionOption {
  id: string;
  version: string;
  /** "in use", "starts 01 Jan 2027", "retired" … */
  note: string;
  state: VersionState;
  /** Shown with a tick. */
  on?: boolean;
  onSelect?: () => void;
}

/**
 * The ▾ next to a version (UX spec K3, K4): the other versions of the checklist with their state. Only render it when
 * there is more than one version.
 */
export function VersionPicker({ label, options, mark }: { label: string; options: VersionOption[]; /** A dot on the ▾: a new version is coming. */ mark?: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); box.current?.querySelector<HTMLButtonElement>('.vp-btn')?.focus(); } };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    box.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus();
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key); };
  }, [open]);
  const move = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const all = [...(box.current?.querySelectorAll<HTMLElement>('[role=menuitem]') ?? [])];
    const at = all.indexOf(document.activeElement as HTMLElement);
    all[(at + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]?.focus();
  };
  return (
    <span className="vp" ref={box} onKeyDown={move} onClick={(e) => e.stopPropagation()}>
      <button type="button" className={`vp-btn${mark ? ' mark' : ''}`} aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Icon n="caretD" s={13} />
      </button>
      {open ? (
        <span className="vp-list" role="menu" aria-label={label}>
          {options.map((o) => (
            <button key={o.id} type="button" role="menuitem" className={`vp-item ${o.state}${o.on ? ' on' : ''}`} aria-disabled={!o.onSelect || undefined}
              onClick={() => { if (!o.onSelect) return; setOpen(false); o.onSelect(); }}>
              <span><b className="mono">v{o.version}</b> · {o.note}</span>
              {o.on ? <Icon n="check" s={14} /> : null}
            </button>
          ))}
        </span>
      ) : null}
    </span>
  );
}
