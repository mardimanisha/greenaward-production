'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useRouter } from '@/lib/nav-progress';
import { Fragment, useEffect, useState, type ReactNode } from 'react';
import type { SchemeKey } from '@gaf/checklist-schema';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { PeekContext } from './peek';
import { AdminSection, AdminSlot } from './admin';
import { Loader } from '@/components/Loader';
import { usePlatform } from '@/lib/platform';
import { pageFromPath, routes, type PageId } from '@/lib/routes';
import { canOpen } from '@/lib/access';
import { SCHEMES } from '@/lib/schemes';
import { roleName, VISIBLE_ROLES, type RoleId } from '@/lib/staff';

import { readStorage, writeStorage } from '@/lib/storage';
import { useMedia } from '@/lib/use-media';
import { useLang } from '@/lib/i18n';

/** Sidebar + top bar for one workspace (/sea or /inland). On phones the sidebar becomes a drawer. */
export function WorkspaceShell({ scheme, children }: { scheme: SchemeKey; children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, switchRole } = usePlatform();
  const allowed = user.schemes.includes(scheme);
  const page = pageFromPath(pathname);
  const lang = useLang();
  const mobile = useMedia('(max-width: 820px)');

  // Staff only see the workspaces they were approved for; send them to their own.
  useEffect(() => { if (!allowed) router.replace(routes.dashboard(user.schemes[0])); }, [allowed, router, user.schemes]);
  const [drawer, setDrawer] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [peek, setPeek] = useState<PageId | null>(null);
  const [adminSlot, setAdminSlot] = useState<HTMLElement | null>(null);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setCollapsed(readStorage('gaf-side') === '1'); }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (!mobile) setDrawer(false); }, [mobile]);
  useEffect(() => {
    document.body.style.overflow = drawer ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [drawer]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrawer(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const toggleCollapse = () => setCollapsed((c) => { writeStorage('gaf-side', c ? '0' : '1'); return !c; });
  /* Clicking any icon in the collapsed rail opens the full sidebar again. */
  const expand = () => { if (collapsed && !mobile) { setCollapsed(false); writeStorage('gaf-side', '0'); } };
  const navigate = () => { setDrawer(false); expand(); };

  if (!allowed) return <Loader label={`Opening ${SCHEMES[user.schemes[0]].name}`} />;
  const blocked = !canOpen(user, page);

  return (
    <PeekContext.Provider value={{ peek, setPeek }}>
      <a className="skip" href="#main">Skip to content</a>
      <div className={`shell ws-${scheme}${collapsed && !mobile ? ' collapsed' : ''}`}>
        {drawer ? <button className="side-backdrop" aria-label="Close menu" onClick={() => setDrawer(false)} /> : null}
        <Sidebar scheme={scheme} active={page} open={drawer} collapsed={collapsed}
          onClose={() => setDrawer(false)} onToggleCollapse={toggleCollapse} onNavigate={navigate} onExpand={expand} />
        <div className="main">
          {user.id.startsWith('preview-') ? (
            <div className="preview-bar" role="status">
              <span><b>Role preview</b> · real ships, companies and certificates; other records are samples · not signed in</span>
              <label className="small">View as{' '}
                <select className="input" value={user.roles[0]} onChange={(e) => {
                  // Switch in place: the data is already loaded, so only the dashboard of the new role is drawn.
                  switchRole(e.target.value as RoleId);
                  router.push(routes.dashboard(scheme));
                }}>
                  {VISIBLE_ROLES.map((r) => <option key={r.id} value={r.id}>{roleName(r.id, [scheme])}</option>)}
                </select>
              </label>
              <Link className="btn sm" href="/preview/">Exit preview</Link>
            </div>
          ) : null}
          <Topbar scheme={scheme} drawer={drawer} onOpenDrawer={() => setDrawer(true)} />
          {/* Only the audit sheet is translated so far; the other pages are English whatever language the menu is in. */}
          <main className="page" id="main" tabIndex={-1} lang={lang !== 'en' && !pathname.includes('/audits/sheet') ? 'en' : undefined}>
            {blocked ? (
              <div className="empty card" role="alert">
                <b>This page is not part of your role.</b> Your role ({user.role}) does not include it. Ask an administrator if you need it.{' '}
                <Link className="btn sm" href={routes.dashboard(scheme)}>Back to the {SCHEMES[scheme].name} dashboard</Link>
              </div>
            ) : (
              <AdminSlot.Provider value={adminSlot}>
                {user.admin ? <AdminSection scheme={scheme} page={page} slotRef={setAdminSlot} /> : null}
                {/* A new role in the preview starts each page fresh (filters, open drawers). */}
                <Fragment key={user.id}>{children}</Fragment>
              </AdminSlot.Provider>
            )}
          </main>
        </div>
      </div>
    </PeekContext.Provider>
  );
}
