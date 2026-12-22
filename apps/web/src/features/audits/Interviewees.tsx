'use client';

import { useId, useState } from 'react';
import { useT } from '@/lib/i18n';

/** How many names the short form shows before "+N". */
const SHOWN = 2;

/**
 * Who a question (or a whole element) was asked to. Short by default (UX spec E3): "Asked to: Master, Chief Officer +6",
 * with the full list on hover or keyboard focus of "+6". "Change" opens every crew role (ship) or department (office) as a
 * label to click; those the checklist suggests come first and have a dot. Locked: only the chosen ones, or the suggestion.
 */
export function Interviewees({ options, suggested, chosen, locked, onChange, all, name, full }: {
  options: string[]; suggested: string[]; chosen: string[]; locked: boolean; onChange: (role: string, on: boolean) => void;
  /** For every question of the element at once. */
  all?: boolean;
  /** The question or element, for screen readers. */
  name: string;
  /** Always show every label (the editor inside an opened requirement). */
  full?: boolean;
}) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [tip, setTip] = useState(false);
  const tipId = useId();
  const list = [...new Set([...suggested, ...options, ...chosen])];
  if (!list.length || (locked && !chosen.length && (all || !suggested.length))) return null;

  if (!locked && (full || editing)) {
    return (
      <div className="roles" role="group" aria-label={`${t(all ? 'el.askedAll' : 'el.asked')} ${name}`}>
        <span className="small muted">{t(all ? 'el.askedAll' : 'el.asked')}</span>
        {list.map((r) => {
          const on = chosen.includes(r), hint = suggested.includes(r);
          return <button key={r} type="button" className={`role${on ? ' on' : ''}${hint ? ' hint-role' : ''}`} aria-pressed={on} title={hint ? t('el.suggested') : undefined} onClick={() => onChange(r, !on)}>{on ? '✓ ' : ''}{r}</button>;
        })}
        {editing ? <button type="button" className="btn sm ghost ivw-edit" onClick={() => setEditing(false)}>{t('el.done')}</button> : null}
      </div>
    );
  }

  /* Short form: the people asked, or else the checklist's suggestion. */
  const names = chosen.length ? chosen : suggested;
  const rest = names.slice(SHOWN);
  return (
    <div className="ivw">
      <span className="muted">{t(chosen.length ? 'el.askedShort' : 'el.interview')}</span>{' '}
      <span>{names.length ? names.slice(0, SHOWN).join(', ') : '–'}</span>
      {rest.length ? (
        <span className="ivw-more-wrap" onMouseEnter={() => setTip(true)} onMouseLeave={() => setTip(false)}>
          <button type="button" className="ivw-more" aria-describedby={tip ? tipId : undefined} aria-label={`+${rest.length}: ${names.join(', ')}`}
            onFocus={() => setTip(true)} onBlur={() => setTip(false)} onClick={() => setTip((x) => !x)}
            onKeyDown={(e) => { if (e.key === 'Escape') setTip(false); }}>+{rest.length}</button>
          {tip ? <span role="tooltip" id={tipId} className="infotip-pop ivw-pop">{names.join(', ')}</span> : null}
        </span>
      ) : null}
      {!locked ? <button type="button" className="ivw-change" aria-label={`${t('el.change')}: ${t(all ? 'el.askedAll' : 'el.asked')} ${name}`} onClick={() => setEditing(true)}>{t('el.change')}</button> : null}
    </div>
  );
}
