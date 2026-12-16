'use client';

import { useState } from 'react';
import { PASSWORD_RULES } from '@gaf/auth';

interface PasswordFieldProps {
  id: string; label: string; value: string; onChange: (v: string) => void; onBlur?: () => void;
  error?: string; autoComplete: 'current-password' | 'new-password'; showRules?: boolean;
}

/** Password input with a show/hide button and, for new passwords, a live checklist of the rules. */
export function PasswordField({ id, label, value, onChange, onBlur, error, autoComplete, showRules }: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const describedBy = [showRules ? `${id}-rules` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined;
  return (
    <div className={`af-field${error ? ' has-error' : ''}`}>
      <label htmlFor={id}>{label}</label>
      <div className="af-password">
        <input id={id} name={id} className="input" type={visible ? 'text' : 'password'} value={value} autoComplete={autoComplete}
          aria-invalid={error ? true : undefined} aria-describedby={describedBy}
          onChange={(e) => onChange(e.target.value)} onBlur={onBlur} />
        <button type="button" className="af-reveal" onClick={() => setVisible(!visible)} aria-pressed={visible} aria-controls={id}>{visible ? 'Hide' : 'Show'}</button>
      </div>
      {showRules ? (
        <ul className="af-rules" id={`${id}-rules`} aria-label="Password requirements">
          {PASSWORD_RULES.map((r) => {
            const ok = r.test(value);
            return <li key={r.id} className={ok ? 'ok' : ''}><span aria-hidden="true">{ok ? '✓' : '•'}</span>{r.label}<span className="sr-only">{ok ? ' (done)' : ' (missing)'}</span></li>;
          })}
        </ul>
      ) : null}
      {error ? <span className="af-error" id={`${id}-error`}>{error}</span> : null}
    </div>
  );
}
