'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import { rememberFile } from '../lib/uploads';

/** Page introduction, as on greenaward.org inner pages: a light blue band with the title in the workspace colour. */
export function PageHead({ title, sub, actions, kicker }: { title: string; sub?: ReactNode; actions?: ReactNode; kicker?: string }) {
  return (
    <div className="site-full site-intro">
      <div className="wrap">
        <div className="site-intro-txt">{kicker ? <span className="site-kicker">{kicker}</span> : null}<h1>{title}</h1>{sub ? <p>{sub}</p> : null}</div>
        {actions ? <div className="site-intro-act">{actions}</div> : null}
      </div>
    </div>
  );
}

/** Split hero, as on greenaward.org: a photo on the left, a light blue panel with the text on the right. */
export function PageHero({ img, title, children }: { img: string; title: string; children: ReactNode }) {
  return (
    <div className="site-full site-hero">
      <div className="site-hero-img" style={{ backgroundImage: `url(${img})` }} role="img" aria-label="" />
      <div className="site-hero-panel"><h1>{title}</h1>{children}</div>
    </div>
  );
}

/** "Learn more →" style link used across greenaward.org. */
export const More = ({ href, children }: { href: string; children: ReactNode }) => <Link className="site-more" href={href}>{children} <span aria-hidden="true">→</span></Link>;

type Tone = 'good' | 'warn' | 'bad' | 'neutral' | 'brand';
export const Pill = ({ tone, children }: { tone: Tone; children: ReactNode }) => <span className={`pill ${tone}`}>{children}</span>;

export function Empty({ icon = 'inbox', title, text, action }: { icon?: IconName; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="pp-empty">
      <span className="pp-empty-ico"><Icon n={icon} s={22} /></span>
      <b>{title}</b>{text ? <p className="small muted">{text}</p> : null}{action}
    </div>
  );
}

export function Stat({ label, value, note, tone, icon, href }: { label: string; value: ReactNode; note?: ReactNode; tone?: Tone; icon: IconName; href?: string }) {
  const body = (
    <>
      <span className={`pp-stat-ico${tone ? ` ${tone}` : ''}`}><Icon n={icon} /></span>
      <span className="pp-stat-txt"><span className="small muted">{label}</span><b className="num">{value}</b>{note ? <span className="small muted">{note}</span> : null}</span>
    </>
  );
  return href ? <a className="card pp-stat link" href={href}>{body}</a> : <div className="card pp-stat">{body}</div>;
}

/** Dialog with focus kept inside; closes on Escape or the backdrop. */
export function Modal({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  // Kept in a ref: pages pass a new function on every keystroke, and focus must not jump back to the first field then.
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    (ref.current?.querySelector<HTMLElement>('[data-first-focus]') ?? ref.current?.querySelector<HTMLElement>('input, textarea, select, button:not(.pp-x)'))?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { close.current(); return; }
      if (e.key !== 'Tab') return;
      const all = [...(ref.current?.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled])') ?? [])];
      const first = all[0], last = all[all.length - 1], at = document.activeElement;
      if (!first || !last) return;
      if (!ref.current?.contains(at)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && at === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); prev?.focus(); };
  }, []);
  return (
    <div className="pp-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={ref} className={`pp-modal${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={id}>
        <div className="pp-modal-head"><h2 id={id}>{title}</h2><button className="btn ghost sm pp-x" onClick={onClose} aria-label="Close"><Icon n="close" s={16} /></button></div>
        <div className="pp-modal-body">{children}</div>
        {footer ? <div className="pp-modal-foot">{footer}</div> : null}
      </div>
    </div>
  );
}

/**
 * File picker that keeps the chosen file names; the files themselves are held in lib/uploads.ts and uploaded once the
 * API has recorded them (connected portal only).
 * Files of the wrong type or over the size limit, and files over the count limit, are refused with a message.
 */
export function FilePick({ id, label, hint, files, onChange, required, error, accept, maxMb, maxFiles }: {
  id: string; label: string; hint?: string; files: string[]; onChange: (f: string[]) => void; required?: boolean; error?: string;
  /** Allowed extensions, like ['pdf', 'jpg']. */ accept?: string[]; maxMb?: number; maxFiles?: number;
}) {
  const [refused, setRefused] = useState<string | null>(null);
  const pick = (list: FileList | null) => {
    const problems: string[] = [];
    const ok: string[] = [];
    Array.from(list ?? []).forEach((f) => {
      const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
      if (accept && !accept.includes(ext)) problems.push(`${f.name} is not a ${accept.join(', ').toUpperCase()} file.`);
      else if (maxMb && f.size > maxMb * 1024 * 1024) problems.push(`${f.name} is larger than ${maxMb} MB.`);
      else if (f.size === 0) problems.push(`${f.name} is empty.`);
      else if (!files.includes(f.name) && !ok.includes(f.name)) { ok.push(f.name); rememberFile(f); }
    });
    const room = maxFiles ? Math.max(0, maxFiles - files.length) : ok.length;
    if (ok.length > room) problems.push(`You can add at most ${maxFiles} files. ${ok.length - room} not added.`);
    setRefused(problems.length ? problems.join(' ') : null);
    onChange([...files, ...ok.slice(0, room)]);
  };
  const shown = error ?? refused ?? undefined;
  return (
    <div className={`pp-file${shown ? ' has-error' : ''}`}>
      <div className="pp-file-txt">
        <label htmlFor={id}><b>{label}</b>{required ? null : <span className="af-optional"> (optional)</span>}</label>
        {hint ? <span className="small muted">{hint}</span> : null}
        {files.length ? (
          <ul className="pp-file-list">{files.map((f) => (
            <li key={f}><Icon n="file" s={14} /><span>{f}</span><button type="button" className="btn ghost sm" onClick={() => { setRefused(null); onChange(files.filter((x) => x !== f)); }} aria-label={`Remove ${f}`}><Icon n="close" s={12} /></button></li>
          ))}</ul>
        ) : null}
        {shown ? <span className="af-error" id={`${id}-error`} role="alert">{shown}</span> : null}
      </div>
      <label className="btn sm pp-file-btn">
        <Icon n="cloud" s={15} /> {files.length ? 'Add more' : 'Choose file'}
        <input id={id} type="file" multiple className="sr-only" accept={accept?.map((x) => `.${x}`).join(',')} aria-describedby={shown ? `${id}-error` : undefined}
          onChange={(e) => { pick(e.target.files); e.target.value = ''; }} />
      </label>
    </div>
  );
}

/** Says that something was sent or saved. Only shown once the service has accepted it. */
export const Done = ({ text }: { text: string }) => <div className="af-alert good site-alert" role="status">{text}</div>;

/** Horizontal score bar against a minimum. */
export function ScoreBar({ label, hint, score, min, max, unit }: { label: string; hint?: string; score: number; min: number; max: number; unit: '%' | 'pts' | 'met' }) {
  const pct = Math.max(0, Math.min(100, (score / max) * 100));
  const minPct = (min / max) * 100;
  const ok = score >= min;
  const value = unit === 'met' ? `${score} of ${max} met` : unit === '%' ? `${score}%` : `${score} pts`;
  const need = unit === 'met' ? 'All must be met' : min ? `Minimum ${min}${unit === '%' ? '%' : ' pts'}` : 'Not scored against a minimum';
  return (
    <div className="pp-score">
      <div className="pp-score-top"><b>{label}</b><span className={`num ${ok ? 'good' : 'bad'}`}>{value}</span></div>
      <div className="pp-bar" role="img" aria-label={`${label}: ${value}. ${need}.`}>
        <span className={ok ? 'good' : 'bad'} style={{ width: `${pct}%` }} />
        {min && unit !== 'met' ? <i style={{ left: `${minPct}%` }} /> : null}
      </div>
      <span className="small muted">{need}{hint ? ` · ${hint}` : ''}</span>
    </div>
  );
}
