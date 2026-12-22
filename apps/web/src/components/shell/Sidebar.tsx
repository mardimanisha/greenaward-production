'use client';
/* eslint-disable @next/next/no-img-element -- static export, small SVG logo */

import Link from 'next/link';
import { useContext, useMemo, useState } from 'react';
import type { SchemeKey } from '@gaf/checklist-schema';
import { Icon, type IconName } from '../Icon';
import { PeekContext } from './peek';
import { useWorkspace, usePlatform } from '@/lib/platform';
import { allFindings, countGaps } from '@/lib/findings';
import { isOpen } from '@/lib/applications';
import { routes, type PageId } from '@/lib/routes';
import { canOpen, PAGE_SCHEME, seesAudit, visibleAudits } from '@/lib/access';
import { families } from '@/lib/checklists';
import { certificates, certStatus, dueList, invoices } from '@/lib/operations';
import { extensions } from '@/lib/extensions';
import { useOps } from '@/lib/ops-store';
import { useLocalRegister } from '@/lib/register-local';
import { companyState, isActive } from '@/lib/api-data';
import { SCHEMES } from '@/lib/schemes';
import { clearOfflineAccount, useStaff } from '@/lib/staff';
import { clearSnapshots } from '@/lib/snapshots';
import { useLang, useT } from '@/lib/i18n';
import { authService } from '@gaf/auth';

interface NavItem { id: PageId; label: string; icon: IconName; href: string; badge?: number | string; /** What the number counts, for screen readers and the tooltip. */ counts?: string; tone?: string; ico?: string }

export function Sidebar({ scheme, active, open, collapsed, onClose, onToggleCollapse, onNavigate, onExpand }: {
  scheme: SchemeKey; active: PageId; open: boolean; collapsed: boolean;
  onClose: () => void; onToggleCollapse: () => void; onNavigate: () => void; onExpand: () => void;
}) {
  const { S, sd, ix, user, remote, companies } = useWorkspace(scheme);
  const local = useLocalRegister(scheme, S.vessels);
  const companyCount = (remote ? companies : local.companies).filter((c) => companyState(c) === 'active').length;
  const { reset } = usePlatform();
  const [menu, setMenu] = useState(false);
  const label = scheme === 'sea' ? 'Seagoing' : 'Inland';
  const { peek } = useContext(PeekContext);
  const findings = useMemo(() => allFindings(S, sd, ix).filter((f) => seesAudit(user, f.audit)).length, [S, sd, ix, user]);
  const gaps = countGaps(S, sd);
  const open_ = visibleAudits(user, sd.audits).filter((a) => a.status !== 'Approved').length;
  const other = user.schemes.find((k) => k !== scheme);
  const initials = user.name.split(' ').map((p) => p[0]).join('').slice(0, 2);
  const { users: staff } = useStaff();
  const requests = staff.filter((u) => u.status === 'Requested' && u.schemes.includes(scheme)).length;
  const { ops } = useOps();
  const overdue = useMemo(() => (canOpen(user, 'due') ? dueList(S, sd, ops).filter((d) => d.overdue).length : 0), [S, sd, ops, user]);
  const expiring = useMemo(() => certificates(S, ops, sd).filter((c) => ['Expiring', 'Expired', 'Extended'].includes(certStatus(c))).length, [S, ops, sd]);
  const toRaise = useMemo(() => invoices(S, sd, ops).filter((i) => i.status === 'To raise').length + extensions(S, sd, ops).filter((e) => e.status === 'To check').length, [S, sd, ops]);

  const t = useT();
  const lang = useLang();
  const audits = t(`${scheme}.audits`), audit = t(`${scheme}.audit`);
  const allGroups: { label: string; items: NavItem[] }[] = [
    { label: t('nav.overview'), items: [
      { id: 'dashboard', label: t('nav.dashboard'), icon: 'grid', href: routes.dashboard(scheme) },
      { id: 'applications', label: t('nav.applications'), icon: 'inbox', href: routes.applications(scheme), badge: sd.applications.filter(isOpen).length || '', counts: 'open applications', tone: 'warn' },
    ] },
    { label: audits, items: [
      { id: 'audits', label: canOpen(user, 'audits') && !user.perms.includes('audits.viewAll') ? t('nav.my', { items: lang === 'de' ? audits : audits.toLowerCase() }) : audits, icon: 'clipboard', href: routes.audits(scheme), badge: open_, counts: `open ${S.audits.toLowerCase()}` },
      // Due and overdue, then planning: the menu follows the work (see what is due, plan it, check who is free).
      { id: 'due', label: t('nav.due'), icon: 'calendar', href: routes.due(scheme), badge: overdue || '', counts: `${S.units.toLowerCase()} overdue`, tone: 'bad' },
      { id: 'new', label: t('nav.plan', { item: lang === 'de' ? audit : audit.toLowerCase() }), icon: 'plus', href: routes.newAudit(scheme) },
      { id: 'planning', label: t('nav.planning'), icon: 'users', href: routes.planning(scheme) },
      // Reports before findings, so the menu follows the work: the report is written, then its findings are followed up.
      { id: 'reports', label: t('nav.reports'), icon: 'file', href: routes.reports(scheme) },
      { id: 'findings', label: t('nav.findings'), icon: 'alert', href: routes.findings(scheme), badge: findings, counts: 'open findings', tone: 'bad', ico: 'warn' },
      { id: 'sync', label: t('nav.sync'), icon: 'cloud', href: routes.sync(scheme) },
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
    { label: t('nav.checklistAdmin'), items: [
      { id: 'questions' as PageId, label: t('nav.questions'), icon: 'book' as IconName, href: routes.questions(scheme), badge: sd.questions.filter((x) => !x.inactive).length, counts: 'requirements' },
      { id: 'builder' as PageId, label: t('nav.builder'), icon: 'layers' as IconName, href: routes.builder(scheme) },
      { id: 'checklists' as PageId, label: t('nav.checklists'), icon: 'list' as IconName, href: routes.checklists(scheme), badge: families(sd.checklists).filter((f) => !f.removed).length, counts: 'checklists' },
      { id: 'matrix' as PageId, label: t('nav.matrix'), icon: 'table' as IconName, href: routes.matrix(scheme), badge: gaps || '', counts: `${S.unit.toLowerCase()} and ${S.audit.toLowerCase()} types without a checklist`, tone: 'warn' },
    ] }, { label: t('nav.administration'), items: [
      { id: 'users' as PageId, label: t('nav.users'), icon: 'users' as IconName, href: routes.users(scheme), badge: requests || '', counts: 'access requests', tone: 'warn' },
      // Not used from day to day, so last in the menu.
      { id: 'types' as PageId, label: t(`nav.types.${scheme}`), icon: 'info' as IconName, href: routes.types(scheme) },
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

  return (
    <aside className={`side${open ? ' open' : ''}`} id="side-nav" aria-label={`${S.name} navigation`}>
      <div className="logo-row" title="Green Award">
        <img src="/brand/green-award-logo.svg" alt="Green Award logo" className="logo-mark" />
        <span className="t">Green Award</span>
        <button className="collapse-btn" onClick={onToggleCollapse} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}><Icon n={collapsed ? 'chevR' : 'chevL'} s={16} /></button>
        <button className="drawer-close" aria-label="Close menu" onClick={onClose}><Icon n="close" s={20} /></button>
      </div>
      {collapsed ? (
        <button className="ws-badge" title={`${label}: expand sidebar`} aria-label="Expand sidebar" onClick={onExpand}><span className="dot" /><div><b>{label}</b></div></button>
      ) : (
        <div className="ws-badge" title={label}>
          <span className="dot" /><div><b>{label}</b></div>
        </div>
      )}
      <nav>
        {groups.map((g) => (
          <div key={g.label} style={{ display: 'contents' }}>
            <div className="grp">{g.label}</div>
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
      <div className="side-foot">
        <a className="pub" href={S.site} target="_blank" rel="noopener noreferrer" title="Public site"><span>Public site</span><Icon n="external" s={15} /></a>
        {menu ? (
          <div className="menu" role="menu">
            {other ? <Link role="menuitem" className="menu-link" href={routes.dashboard(other)} onClick={() => { setMenu(false); onNavigate(); }}><Icon n="swap" s={16} />Switch to {SCHEMES[other].name}</Link> : null}
            {/* Only where the screens show sample data: in live use this would put sample audits on the screen. */}
            {!remote ? <button role="menuitem" onClick={() => { setMenu(false); onNavigate(); reset(); }}><Icon n="reset" s={16} />Reset sample data</button> : null}
            {user.id.startsWith('preview-')
              ? <Link role="menuitem" className="menu-link" href="/preview/" onClick={() => { setMenu(false); onNavigate(); }}><Icon n="logout" s={16} />Exit preview</Link>
              : <Link role="menuitem" className="menu-link" href="/sign-in/" onClick={() => { setMenu(false); onNavigate(); void clearSnapshots(); clearOfflineAccount(); void authService.signOut(); }}><Icon n="logout" s={16} />{t('nav.signOut')}</Link>}
          </div>
        ) : null}
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <button className="user" onClick={() => { onExpand(); setMenu(!menu); }} aria-expanded={menu} title="Account menu">
            <span className="avatar">{initials}</span>
            <div style={{ minWidth: 0 }}><span className="nm">{user.name}</span><span className="rl">{user.role}</span></div>
          </button>
          <button className="more-btn" onClick={() => { onExpand(); setMenu(!menu); }} aria-expanded={menu} aria-label="Account options" title="Account options"><Icon n="dots" s={18} /></button>
        </div>
      </div>
    </aside>
  );
}
