'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { Audit, SchemeKey } from '@gaf/checklist-schema';
import type { UiKey } from '@gaf/translations';
import { Icon, type IconName } from '@/components/Icon';
import { docState } from '@/lib/audit-documents';
import type { ReportState } from '@/lib/ops-store';
import { fmtDate } from '@/lib/format';
import { routes } from '@/lib/routes';
import type { SchemeConfig } from '@/lib/schemes';
import { useT } from '@/lib/i18n';
import { DOC_KINDS, docName, type DocKind } from '@/features/operations/reportKinds';

export type AuditTab = 'overview' | 'checklist' | 'documents' | 'findings' | 'history';
export const SHEET_TABS: AuditTab[] = ['checklist', 'documents', 'findings', 'history'];
const TAB_KEY: Record<AuditTab, UiKey> = { overview: 'sheet.tabOverview', checklist: 'sheet.tabChecklist', documents: 'sheet.tabDocuments', findings: 'sheet.tabFindings', history: 'sheet.tabHistory' };

/** SSA for a ship survey, OAA for an office audit, nothing for an inland inspection. */
export const assignmentCode = (S: SchemeConfig, a: Pick<Audit, 'auditType'>) => (S.key === 'inland' ? '' : a.auditType === 'office' ? 'OAA' : 'SSA');

/**
 * The pages of one audit as one tab bar (UX spec E2): Overview (the assignment, SSA/OAA) · Checklist · Documents ·
 * Findings · History. On the sheet the last four switch in place (`onPick`); elsewhere they link to the sheet.
 */
export function AuditTabs({ S, scheme, audit, current, counts, onPick }: {
  S: SchemeConfig; scheme: SchemeKey; audit: Audit; current: AuditTab;
  counts?: Partial<Record<AuditTab, number>>; onPick?: (t: AuditTab) => void;
}) {
  const t = useT();
  const code = assignmentCode(S, audit);
  const label = (k: AuditTab) => (
    <>{t(TAB_KEY[k])}{k === 'overview' && code ? ` (${code})` : ''}{counts?.[k] ? <span className="sheet-tab-n">{counts[k]}</span> : null}</>
  );
  return (
    <nav className="sheet-tabs" aria-label={t('sheet.tabsLabel')}>
      {(['overview', ...SHEET_TABS] as AuditTab[]).map((k) => {
        const on = k === current;
        if (k === 'overview') return <Link key={k} href={routes.brief(scheme, audit.id)} className={on ? 'on' : ''} aria-current={on ? 'page' : undefined}>{label(k)}</Link>;
        if (onPick) return <button key={k} type="button" className={on ? 'on' : ''} aria-current={on ? 'page' : undefined} onClick={() => onPick(k)}>{label(k)}</button>;
        return <Link key={k} href={`${routes.auditSheet(scheme, audit.id)}${k === 'checklist' ? '' : `&tab=${k}`}`} className={on ? 'on' : ''}>{label(k)}</Link>;
      })}
    </nav>
  );
}

const WHEN: Record<DocKind, string> = { agenda: 'Before the visit', note: 'At the end of the visit', report: 'After approval', letter: 'After approval' };
const ACTION_KEY = { prepare: 'doc.prepare', continue: 'doc.continue', view: 'doc.view' } as const;

/** The audit's documents, each with its own state (Not started · Draft · Final · Sent) and the action that fits. */
export function DocumentRows({ S, scheme, audit, st }: { S: SchemeConfig; scheme: SchemeKey; audit: Audit; st: ReportState }) {
  const t = useT();
  return (
    <div className="doc-rows">
      {DOC_KINDS.filter((k) => k !== 'letter').map((k) => {
        const done = st[k];
        const d = docState(audit, k, done);
        return (
          <div key={k} className="doc-row">
            <div className="doc-row-t"><b>{docName(S, audit, k)}</b><span className="small muted">{done ? fmtDate(done) : d.why ?? WHEN[k]}</span></div>
            <span className={`pill status ${d.tone}`}>{t(`doc.${d.state}`)}</span>
            {d.action ? <Link className={`btn sm${d.action === 'continue' ? ' primary' : ''}`} href={routes.reportDoc(scheme, audit.id, k)}>{t(ACTION_KEY[d.action])}</Link> : <span className="doc-row-gap" aria-hidden="true" />}
          </div>
        );
      })}
    </div>
  );
}

export interface MenuItem { label: string; onSelect?: () => void; href?: string; icon?: IconName }

/** A labelled drop-down menu button ("Print ▾"), keyboard usable like RowMenu. */
export function MenuButton({ label, icon, items, className = 'btn' }: { label: string; icon?: IconName; items: MenuItem[]; className?: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); box.current?.querySelector<HTMLButtonElement>('button')?.focus(); } };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    box.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus();
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key); };
  }, [open]);
  const move = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const all = [...(box.current?.querySelectorAll<HTMLElement>('[role=menuitem]') ?? [])];
    const at = all.indexOf(document.activeElement as HTMLElement);
    all[(at + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]?.focus();
  };
  return (
    <div className="rowmenu menubtn" ref={box} onKeyDown={move}>
      <button type="button" className={className} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {icon ? <Icon n={icon} s={15} /> : null}{label}<Icon n="caretD" s={14} />
      </button>
      {open ? (
        <div className="rowmenu-list" role="menu" aria-label={label}>
          {items.map((i) => i.href
            ? <Link key={i.label} role="menuitem" className="rowmenu-item" href={i.href} onClick={() => setOpen(false)}><span>{i.label}</span></Link>
            : <button key={i.label} type="button" role="menuitem" className="rowmenu-item" onClick={() => { setOpen(false); i.onSelect?.(); }}><span>{i.label}</span></button>)}
        </div>
      ) : null}
    </div>
  );
}
