'use client';

import { useEffect, useRef } from 'react';

/** Lists every problem after a failed submit, with links to the fields. Takes focus so screen readers announce it. */
export function ErrorSummary({ errors, labels, attempt }: { errors: Record<string, string | undefined>; labels?: Record<string, string>; attempt: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const entries = Object.entries(errors).filter(([, v]) => v) as [string, string][];
  useEffect(() => { if (attempt && entries.length) ref.current?.focus(); }, [attempt]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!attempt || !entries.length) return null;
  return (
    <div className="af-summary" role="alert" tabIndex={-1} ref={ref}>
      <b>Please fix {entries.length === 1 ? 'this' : `these ${entries.length} things`}:</b>
      <ul>
        {entries.map(([id, msg]) => (
          <li key={id}><a href={`#${id}`} onClick={(e) => { e.preventDefault(); document.getElementById(id)?.focus(); }}>{labels?.[id] ? `${labels[id]}: ` : ''}{msg}</a></li>
        ))}
      </ul>
    </div>
  );
}

/** A single message from the server (wrong password, email taken, ...). */
export function FormAlert({ message, tone = 'bad' }: { message?: string | null; tone?: 'bad' | 'good' | 'info' }) {
  if (!message) return null;
  return <div className={`af-alert ${tone}`} role={tone === 'bad' ? 'alert' : 'status'}>{message}</div>;
}
