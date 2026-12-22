'use client';

import { useEffect, useRef, useState } from 'react';

/** A dropdown in which several options can be ticked. Nothing ticked means `all`. */
export function MultiSelect<T extends string>({ label, all, options, value, onChange }: { label: string; all: string; options: { id: T; label: string }[]; value: T[]; onChange: (v: T[]) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); box.current?.querySelector('button')?.focus(); } };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', key); };
  }, [open]);
  const picked = options.filter((o) => value.includes(o.id));
  const text = !picked.length ? all : picked.length < 3 ? picked.map((o) => o.label).join(' + ') : `${picked.length} chosen`;
  return (
    <div className="multi" ref={box}>
      <button type="button" className="input" aria-label={`${label}: ${text}`} aria-expanded={open} onClick={() => setOpen(!open)}>{text}<span aria-hidden="true">▾</span></button>
      {open ? (
        <div className="multi-list" role="group" aria-label={label}>
          <label><input type="checkbox" checked={!picked.length} onChange={() => onChange([])} /> {all}</label>
          {options.map((o) => (
            <label key={o.id}><input type="checkbox" checked={value.includes(o.id)} onChange={(e) => onChange(e.target.checked ? [...value, o.id] : value.filter((x) => x !== o.id))} /> {o.label}</label>
          ))}
        </div>
      ) : null}
    </div>
  );
}
