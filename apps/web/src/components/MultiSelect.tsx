'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';

/**
 * A filter dropdown in which several options can be ticked, styled like FilterSelect ("Due: This month + Next month").
 * Nothing ticked means `all`.
 */
export function MultiSelect<T extends string>({ label, all, options, value, onChange, short }: { label: string; all: string; options: { id: T; label: string }[]; value: T[]; onChange: (v: T[]) => void; short?: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); box.current?.querySelector('button')?.focus(); } };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key); };
  }, [open]);
  const picked = options.filter((o) => value.includes(o.id));
  const text = !picked.length ? all : picked.length < 3 ? picked.map((o) => o.label).join(' + ') : `${picked.length} chosen`;
  const row = (on: boolean, text: string, toggle: () => void, key: string) => (
    <label key={key} className={`fsel-opt${on ? ' sel' : ''}`}>
      <input type="checkbox" className="fsel-check" checked={on} onChange={toggle} />
      <span className="fsel-lab">{text}</span>
    </label>
  );
  return (
    <div className="multi" ref={box}>
      <button type="button" className={`fsel${picked.length ? ' on' : ''}`} aria-label={`${label}: ${text}`} aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="fsel-k">{short ?? label}</span><span className="fsel-v">{text}</span><Icon n="caretD" s={14} />
      </button>
      {open ? (
        <div className="fsel-list multi-list" role="group" aria-label={label}>
          {row(!picked.length, all, () => onChange([]), '__all')}
          {options.map((o) => row(value.includes(o.id), o.label, () => onChange(value.includes(o.id) ? value.filter((x) => x !== o.id) : [...value, o.id]), o.id))}
        </div>
      ) : null}
    </div>
  );
}
