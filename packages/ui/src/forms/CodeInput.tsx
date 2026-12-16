'use client';

import { useRef } from 'react';

/** Six single-digit boxes for a verification code. Supports typing, backspace, arrows and pasting the whole code. */
export function CodeInput({ value, onChange, error, label = 'Verification code', onComplete }: {
  value: string; onChange: (v: string) => void; error?: string; label?: string; onComplete?: (code: string) => void;
}) {
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] ?? '');

  const setAt = (i: number, d: string) => {
    const next = digits.map((x, j) => (j === i ? d : x)).join('').slice(0, 6);
    onChange(next);
    if (d && i < 5) boxes.current[i + 1]?.focus();
    if (next.length === 6 && /^\d{6}$/.test(next)) onComplete?.(next);
  };
  const onPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const code = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!code) return;
    e.preventDefault();
    onChange(code);
    boxes.current[Math.min(code.length, 5)]?.focus();
    if (code.length === 6) onComplete?.(code);
  };

  return (
    <fieldset className={`af-code${error ? ' has-error' : ''}`} aria-describedby={error ? 'code-error' : undefined}>
      <legend>{label}</legend>
      <div className="af-code-boxes">
        {digits.map((d, i) => (
          <input key={i} ref={(el) => { boxes.current[i] = el; }} id={i === 0 ? 'code' : undefined}
            className="input" inputMode="numeric" autoComplete={i === 0 ? 'one-time-code' : 'off'} maxLength={1}
            aria-label={`Digit ${i + 1} of 6`} aria-invalid={error ? true : undefined} value={d}
            onPaste={onPaste}
            onChange={(e) => setAt(i, e.target.value.replace(/\D/g, '').slice(-1))}
            onKeyDown={(e) => {
              if (e.key === 'Backspace' && !d && i > 0) { e.preventDefault(); boxes.current[i - 1]?.focus(); setAt(i - 1, ''); }
              if (e.key === 'ArrowLeft' && i > 0) boxes.current[i - 1]?.focus();
              if (e.key === 'ArrowRight' && i < 5) boxes.current[i + 1]?.focus();
            }} />
        ))}
      </div>
      {error ? <span className="af-error" id="code-error">{error}</span> : null}
    </fieldset>
  );
}
