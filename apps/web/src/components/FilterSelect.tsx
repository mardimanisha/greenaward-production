'use client';

import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';

export interface FilterSelectOption { value: string; label: string; count?: number }

/*
 * The list filter dropdown: a button that reads "Status: All open 7", opening a list drawn at page level (so a
 * table or scroll box never covers it) with a tick on the current choice and the count on the right.
 * The first option is the default ("All"); any other choice marks the button as on.
 */
export function FilterSelect({ label, value, options, onChange }: { label: string; value: string; options: FilterSelectOption[]; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<CSSProperties>({});
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const id = useId();
  const current = options.find((o) => o.value === value) ?? options[0];
  const on = !!current && current.value !== options[0]?.value;

  const place = () => {
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    const want = Math.min(340, options.length * 38 + 14);
    const below = window.innerHeight - r.bottom - 12 >= want || r.top < want;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - Math.max(r.width, 220) - 8));
    setPos({ position: 'fixed', left, minWidth: Math.max(r.width, 220), maxHeight: below ? Math.max(160, window.innerHeight - r.bottom - 16) : Math.min(340, r.top - 16), ...(below ? { top: r.bottom + 6 } : { bottom: window.innerHeight - r.top + 6 }) });
  };
  const toggle = (next = !open) => { if (next) place(); setOpen(next); };

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!btn.current?.contains(e.target as Node) && !pop.current?.contains(e.target as Node)) setOpen(false); };
    const close = (e: Event) => { if (!pop.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', away);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    (pop.current?.querySelector<HTMLElement>('[aria-selected=true]') ?? pop.current?.querySelector<HTMLElement>('[role=option]'))?.focus();
    return () => { document.removeEventListener('pointerdown', away); window.removeEventListener('resize', close); window.removeEventListener('scroll', close, true); };
  }, [open]);

  const pick = (v: string) => { setOpen(false); if (v !== value) onChange(v); btn.current?.focus(); };
  const onBtnKey = (e: KeyboardEvent) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); toggle(true); } };
  const onListKey = (e: KeyboardEvent) => {
    const all = [...(pop.current?.querySelectorAll<HTMLElement>('[role=option]') ?? [])];
    const at = all.indexOf(document.activeElement as HTMLElement);
    const go = (i: number) => { e.preventDefault(); all[(i + all.length) % all.length]?.focus(); };
    if (e.key === 'ArrowDown') go(at + 1);
    else if (e.key === 'ArrowUp') go(at - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(all.length - 1);
    else if (e.key === 'Escape' || e.key === 'Tab') { if (e.key === 'Escape') e.preventDefault(); setOpen(false); btn.current?.focus(); }
  };

  return (
    <>
      <button ref={btn} type="button" className={`fsel${on ? ' on' : ''}`} aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? id : undefined}
        aria-label={`${label}: ${current?.label ?? ''}`} onClick={() => toggle()} onKeyDown={onBtnKey}>
        <span className="fsel-k">{label}</span>
        <span className="fsel-v">{current?.label}</span>
        {current?.count !== undefined ? <span className="fsel-n">{current.count}</span> : null}
        <Icon n="caretD" s={14} />
      </button>
      {open ? createPortal(
        <div ref={pop} id={id} className="fsel-list" role="listbox" aria-label={label} style={pos} onKeyDown={onListKey}>
          {options.map((o) => {
            const sel = o.value === current?.value;
            return (
              <button key={o.value} type="button" role="option" aria-selected={sel} className={`fsel-opt${sel ? ' sel' : ''}`} onClick={() => pick(o.value)}>
                <span className="fsel-tick">{sel ? <Icon n="check" s={14} /> : null}</span>
                <span className="fsel-lab">{o.label}</span>
                {o.count !== undefined ? <span className="fsel-cnt">{o.count}</span> : null}
              </button>
            );
          })}
        </div>, document.body) : null}
    </>
  );
}
