'use client';
/* eslint-disable @next/next/no-img-element -- static export, small SVG logo */

import Link from 'next/link';
import { useContext, useEffect, useMemo, useRef } from 'react';
import type { SchemeKey } from '@gaf/checklist-schema';
import { Icon, type IconName } from '../Icon';
import { PeekContext } from './peek';
import { useWorkspace } from '@/lib/platform';
import { allFindings, countGaps } from '@/lib/findings';
import { isOpen } from '@/lib/applications';
import { routes, type PageId } from '@/lib/routes';
import { attends, canOpen, PAGE_SCHEME, seesAudit, visibleAudits } from '@/lib/access';
import { certificates, certStatus, dueList, invoices } from '@/lib/operations';
import { extensions } from '@/lib/extensions';
import { useOps } from '@/lib/ops-store';
import { useLocalRegister } from '@/lib/register-local';
import { companyState, isActive } from '@/lib/api-data';
import { useStaff } from '@/lib/staff';
import { useLang, useT } from '@/lib/i18n';

interface NavItem { id: PageId; label: string; icon: IconName; href: string; badge?: number | string; /** What the number counts, for screen readers and the tooltip. */ counts?: string; tone?: string; ico?: string }

export function Sidebar({ scheme, active, open, collapsed, onClose, onToggleCollapse, onNavigate, onExpand }: {
  scheme: SchemeKey; active: PageId; open: boolean; collapsed: boolean;
  onClose: () => void; onToggleCollapse: () => void; onNavigate: () => void; onExpand: () => void;
}) {
  const { S, sd, ix, user, remote, companies } = useWorkspace(scheme);
  const local = useLocalRegister(scheme, S.vessels);
  const companyCount = (remote ? companies : local.companies).filter((c) => companyState(c) === 'active').length;
  const label = scheme === 'sea' ? 'Seagoing' : 'Inland';
  const { peek } = useContext(PeekContext);
  const findings = useMemo(() => allFindings(S, sd, ix).filter((f) => seesAudit(user, f.audit)).length, [S, sd, ix, user]);
  const gaps = countGaps(S, sd);
  const open_ = visibleAudits(user, sd.audits).filter((a) => a.status !== 'Approved').length;
  const { users: staff } = useStaff();
  const requests = staff.filter((u) => u.status === 'Requested' && u.schemes.includes(scheme)).length;
  const { ops } = useOps();
  const overdue = useMemo(() => (canOpen(user, 'due') ? dueList(S, sd, ops).filter((d) => d.overdue).length : 0), [S, sd, ops, user]);
  const expiring = useMemo(() => certificates(S, ops, sd).filter((c) => ['Expiring', 'Expired', 'Extended'].includes(certStatus(c))).length, [S, ops, sd]);
  const toRaise = useMemo(() => invoices(S, sd, ops).filter((i) => i.status === 'To raise').length + extensions(S, sd, ops).filter((e) => e.status === 'To check').length, [S, sd, ops]);

  const t = useT();
  const lang = useLang();
  const audits = t(`${scheme}.audits`);
  // Menu order follows the daily work (UX spec A1): Work, then audits, certification, register, insights, and one Settings entry.
  const allGroups: { label: string; items: NavItem[] }[] = [
    { label: t('nav.work'), items: [
      { id: 'dashboard', label: t('nav.dashboard'), icon: 'grid', href: routes.dashboard(scheme) },
      { id: 'applications', label: t('nav.applications'), icon: 'inbox', href: routes.applications(scheme), badge: sd.applications.filter(isOpen).length || '', counts: 'open applications', tone: 'warn' },
      // Planning is hidden for now (its page still opens at /<scheme>/planning/). To show it again, add:
      // { id: 'planning', label: t('nav.planning'), icon: 'users', href: routes.planning(scheme) },
    ] },
    { label: audits, items: [
      { id: 'audits', label: canOpen(user, 'audits') && !user.perms.includes('audits.viewAll') ? t('nav.my', { items: lang === 'de' ? audits : audits.toLowerCase() }) : audits, icon: 'clipboard', href: routes.audits(scheme), badge: open_, counts: `open ${S.audits.toLowerCase()}` },
      { id: 'due', label: t('nav.due'), icon: 'calendar', href: routes.due(scheme), badge: overdue || '', counts: `${S.units.toLowerCase()} overdue`, tone: 'bad' },
      // Reports before findings, so the menu follows the work: the report is written, then its findings are followed up.
      { id: 'reports', label: t(`${scheme}.reports`), icon: 'file', href: routes.reports(scheme) },
      { id: 'findings', label: t('nav.findings'), icon: 'alert', href: routes.findings(scheme), badge: findings, counts: 'open findings', tone: 'bad', ico: 'warn' },
      // Only for people who have audits assigned to them (UX spec A7).
      ...(sd.audits.some((a) => attends(a, user.name)) ? [{ id: 'sync' as PageId, label: t('nav.sync'), icon: 'cloud' as IconName, href: routes.sync(scheme) }] : []),
    ] },
    // Invoices first: a certificate is sent only once its invoice is paid.
    { label: t('nav.certification'), items: [
      { id: 'invoices', label: t('nav.invoices'), icon: 'coin', href: routes.invoices(scheme), badge: toRaise || '', counts: 'invoices to raise and extensions to check', tone: 'warn' },
      { id: 'certificates', label: t('nav.certificates'), icon: 'award', href: routes.certificates(scheme), badge: expiring || '', counts: 'certificates expiring, expired or extended', tone: 'warn' },
      { id: 'shipwaste', label: t('nav.shipWaste'), icon: 'leaf', href: routes.shipWaste(scheme) },
      { id: 'reminders', label: t('nav.reminders'), icon: 'bell', href: routes.reminders(scheme) },
    ] },
    { label: t('nav.register'), items: [
      { id: 'ships', label: t(`${scheme}.units`), icon: 'ship', href: routes.ships(scheme), badge: S.vessels.filter(isActive).length, counts: S.units.toLowerCase() },
      { id: 'companies', label: t('nav.companies'), icon: 'building', href: routes.companies(scheme), badge: companyCount, counts: 'companies' },
      { id: 'incentives', label: t('nav.incentives'), icon: 'award', href: routes.incentives(scheme) },
    ] },
    { label: t('nav.insights'), items: [
      { id: 'statistics', label: t('nav.statistics'), icon: 'chart', href: routes.statistics(scheme) },
      { id: 'co2', label: t('nav.co2'), icon: 'leaf', href: routes.co2(scheme) },
    ] },
    // The admin pages (question bank, builder, checklists, matrix, types, users) and tariffs sit behind one entry.
    { label: '', items: [
      { id: 'settings', label: t('nav.settings'), icon: 'gear', href: routes.settings(scheme), badge: (canOpen(user, 'matrix') ? gaps : 0) + (canOpen(user, 'users') ? requests : 0) || '', counts: 'checklists not assigned and access requests', tone: 'warn' },
    ] },
  ];
  if (scheme === 'inland') {
    /* Inland starts from what is due, then the inspections and planning one; and a certificate comes before its invoice. */
    const first = (id: PageId, before: PageId) => {
      const g = allGroups.find((x) => x.items.some((it) => it.id === id))!;
      const [it] = g.items.splice(g.items.findIndex((x) => x.id === id), 1);
      g.items.splice(g.items.findIndex((x) => x.id === before), 0, it!);
    };
    first('due', 'audits');
    first('certificates', 'invoices');
  }
  // Certification works from the companies and ships all day: for those roles the register comes right after the overview.
  if (user.roles.some((r) => r === 'cert-manager' || r === 'cert-officer')) {
    const at = allGroups.findIndex((g) => g.items.some((it) => it.id === 'companies'));
    allGroups.splice(1, 0, ...allGroups.splice(at, 1));
  }
  // Each person only sees the pages their roles include; empty groups disappear.
  const groups = allGroups.map((g) => ({ ...g, items: g.items.filter((it) => canOpen(user, it.id) && (!PAGE_SCHEME[it.id] || PAGE_SCHEME[it.id] === scheme)) })).filter((g) => g.items.length);

  /* The switch stays on the same page of the other scheme where that page exists, and otherwise opens its dashboard. */
  const schemeHref = (to: SchemeKey) => {
    const here = groups.flatMap((g) => g.items).find((it) => it.id === active);
    return here && !PAGE_SCHEME[here.id] ? here.href.replace(`/${scheme}/`, `/${to}/`) : routes.dashboard(to);
  };

  /* On a low screen the menu scrolls: the open page, and the item of the card under the mouse, are always in view. */
  const side = useRef<HTMLElement>(null);
  useEffect(() => {
    const box = side.current, item = box?.querySelector<HTMLElement>(peek ? 'a.nav.peek' : 'a.nav.on');
    if (!box || !item || item.closest('.nav-foot')) return;
    const b = box.getBoundingClientRect(), r = item.getBoundingClientRect();
    const foot = box.querySelector('.nav-foot')?.getBoundingClientRect().height ?? 0;
    const below = r.bottom + 8 - (b.bottom - foot), above = b.top + 8 - r.top;
    if (below > 0) box.scrollTop += below; else if (above > 0) box.scrollTop -= above;
  }, [peek, active, open]);

  return (
    <aside ref={side} className={`side${open ? ' open' : ''}`} id="side-nav" aria-label={`${S.name} navigation`}>
      <div className="logo-row" title="Green Award">
        <img src="/brand/green-award-symbol-white.svg" alt="Green Award logo" className="logo-mark" />
        <span className="t">Green Award</span>
        <button className="collapse-btn" onClick={onToggleCollapse} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}><Icon n={collapsed ? 'chevR' : 'chevL'} s={16} /></button>
        <button className="drawer-close" aria-label="Close menu" onClick={onClose}><Icon n="close" s={20} /></button>
      </div>
      {collapsed ? (
        <button className="ws-badge" title={`${label}: expand sidebar`} aria-label="Expand sidebar" onClick={onExpand}><span className="dot" /><div><b>{label}</b></div></button>
      ) : user.schemes.length > 1 ? (
        <div className="ws-seg" role="group" aria-label="Scheme">
          {(['sea', 'inland'] as const).map((k) => (
            <Link key={k} href={schemeHref(k)} aria-current={k === scheme ? 'true' : undefined} className={k === scheme ? 'on' : undefined}
              onClick={(e) => { if (k === scheme) e.preventDefault(); else onNavigate(); }}>{k === 'sea' ? 'Seagoing' : 'Inland'}</Link>
          ))}
        </div>
      ) : (
        <div className="ws-badge" title={label}>
          <span className="dot" /><div><b>{label}</b></div>
        </div>
      )}
      <nav>
        {groups.map((g) => (
          <div key={g.label || g.items[0].id} className={g.label ? undefined : 'nav-foot'} style={g.label ? { display: 'contents' } : undefined}>
            {g.label ? <div className="grp">{g.label}</div> : null}
            {g.items.map((it) => (
              <Link key={it.id} href={it.href} title={it.label} aria-current={active === it.id ? 'page' : undefined} className={`nav${active === it.id ? ' on' : ''}${peek === it.id ? ' peek' : ''}`} onClick={onNavigate}>
                <span className={`ico ${it.ico ?? ''}`}><Icon n={it.icon} s={16} /></span>
                <span className="lbl">{it.label}</span>
                {it.badge ? <span className={`badge ${it.tone ?? ''}`} title={it.counts ? `${it.badge} ${it.counts}` : undefined}>{it.badge}{it.counts ? <span className="sr-only"> {it.counts}</span> : null}</span> : null}
              </Link>
            ))}
          </div>
        ))}
      </nav>
    </aside>
  );
}
