'use client';

import { useId, useSyncExternalStore, type ReactNode } from 'react';
import { Icon } from './Icon';
import { InfoTip } from './InfoTip';

/* Which sections are closed. Kept while the console is open, so a page looks the same when you come back to it. */
const closed = new Set<string>();
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const toggle = (id: string) => { if (!closed.delete(id)) closed.add(id); tell(); };

/** Opens a section and brings it into view. */
export function openSection(id: string) {
  closed.delete(id);
  tell();
  requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
}

/** A card with one part of a page: its title opens and closes it, and its own export stands at the right. */
export function SectionCard({ id, title, tip, tools, onExport, wide, children }: {
  id: string; title: string; /** What it shows: behind an (i) next to the title. */ tip?: ReactNode;
  /** Shown while the section is open, such as Table or Chart. */ tools?: ReactNode;
  /** Undefined hides the button; null shows it greyed out, as there is nothing to export yet. */ onExport?: (() => void) | null;
  /** Over the full width of the page. */ wide?: boolean; children: ReactNode;
}) {
  const open = useSyncExternalStore(subscribe, () => !closed.has(id), () => true);
  const body = useId();
  return (
    <section className={`card sec-card${wide ? ' wide' : ''}${open ? '' : ' shut'}`} id={id}>
      <div className="card-h">
        <h2 className="ph-title">
          <button type="button" className="sec-toggle" aria-expanded={open} aria-controls={body} onClick={() => toggle(id)}><Icon n="caretR" s={18} />{title}</button>
          {tip ? <InfoTip label={`About ${title}`}>{tip}</InfoTip> : null}
        </h2>
        <div className="sec-tools">
          {open ? tools : null}
          {onExport !== undefined ? <button type="button" className="btn sm" aria-label={`Export ${title} (Excel)`} disabled={!onExport} title={onExport ? undefined : 'Nothing to export yet'} onClick={onExport ?? undefined}>Export (Excel)</button> : null}
        </div>
      </div>
      <div id={body} hidden={!open}>{open ? children : null}</div>
    </section>
  );
}
