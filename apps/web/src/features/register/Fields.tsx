'use client';

import { useState } from 'react';
import { FieldTip } from '@/components/InfoTip';
import { Req } from '@/components/Req';
import { NO_ADDRESS, type AddressParts } from '@/lib/address';

export const EMAIL = /^\S+@\S+\.\S+$/;
export const EMAIL_HELP = 'Enter an email address like name@company.com.';
export const VAT = /^[A-Za-z0-9][A-Za-z0-9 .\-/]{3,19}$/;
export const VAT_HELP = 'Enter the VAT number with letters and digits only, like NL123456789B01.';
/** The addresses that were filled in, each once. */
export const emailsIn = (list: string[]) => [...new Set(list.map((e) => e.trim().toLowerCase()).filter(Boolean))];

/** One or more email addresses, each in its own box. `single` hides the button that adds a box. */
export function EmailList({ id, label, values, onChange, tried, hint, single, required }: {
  id: string; label: string; values: string[]; onChange: (v: string[]) => void; tried?: boolean; hint?: string; single?: boolean; /** The first address has to be filled in. */ required?: boolean;
}) {
  const list = values.length ? values : [''];
  const set = (i: number, v: string) => onChange(list.map((x, k) => (k === i ? v : x)));
  return (
    <div className="field" role="group" aria-label={label}>
      <label htmlFor={`${id}-0`}>{label}{required ? <Req /> : null}</label>
      {list.map((v, i) => {
        const bad = tried && v.trim() && !EMAIL.test(v.trim());
        return (
          <div key={i} style={{ display: 'grid', gap: 4 }}>
            <div className="rg-email">
              <input className="input" id={`${id}-${i}`} type="email" autoComplete="off" required={required && !i} aria-label={i ? `${label} ${i + 1}` : undefined} value={v} aria-invalid={!!bad} aria-describedby={bad ? `${id}-${i}-error` : undefined} onChange={(e) => set(i, e.target.value)} />
              {list.length > 1 ? <button type="button" className="btn sm" aria-label={`Remove ${label.toLowerCase()} ${i + 1}`} onClick={() => onChange(list.filter((_, k) => k !== i))}>Remove</button> : null}
            </div>
            {bad ? <span className="pill bad" role="alert" id={`${id}-${i}-error`} style={{ justifySelf: 'start' }}>{EMAIL_HELP}</span> : null}
          </div>
        );
      })}
      {single ? null : <button type="button" className="btn sm" style={{ justifySelf: 'start' }} disabled={list.length > 9} onClick={() => onChange([...list, ''])}>Add another email address</button>}
      {hint ? <FieldTip>{hint}</FieldTip> : null}
    </div>
  );
}

const PARTS: [keyof AddressParts, string, string][] = [
  ['line1', 'Street and number', 'wide'], ['line2', 'Building, floor or unit', 'wide'], ['line3', 'Extra address line', 'wide'], ['postcode', 'Postcode', ''], ['city', 'City', ''],
];

/** An address in separate boxes. With `same`, a tick box says it is the same as the main address, and the boxes stay hidden while it is. */
export function AddressFields({ id, title, value, onChange, same }: { id: string; title: string; value: AddressParts; onChange: (v: AddressParts) => void; same?: string }) {
  const [open, setOpen] = useState(() => !same || PARTS.some(([k]) => value[k]));
  return (
    <fieldset className="rg-set">
      <legend>{title}</legend>
      {same ? (
        <label className="rg-check"><input type="checkbox" checked={!open} onChange={(e) => { setOpen(!e.target.checked); if (e.target.checked) onChange(NO_ADDRESS); }} /> {same}</label>
      ) : null}
      {open ? (
        <div className="rg-address">
          {PARTS.map(([k, label, cls]) => (
            <div className={`field ${cls}`} key={k}><label htmlFor={`${id}-${k}`}>{label}</label><input className="input" id={`${id}-${k}`} maxLength={75} value={value[k]} onChange={(e) => onChange({ ...value, [k]: e.target.value })} /></div>
          ))}
        </div>
      ) : null}
    </fieldset>
  );
}
