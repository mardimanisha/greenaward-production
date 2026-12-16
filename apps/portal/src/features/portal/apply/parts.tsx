'use client';

import { useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Field } from '@gaf/ui';
import { Modal } from '@/components/ui';
import { COUNTRIES } from '@/features/sign-up/options';

/* Building blocks shared by the Seagoing and Inland application forms. */

export type Values = Record<string, string>;
export type Errors = Record<string, string | undefined>;

/**
 * Form values with one setter. Each field is checked when the person leaves it, and every field on the page
 * is checked (with a summary at the top) when they press Next or Submit.
 */
export function useFormState(initial: Values) {
  const [v, setV] = useState<Values>(initial);
  const [attempt, setAttempt] = useState(0);
  const [touched, setTouched] = useState<Set<string>>(() => new Set());
  const set = (k: string) => (val: string) => setV((p) => ({ ...p, [k]: val }));
  const patch = (p: Values) => setV((cur) => ({ ...cur, ...p }));
  /** Pass to the form's onBlur: marks the field just left as checked. */
  const onBlur = (e: { target: EventTarget | null }) => {
    const t = e.target as HTMLInputElement | null;
    const k = t?.type === 'radio' ? t.name : t?.id;
    if (k) setTouched((p) => (p.has(k) ? p : new Set(p).add(k)));
  };
  const touch = (k: string) => setTouched((p) => (p.has(k) ? p : new Set(p).add(k)));
  /** Errors to show: all of them after a failed Next, otherwise only for fields already left. */
  const visible = (all: Errors) => {
    const found = clean(all);
    return attempt ? found : Object.fromEntries(Object.entries(found).filter(([k]) => touched.has(k)));
  };
  const nextPage = () => { setAttempt(0); setTouched(new Set()); };
  /** Whether the person has filled in or changed anything, so leaving can ask first. */
  const [start] = useState(initial);
  const changed = Object.keys(v).some((k) => k !== 'page' && t(v[k]) !== t(start[k]));
  return { v, set, patch, attempt, setAttempt, onBlur, touch, visible, changed, nextPage };
}

/* ---------- field rules: each returns an error message, or undefined when the value is fine ---------- */

const t = (s: string | undefined) => (s ?? '').trim();
export const need = (val: string | undefined, msg: string) => (t(val) ? undefined : msg);
export const clean = (e: Errors) => Object.fromEntries(Object.entries(e).filter(([, m]) => m)) as Record<string, string>;
/** First message that applies. */
export const first = (...msgs: (string | undefined)[]) => msgs.find(Boolean);

export const isEmail = (val: string | undefined) => !t(val) || /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(t(val));
export const isNumber = (val: string | undefined) => !t(val) || /^\d+([.,]\d+)?$/.test(t(val).replace(/\s/g, ''));
export const toNumber = (val: string | undefined) => Number(t(val).replace(/\s/g, '').replace(',', '.'));

/** Optional text with a length range and the characters names and places use. */
export function text(val: string | undefined, what: string, { min = 2, max = 100, required = false } = {}) {
  const s = t(val);
  if (!s) return required ? `Enter ${what}.` : undefined;
  if (s.length < min) return `${cap(what)} must be at least ${min} characters.`;
  if (s.length > max) return `${cap(what)} can be at most ${max} characters.`;
  if (/[<>{}[\]\\|^~`]/.test(s)) return `${cap(what)} contains characters that are not allowed.`;
  return undefined;
}
export function personName(val: string | undefined, what: string, required = false) {
  const s = t(val);
  if (!s) return required ? `Enter ${what}.` : undefined;
  if (!/^[\p{L}][\p{L}\p{M} .'’-]*$/u.test(s)) return `${cap(what)} can only contain letters, spaces, hyphens and apostrophes.`;
  return text(s, what, { min: 2, max: 60 });
}
export function email(val: string | undefined, what: string, required = false) {
  if (!t(val)) return required ? `Enter ${what}.` : undefined;
  if (t(val).length > 120) return `${cap(what)} can be at most 120 characters.`;
  return isEmail(val) ? undefined : `Enter ${what} in the right format, like name@company.com.`;
}
export function phone(val: string | undefined, what: string, required = false) {
  const s = t(val);
  if (!s) return required ? `Enter ${what}.` : undefined;
  if (!/^\+?[\d\s().-]+$/.test(s)) return `${cap(what)} can only contain digits, spaces, brackets, hyphens and a leading +.`;
  const digits = s.replace(/\D/g, '').length;
  return digits < 7 || digits > 15 ? `${cap(what)} must have 7 to 15 digits, like +31 10 217 0200.` : undefined;
}
export function website(val: string | undefined, required = false) {
  const s = t(val);
  if (!s) return required ? 'Enter the website.' : undefined;
  return /^(https?:\/\/)?([\w-]+\.)+[a-z]{2,}(\/\S*)?$/i.test(s) ? undefined : 'Enter a website like www.company.com.';
}
export function whole(val: string | undefined, what: string, { min = 0, max = Number.MAX_SAFE_INTEGER, required = false } = {}) {
  const s = t(val).replace(/\s/g, '');
  if (!s) return required ? `Enter ${what}.` : undefined;
  if (!/^\d+$/.test(s)) return `Enter ${what} as a whole number.`;
  const n = Number(s);
  return n < min || n > max ? `${cap(what)} must be between ${min.toLocaleString('en-GB')} and ${max.toLocaleString('en-GB')}.` : undefined;
}
export function decimal(val: string | undefined, what: string, { min = 0, max = Number.MAX_SAFE_INTEGER, required = false } = {}) {
  if (!t(val)) return required ? `Enter ${what}.` : undefined;
  if (!isNumber(val)) return `Enter ${what} as a number, like 1250 or 1250.5.`;
  const n = toNumber(val);
  return n < min || n > max ? `${cap(what)} must be between ${min.toLocaleString('en-GB')} and ${max.toLocaleString('en-GB')}.` : undefined;
}
/** For now any 7 digits are accepted. NEXT_PUBLIC_IMO_CHECK=on checks the last digit as well (the API's IMO_CHECK=on does the same). */
export const IMO_CHECK = process.env.NEXT_PUBLIC_IMO_CHECK === 'on';

/** IMO ship number: 7 digits, the last one a check digit (digits 1–6 times 7…2, summed, last digit of the sum). */
export function imo(val: string | undefined) {
  const s = t(val).replace(/^IMO\s*/i, '');
  if (!s) return 'Enter the IMO number.';
  if (!/^\d{7}$/.test(s)) return 'The IMO number has 7 digits, like 9734513.';
  if (!IMO_CHECK) return undefined;
  const sum = [...s.slice(0, 6)].reduce((acc, c, i) => acc + Number(c) * (7 - i), 0);
  return sum % 10 === Number(s[6]) ? undefined : 'This is not a valid IMO number: the last digit does not match. Check the number on the ship’s certificates.';
}
/** European Number of Identification for inland vessels: 8 digits. */
export const eni = (val: string | undefined) => (!t(val) ? 'Enter the ENI number.' : /^\d{8}$/.test(t(val)) ? undefined : 'The ENI number has 8 digits, like 02334567.');
export function vat(val: string | undefined, what = 'the VAT number', required = false) {
  const s = t(val).replace(/[\s.-]/g, '').toUpperCase();
  if (!s) return required ? `Enter ${what}.` : undefined;
  return /^[A-Z]{2}[A-Z0-9]{2,13}$/.test(s) ? undefined : `Enter ${what} with its country code, like NL001234567B01.`;
}
export function registration(val: string | undefined, what: string, required = false) {
  const s = t(val);
  if (!s) return required ? `Enter ${what}.` : undefined;
  return /^[A-Za-z0-9][A-Za-z0-9 ./-]{2,24}$/.test(s) ? undefined : `Enter ${what} using letters, digits, spaces, dots or hyphens (3 to 25 characters).`;
}
export function postcode(val: string | undefined, required = false) {
  const s = t(val);
  if (!s) return required ? 'Enter the postal code.' : undefined;
  return /^[A-Za-z0-9][A-Za-z0-9 -]{1,9}$/.test(s) ? undefined : 'Enter a postal code of 2 to 10 letters and digits, like 3016 CL.';
}
export function date(val: string | undefined, what: string, { past, future, required = false }: { past?: boolean; future?: boolean; required?: boolean } = {}) {
  const s = t(val);
  if (!s) return required ? `Enter ${what}.` : undefined;
  const d = new Date(`${s}T00:00:00`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(d.getTime())) return `Enter ${what} as a valid date.`;
  const today = new Date(new Date().toDateString());
  if (past && d > today) return `${cap(what)} cannot be in the future.`;
  if (past && d.getFullYear() < 1900) return `${cap(what)} must be after 1900.`;
  if (future && d <= today) return `${cap(what)} must be after today.`;
  if (future && d.getFullYear() > today.getFullYear() + 2) return `${cap(what)} must be within the next 2 years.`;
  return undefined;
}
export function year(val: string | undefined, what: string, required = false) {
  const s = t(val);
  if (!s) return required ? `Enter ${what}.` : undefined;
  const now = new Date().getFullYear();
  return /^\d{4}$/.test(s) && Number(s) >= 1850 && Number(s) <= now ? undefined : `Enter ${what} as a year between 1850 and ${now}.`;
}
export const oneOf = (val: string | undefined, options: { value: string }[], msg: string) => (options.some((o) => o.value === val) ? undefined : msg);
export const maxLen = (val: string | undefined, what: string, max = 1000) => (t(val).length > max ? `${cap(what)} can be at most ${max} characters (now ${t(val).length}).` : undefined);
/** Countries from the suggestion list, or any name made of letters. */
export function country(val: string | undefined, what = 'the country', required = true) {
  const s = t(val);
  if (!s) return required ? `Enter ${what}.` : undefined;
  return /^[\p{L}][\p{L} .'’(),-]{1,59}$/u.test(s) ? undefined : `Enter ${what} as a country name, like Netherlands.`;
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/^(the|a|an) /i, (m) => m.toLowerCase());

/** Rules for an address block; required parts only when the address is required or partly filled in. */
export function addressErrors(v: Values, prefix: string, required: boolean): Errors {
  const k = (x: string) => `${prefix}${x}`;
  const any = ['Street', 'Line2', 'City', 'Region', 'Zip', 'Country'].some((x) => t(v[k(x)]));
  const req = required || any;
  return {
    [k('Street')]: text(v[k('Street')], 'the street address', { min: 3, max: 120, required: req }),
    [k('Line2')]: text(v[k('Line2')], 'address line 2', { min: 1, max: 120 }),
    [k('City')]: text(v[k('City')], 'the city', { min: 2, max: 60, required: req }),
    [k('Region')]: text(v[k('Region')], 'the region', { min: 2, max: 60 }),
    [k('Zip')]: postcode(v[k('Zip')], req),
    [k('Country')]: country(v[k('Country')], 'the country', req),
  };
}

/** Cancel: asks first when something was filled in, because nothing of the form is kept. */
export function CancelForm({ href, changed }: { href: string; changed: boolean }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  return (
    <>
      <button type="button" className="btn" onClick={() => { if (changed) setAsking(true); else router.push(href); }}>Cancel</button>
      {asking ? (
        <Modal title="Leave this application?" onClose={() => setAsking(false)} footer={<><button type="button" className="btn" onClick={() => router.push(href)}>Leave without saving</button><button type="button" className="btn primary" data-first-focus onClick={() => setAsking(false)}>Keep filling in</button></>}>
          <p>What you filled in is not saved. If you leave now, you start again next time.</p>
        </Modal>
      ) : null}
    </>
  );
}

/** The progress bar at the top of the form, as on greenaward.org. */
export function FormSteps({ steps, at }: { steps: string[]; at: number }) {
  return (
    <ol className="ap-steps" aria-label="Form pages">
      {steps.map((s, i) => (
        <li key={s} className={i < at ? 'done' : i === at ? 'on' : ''} aria-current={i === at ? 'step' : undefined}>
          <span className="ap-steps-dot" aria-hidden="true" /><span>{s}</span>
        </li>
      ))}
    </ol>
  );
}

export function Section({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <section className="ap-section">
      <h2>{title}</h2>
      {intro ? <p className="ap-intro">{intro}</p> : null}
      <div className="ap-fields">{children}</div>
    </section>
  );
}

export const Row = ({ children }: { children: ReactNode }) => <div className="auth-row">{children}</div>;

export function Choice({ id, label, hint, options, value, onChange, error, optional }: {
  id: string; label: string; hint?: string; options: { value: string; label: string }[]; value: string; onChange: (v: string) => void; error?: string; optional?: boolean;
}) {
  return (
    <fieldset className={`af-group ap-choice${error ? ' has-error' : ''}`} aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}>
      <legend id={id} tabIndex={-1}>{label}{optional ? <span className="af-optional"> (optional)</span> : null}</legend>
      {hint ? <span className="af-hint" id={`${id}-hint`}>{hint}</span> : null}
      <div className="ap-options">
        {options.map((o) => (
          <label key={o.value} className={`af-check${value === o.value ? ' on' : ''}`}>
            <input type="radio" name={id} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
      {error ? <span className="af-error" id={`${id}-error`}>{error}</span> : null}
    </fieldset>
  );
}

/** Like Choice, but more than one answer can be ticked. The value is the ticked options, separated by commas. */
export function MultiChoice({ id, label, options, value, onChange, error }: {
  id: string; label: string; options: { value: string; label: string }[]; value: string; onChange: (v: string) => void; error?: string;
}) {
  const on = value.split(',').filter(Boolean);
  const toggle = (x: string) => onChange(options.map((o) => o.value).filter((o) => (o === x ? !on.includes(o) : on.includes(o))).join(','));
  return (
    <fieldset className={`af-group ap-choice${error ? ' has-error' : ''}`} aria-describedby={error ? `${id}-error` : undefined}>
      <legend id={id} tabIndex={-1}>{label}</legend>
      <div className="ap-options">
        {options.map((o) => (
          <label key={o.value} className={`af-check${on.includes(o.value) ? ' on' : ''}`}>
            <input type="checkbox" checked={on.includes(o.value)} onChange={() => toggle(o.value)} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
      {error ? <span className="af-error" id={`${id}-error`}>{error}</span> : null}
    </fieldset>
  );
}

export function Select({ id, label, value, onChange, options, placeholder, error, optional }: {
  id: string; label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; placeholder: string; error?: string; optional?: boolean;
}) {
  return (
    <div className={`af-field${error ? ' has-error' : ''}`}>
      <label htmlFor={id}>{label}{optional ? <span className="af-optional"> (optional)</span> : null}</label>
      <select id={id} className="input" value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined}>
        <option value="">{placeholder}</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {error ? <span className="af-error" id={`${id}-error`}>{error}</span> : null}
    </div>
  );
}

export function TextArea({ id, label, hint, value, onChange, error, optional, rows = 3 }: {
  id: string; label: string; hint?: string; value: string; onChange: (v: string) => void; error?: string; optional?: boolean; rows?: number;
}) {
  return (
    <div className={`af-field${error ? ' has-error' : ''}`}>
      <div className="af-head">
        <label htmlFor={id}>{label}{optional ? <span className="af-optional"> (optional)</span> : null}</label>
        {hint ? <span className="af-hint" id={`${id}-hint`}>{hint}</span> : null}
      </div>
      <textarea id={id} className="input" rows={rows} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={error ? true : undefined}
        aria-describedby={[hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined} />
      {error ? <span className="af-error" id={`${id}-error`}>{error}</span> : null}
    </div>
  );
}

/** Country field: any country can be typed, with suggestions. */
export function CountryField({ id, label, value, onChange, error, optional }: { id: string; label: string; value: string; onChange: (v: string) => void; error?: string; optional?: boolean }) {
  return (
    <Field id={id} label={label} list="ap-countries" autoComplete="off" optional={optional} value={value} onChange={(e) => onChange(e.target.value)} error={error} />
  );
}

/** Suggestions for every country field; render once per form. */
export const CountryList = () => <datalist id="ap-countries">{COUNTRIES.map((c) => <option key={c} value={c} />)}</datalist>;

/** Street address block, as on the Seagoing form: street, line 2, city, region, postcode, country. */
export function AddressFields({ prefix, v, set, errors, optional }: { prefix: string; v: Values; set: (k: string) => (val: string) => void; errors: Errors; optional?: boolean }) {
  const k = (s: string) => `${prefix}${s}`;
  return (
    <div className="ap-address">
      <Field id={k('Street')} label="Street address" optional={optional} autoComplete="off" value={v[k('Street')] ?? ''} onChange={(e) => set(k('Street'))(e.target.value)} error={errors[k('Street')]} />
      <Field id={k('Line2')} label="Address line 2" optional value={v[k('Line2')] ?? ''} onChange={(e) => set(k('Line2'))(e.target.value)} error={errors[k('Line2')]} />
      <Row>
        <Field id={k('City')} label="City" optional={optional} value={v[k('City')] ?? ''} onChange={(e) => set(k('City'))(e.target.value)} error={errors[k('City')]} />
        <Field id={k('Region')} label="State / province / region" optional value={v[k('Region')] ?? ''} onChange={(e) => set(k('Region'))(e.target.value)} error={errors[k('Region')]} />
      </Row>
      <Row>
        <Field id={k('Zip')} label="ZIP / postal code" optional={optional} value={v[k('Zip')] ?? ''} onChange={(e) => set(k('Zip'))(e.target.value)} error={errors[k('Zip')]} />
        <CountryField id={k('Country')} label="Country" optional={optional} value={v[k('Country')] ?? ''} onChange={set(k('Country'))} error={errors[k('Country')]} />
      </Row>
    </div>
  );
}

export const joinAddress = (v: Values, prefix: string) => !v[`${prefix}Street`]?.trim() ? '' :
  ['Street', 'Line2', 'City', 'Region', 'Zip', 'Country'].map((s) => v[`${prefix}${s}`]?.trim()).filter(Boolean).join(', ');

export const yesNo = [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }];
export const label = (opts: { value: string; label: string }[], val: string) => opts.find((o) => o.value === val)?.label ?? val;
