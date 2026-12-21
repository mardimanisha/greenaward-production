'use client';

import { useT } from '@/lib/i18n';

/**
 * Who a question was asked to: every crew role (ship) or department (office) as a label. The surveyor clicks the ones they
 * asked. Those the checklist suggests come first and have a dot. Locked: only the chosen ones, or the suggestion.
 */
export function Interviewees({ options, suggested, chosen, locked, onChange, all, name }: {
  options: string[]; suggested: string[]; chosen: string[]; locked: boolean; onChange: (role: string, on: boolean) => void;
  /** For every question of the element at once. */
  all?: boolean;
  /** The question or element, for screen readers. */
  name: string;
}) {
  const t = useT();
  if (locked) {
    const list = chosen.length ? chosen : all ? [] : suggested;
    return list.length ? <div className="roles"><span className="small muted">{t(chosen.length ? 'el.asked' : 'el.interview')}</span>{list.map((r) => <span key={r} className={`role${chosen.length ? ' on' : ''}`}>{r}</span>)}</div> : null;
  }
  const list = [...new Set([...suggested, ...options, ...chosen])];
  if (!list.length) return null;
  return (
    <div className="roles" role="group" aria-label={`${t(all ? 'el.askedAll' : 'el.asked')} ${name}`}>
      <span className="small muted">{t(all ? 'el.askedAll' : 'el.asked')}</span>
      {list.map((r) => {
        const on = chosen.includes(r), hint = suggested.includes(r);
        return <button key={r} type="button" className={`role${on ? ' on' : ''}${hint ? ' hint-role' : ''}`} aria-pressed={on} title={hint ? t('el.suggested') : undefined} onClick={() => onChange(r, !on)}>{on ? '✓ ' : ''}{r}</button>;
      })}
    </div>
  );
}
