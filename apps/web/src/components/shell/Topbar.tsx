'use client';
/* eslint-disable @next/next/no-img-element -- static export, small SVG logo */

import { initials } from '@/lib/initials';
import { useRouter } from '@/lib/nav-progress';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SchemeKey } from '@gaf/checklist-schema';
import { Icon, type IconName } from '../Icon';
import Link from 'next/link';
import { usePlatform, useWorkspace } from '@/lib/platform';
import { SCHEMES } from '@/lib/schemes';
import { clearOfflineAccount } from '@/lib/staff';
import { clearSnapshots } from '@/lib/snapshots';
import { authService } from '@gaf/auth';
import { readStorage, writeStorage } from '@/lib/storage';
import { applicationTitle, isOpen } from '@/lib/applications';
import { certificates, invoices } from '@/lib/operations';
import { useNotifications } from '@/lib/notifications';
import { useOps } from '@/lib/ops-store';
import { routes } from '@/lib/routes';
import { useLocalRegister } from '@/lib/register-local';
import { companyState, isActive } from '@/lib/api-data';
import { can, visibleAudits } from '@/lib/access';
import { atName, typeName } from '@/lib/schemes';
import { useTheme, type ThemeChoice } from '@/lib/theme';
import { LANGS } from '@gaf/translations';
import { setLang, useLang, useT } from '@/lib/i18n';

interface Result { k: string; label: string; meta: string; to: string; s: string }
/** Search result groups, by the first letter of the result key. */
const GROUP: Record<string, string> = { a: 'Audits', p: 'Applications', v: 'Ships', z: 'Certificates', n: 'Invoices', c: 'Companies', q: 'Requirements' };

export function Topbar({ scheme, drawer, onOpenDrawer }: { scheme: SchemeKey; drawer: boolean; onOpenDrawer: () => void }) {
  const { S, sd, user, remote, companies } = useWorkspace(scheme);
  const local = useLocalRegister(scheme, S.vessels);
  const companyList = (remote ? companies : local.companies).filter((c) => companyState(c) === 'active');
  const shipList = S.vessels.filter(isActive);
  const lang = useLang();
  const t = useT();
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [act, setAct] = useState(0);
  const [bell, setBell] = useState(false);
  const [acct, setAcct] = useState(false);
  /* Phones: the search is an icon until tapped (UX spec M1). */
  const [searchOpen, setSearchOpen] = useState(false);
  /* The last places opened from the search, shown when it is focused and empty (UX spec A3). */
  const [recent, setRecent] = useState<Result[]>([]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { try { setRecent(JSON.parse(readStorage(`gaf-recent-${scheme}`) ?? '[]')); } catch { setRecent([]); } }, [scheme]);
  const { reset } = usePlatform();
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); input.current?.focus(); setOpen(true); }
      if (e.key === 'Escape') { setOpen(false); setBell(false); setAcct(false); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /* The to-do and account menus close when the person clicks anywhere else on the page. */
  const menus = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!bell && !acct) return;
    const away = (e: PointerEvent) => { if (!menus.current?.contains(e.target as Node)) { setBell(false); setAcct(false); } };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [bell, acct]);

  const { ops } = useOps();
  const needle = q.trim().toLowerCase();
  const results = useMemo<Result[]>(() => !needle ? [] : [
    ...visibleAudits(user, sd.audits).map((a) => {
      const v = S.vessels.find((x) => x.id === a.vesselId)!;
      return { k: `a${a.id}`, label: `${v.name} · ${atName(S, a.auditType)}`, meta: a.ref, to: routes.auditSheet(scheme, a.id), s: `${v.name} ${a.ref} ${v.company}`.toLowerCase() };
    }),
    ...(can(user, 'applications.view') ? sd.applications.filter(isOpen) : []).map((a) => ({ k: `p${a.id}`, label: `${applicationTitle(a)} · application`, meta: a.ref, to: routes.applications(scheme, a.id), s: `${applicationTitle(a)} ${a.company} ${a.ref} ${a.ship?.number ?? ''}`.toLowerCase() })),
    ...(can(user, 'register.view') ? shipList : []).map((v) => ({ k: `v${v.id}`, label: v.name, meta: remote ? v.company : typeName(S, v.type), to: routes.ships(scheme, v.ref), s: `${v.name} ${v.ref} ${v.company} ${typeName(S, v.type)}`.toLowerCase() })),
    /* Certificate and invoice numbers lead to the ship (or company) they belong to. */
    ...(can(user, 'certificates.view') ? certificates(S, ops, sd) : []).map((c) => {
      const v = S.vessels.find((x) => x.id === c.vesselId);
      return { k: `z${c.id}`, label: `${c.no} · certificate`, meta: v?.name ?? c.company, to: v ? routes.ships(scheme, v.ref) : routes.certificates(scheme), s: `${c.no}`.toLowerCase() };
    }),
    ...(can(user, 'invoices.view') ? invoices(S, sd, ops).filter((i) => i.status !== 'To raise') : []).map((i) => {
      const v = S.vessels.find((x) => x.id === i.vesselId);
      return { k: `n${i.id}`, label: `${i.no} · invoice`, meta: v?.name ?? i.company, to: routes.invoices(scheme), s: `${i.no}`.toLowerCase() };
    }),
    ...(can(user, 'register.view') ? companyList : []).map((c) => ({ k: `c${c.id}`, label: c.name, meta: 'Company', to: routes.companies(scheme, c.id), s: `${c.name} ${c.country ?? ''} ${c.vat ?? ''}`.toLowerCase() })),
    ...(can(user, 'checklists.manage') ? sd.questions.map((x) => ({ k: `q${x.id}`, label: x.text, meta: x.code, to: routes.questions(scheme), s: `${x.code} ${x.text}`.toLowerCase() })) : []),
  ].filter((r) => r.s.includes(needle)).slice(0, 8), [needle, sd, S, scheme, user, companyList, shipList, remote, ops]);

  const notes = useNotifications(scheme);

  const pick = (r: Result) => {
    const next = [r, ...recent.filter((x) => x.k !== r.k)].slice(0, 5);
    setRecent(next); writeStorage(`gaf-recent-${scheme}`, JSON.stringify(next)); setSearchOpen(false);
    setQ(''); setOpen(false); (document.activeElement as HTMLElement | null)?.blur(); router.push(r.to); };
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const list = needle ? results : recent;
    if (!list.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setAct((i) => Math.min(list.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAct((i) => Math.max(0, i - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(list[Math.min(act, list.length - 1)]); }
  };
  const themes: [ThemeChoice, IconName, string][] = [['light', 'sun', 'Light theme'], ['dark', 'moon', 'Dark theme'], ['system', 'monitor', 'System theme']];

  return (
    <header className={`topbar${searchOpen ? ' s-open' : ''}`}>
      <button className="hamburger" aria-label="Open menu" aria-controls="side-nav" aria-expanded={drawer} onClick={onOpenDrawer}><Icon n="menu" s={20} /></button>
      <img src="/brand/green-award-symbol-navy.svg" alt="Green Award" className="tb-mark" />
      <div className="search">
        <span className="s-ico"><Icon n="search" s={17} /></span>
        <input ref={input} id="gsearch" aria-label="Search" value={q}
          placeholder={`Search ${[can(user, 'register.view') ? `${S.units.toLowerCase()}, companies` : '', can(user, 'audits.viewAll') || can(user, 'audits.fillOwn') ? S.audits.toLowerCase() : '', can(user, 'applications.view') ? 'applications' : '', can(user, 'checklists.manage') ? 'requirements' : ''].filter(Boolean).join(', ') || 'this scheme'}`}
          role="combobox" aria-expanded={open && (!!needle || recent.length > 0)} aria-controls="gsearch-results" aria-autocomplete="list" aria-activedescendant={open && (needle ? results.length : recent.length) ? `gsr-${Math.min(act, (needle ? results.length : recent.length) - 1)}` : undefined} autoComplete="off"
          onChange={(e) => { setQ(e.target.value); setOpen(true); setAct(0); }}
          onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} onKeyDown={onKeyDown} />
        <span className="kbd"><kbd>Ctrl</kbd><kbd>K</kbd></span>
        {open && !needle && recent.length ? (
          <div className="results" id="gsearch-results" role="listbox" aria-label="Recent">
            <div className="small muted" style={{ padding: '4px 10px' }}>Recent</div>
            {recent.map((r, i) => (
              <button key={r.k} id={`gsr-${i}`} role="option" aria-selected={i === act} tabIndex={-1} className={i === act ? 'act' : ''} onMouseDown={(e) => { e.preventDefault(); pick(r); }}>
                <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.label}</span>
                <span className="small muted mono" style={{ flex: 'none' }}>{r.meta}</span>
              </button>
            ))}
          </div>
        ) : null}
        {open && needle ? (
          <div className="results" id="gsearch-results" role="listbox" aria-label="Search results">
            {results.length ? results.map((r, i) => (
              <div key={r.k} style={{ display: 'contents' }}>
              {i === 0 || r.k[0] !== results[i - 1].k[0] ? <div className="small muted" style={{ padding: '6px 10px 2px' }}>{GROUP[r.k[0]] ?? ''}</div> : null}
              <button id={`gsr-${i}`} role="option" aria-selected={i === act} tabIndex={-1} className={i === act ? 'act' : ''} onMouseDown={(e) => { e.preventDefault(); pick(r); }}>
                <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.label}</span>
                <span className="small muted mono" style={{ flex: 'none' }}>{r.meta}</span>
              </button>
              </div>
            )) : <div className="small muted" style={{ padding: '8px 10px' }}>No matches in the {S.name} scheme.</div>}
          </div>
        ) : null}
      </div>
      <div className="tb-right">
        <button className="bell tb-search-btn" aria-label="Search" aria-expanded={searchOpen} onClick={() => { setSearchOpen((o) => !o); setTimeout(() => input.current?.focus(), 0); }}><Icon n="search" s={19} /></button>
        <div ref={menus} style={{ display: 'contents' }}>
        <div style={{ position: 'relative' }}>
          <button className="bell" aria-label={`To do, ${notes.length} item${notes.length === 1 ? '' : 's'}`} title="To do" aria-expanded={bell} onClick={() => { setBell(!bell); setAcct(false); }}><Icon n="bell" s={19} />{notes.length ? <i /> : null}</button>
          {bell ? (
            <div className="menu pop bell-list" role="menu">
              {notes.length ? notes.map((n) => (
                <button key={n.key} role="menuitem" onClick={() => { setBell(false); router.push(n.href); }}><span style={{ fontWeight: 600 }}>{n.title}</span><span className="small muted">{n.text}</span></button>
              )) : <div className="small muted" style={{ padding: '8px 10px' }}>Nothing needs your attention.</div>}
            </div>
          ) : null}
        </div>
        {/* Account menu (UX spec A3): language, theme, scheme switch and sign out, out of the top bar's main space. */}
        <div style={{ position: 'relative' }}>
          <button className="tb-avatar" aria-label="Account menu" title={user.name} aria-expanded={acct} onClick={() => { setAcct(!acct); setBell(false); }}>
            <span className="avatar">{initials(user.name)}</span>
          </button>
          {acct ? (
            <div className="menu pop acct" role="menu" aria-label="Account">
              <div className="acct-head"><b style={{ display: 'block' }}>{user.name}</b><span className="small muted">{user.role}</span></div>
              <label className="acct-row">{t('lang.label')}
                <select className="input" value={lang} onChange={(e) => setLang(e.target.value as typeof lang)}>
                  {LANGS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
                </select>
              </label>
              <div className="acct-row"><span>Theme</span>
                <div className="iconseg" role="radiogroup" aria-label="Theme">
                  {themes.map(([k, ic, label]) => (
                    <button key={k} role="radio" aria-checked={theme === k} aria-label={label} title={label} className={theme === k ? 'on' : ''} onClick={() => setTheme(k)}><Icon n={ic} s={16} /></button>
                  ))}
                </div>
              </div>
              {(() => { const other = user.schemes.find((k) => k !== scheme); return other ? <Link role="menuitem" className="menu-link" href={routes.dashboard(other)} onClick={() => setAcct(false)}><Icon n="swap" s={16} />Switch to {SCHEMES[other].name}</Link> : null; })()}
              {/* Only where the screens show sample data: in live use this would put sample audits on the screen. */}
              {!remote ? <button role="menuitem" className="mi" onClick={() => { setAcct(false); reset(); }}><Icon n="reset" s={16} />Reset sample data</button> : null}
              {user.id.startsWith('preview-')
                ? <Link role="menuitem" className="menu-link" href="/preview/" onClick={() => setAcct(false)}><Icon n="logout" s={16} />Exit preview</Link>
                : <Link role="menuitem" className="menu-link" href="/sign-in/" onClick={() => { setAcct(false); void clearSnapshots(); clearOfflineAccount(); void authService.signOut(); }}><Icon n="logout" s={16} />{t('nav.signOut')}</Link>}
            </div>
          ) : null}
        </div>
        </div>
      </div>
    </header>
  );
}
