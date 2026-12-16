'use client';

import type { InputHTMLAttributes, ReactNode } from 'react';

interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  id: string;
  label: string;
  error?: string;
  hint?: ReactNode;
  optional?: boolean;
}

/** Labelled text input with hint and error, wired for screen readers. */
export function Field({ id, label, error, hint, optional, className, ...input }: FieldProps) {
  const describedBy = [hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined;
  return (
    <div className={`af-field${error ? ' has-error' : ''}`}>
      <div className="af-head">
        <label htmlFor={id}>{label}{optional ? <span className="af-optional"> (optional)</span> : null}</label>
        {hint ? <span className="af-hint" id={`${id}-hint`}>{hint}</span> : null}
      </div>
      <input id={id} name={id} className={`input${className ? ` ${className}` : ''}`} aria-invalid={error ? true : undefined} aria-describedby={describedBy} {...input} />
      {error ? <span className="af-error" id={`${id}-error`}>{error}</span> : null}
    </div>
  );
}

interface SelectFieldProps {
  id: string; label: string; value: string; onChange: (v: string) => void;
  options: { value: string; label: string }[]; placeholder?: string; error?: string; required?: boolean;
}

export function SelectField({ id, label, value, onChange, options, placeholder, error, required }: SelectFieldProps) {
  return (
    <div className={`af-field${error ? ' has-error' : ''}`}>
      <label htmlFor={id}>{label}</label>
      <select id={id} name={id} className="input" value={value} required={required} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined} onChange={(e) => onChange(e.target.value)}>
        {placeholder ? <option value="" disabled>{placeholder}</option> : null}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {error ? <span className="af-error" id={`${id}-error`}>{error}</span> : null}
    </div>
  );
}
