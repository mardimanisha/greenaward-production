'use client';
/* eslint-disable @next/next/no-img-element -- static export, small SVG logo */

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { authService, readSession, type Session } from '@gaf/auth';
import { clearPortalData, daysUntil, dismissError, invoiceOverdue, LIVE, orgOf, usePortalData, type PortalData, type WorkspaceData } from '@/lib/data';
import { WORKSPACES, type SchemeKey, type Workspace } from '@/lib/workspaces';
import { Icon } from './Icon';

/** `all.organisation` is the company of the current workspace. */
interface Ctx { W: Workspace; d: WorkspaceData; all: PortalData; session: Session }
const PortalCtx = createContext<Ctx | null>(null);

/** The current workspace, its records and the signed-in person. Only inside PortalShell. */
export function usePortal(): Ctx {
  const c = useContext(PortalCtx);
  if (!c) throw new Error('usePortal is used outside PortalShell');
  return c;
}

export const LAST_WORKSPACE = 'gaf-portal-workspace';

/** What needs the client's action, for the menu counts and the home page. */
export function attention(d: WorkspaceData) {
  return {
    audits: d.audits.filter((a) => a.status === 'proposed').length,
    findings: d.findings.filter((f) => f.status === 'open').length,
    applications: d.applications.filter((a) => a.status === 'action').length,
    invoices: d.invoices.filter(invoiceOverdue).length,
    certificates: d.certificates.filter((c) => { const n = daysUntil(c.expires); return n >= 0 && n <= 90; }).length,
  };
}

interface Link_ { href: string; label: string; count?: number }
interface Section { href: string; label: string; match: string[]; count?: number; sub?: Link_[] }

/**
 * The portal is laid out like greenaward.org: a grey service bar, the main menu with the logo hanging on the right,
 * a section menu under it, and the site footer with the switch to the other workspace.
 */
export function PortalShell({ scheme, children }: { scheme: SchemeKey; children: ReactNode }) {
  const W = WORKSPACES[scheme];
  const other = WORKSPACES[scheme === 'sea' ? 'inland' : 'sea'];
  const all = usePortalData();
  const path = usePathname();
  const router = useRouter();
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [open, setOpen] = useState(false);

  // The session lives in browser storage; read it after mount.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setSession(readSession()); }, []);
  useEffect(() => { try { localStorage.setItem(LAST_WORKSPACE, scheme); } catch { /* storage blocked */ } }, [scheme]);
  // Close the mobile menu after navigating.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setOpen(false); }, [path]);

  if (session === undefined || !all) return <div className="boot"><span className="spinner" aria-label="Loading" /></div>;
  if (!session) {
    return (
      <div className="boot">
        <div className="notice" style={{ display: 'grid', gap: 10, justifyItems: 'start' }}>
          <b>You are signed out</b>
          <span>Sign in to see your fleet, applications and certificates.</span>
          <Link className="btn primary" href="/sign-in/">Sign in</Link>
        </div>
      </div>
    );
  }

  const d = all[scheme];
  const view: PortalData = { ...all, organisation: orgOf(all, scheme) };
  const live = all.live;
  const closed = LIVE && live && !live.error && !live.workspaces.includes(scheme);
  const problem = live?.problems.find((p) => p.scheme === scheme)?.message;
  const n = attention(d);
  const b = `/${scheme}`;
  const sections: Section[] = [
    { href: `${b}/`, label: 'My Green Award', match: [] },
    {
      href: `${b}/applications/`, label: 'Certification', match: ['/applications/', '/fleet/', '/ship-waste/'], count: n.applications,
      sub: [
        { href: `${b}/applications/`, label: 'My applications', count: n.applications },
        { href: `${b}/applications/new/`, label: W.applyLabel },
        ...(scheme === 'sea' ? [{ href: `${b}/ship-waste/`, label: 'Ship Waste module' }] : []),
        { href: `${b}/fleet/`, label: scheme === 'sea' ? 'My fleet' : 'My vessels' },
      ],
    },
    {
      href: `${b}/audits/`, label: scheme === 'sea' ? 'Audits & surveys' : 'Inspections', match: ['/audits/', '/findings/'], count: n.audits + n.findings,
      sub: [
        { href: `${b}/audits/`, label: scheme === 'sea' ? 'Planning and results' : 'Planning and results', count: n.audits },
        { href: `${b}/findings/`, label: 'Findings', count: n.findings },
      ],
    },
    { href: `${b}/certificates/`, label: 'Certificates', match: ['/certificates/'], count: n.certificates },
    {
      href: `${b}/invoices/`, label: 'Invoices & reporting', match: ['/invoices/', '/co2/'], count: n.invoices,
      sub: [
        { href: `${b}/invoices/`, label: 'Invoices', count: n.invoices },
        { href: `${b}/co2/`, label: scheme === 'sea' ? 'GHG reporting' : 'CO₂ reporting' },
      ],
    },
    { href: `${b}/resources/`, label: 'Requirements', match: ['/resources/'] },
    { href: `${b}/organisation/`, label: 'Organisation', match: ['/organisation/'] },
  ];
  const rel = path.replace(/^\/(sea|inland)/, '') || '/';
  const current = sections.find((s) => s.match.some((m) => rel.startsWith(m))) ?? sections[0];
  const subOn = (href: string) => path === href || (href.endsWith('/applications/') ? rel === '/applications/' : path.startsWith(href));
  // The Ship Waste module exists only in Sea shipping, so switching from it opens the other home page.
  const switchHref = `/${other.key}${rel.startsWith('/ship-waste/') ? '/' : rel}`;
  const signOut = async () => { await authService.signOut(); clearPortalData(); router.replace('/sign-in/'); };

  return (
    <PortalCtx.Provider value={{ W, d, all: view, session }}>
      <div className={`site ws-${scheme}${open ? ' menu-open' : ''}`}>
        <a href="#main" className="skip">Skip to content</a>
        <header className="site-header">
          <div className="site-util">
            <div className="site-util-l">
              <span>Client portal</span>
              <a href="tel:+31102170200"><Icon n="phone" s={13} />+31 10 21 70 200</a>
              <a href={`mailto:${W.email}`}><Icon n="mail" s={13} />{W.email}</a>
            </div>
            <div className="site-util-r">
              <nav aria-label="Workspace" className="site-ws">
                <Link href={scheme === 'sea' ? path : switchHref} className={scheme === 'sea' ? 'on' : ''} aria-current={scheme === 'sea' ? 'true' : undefined}>Sea shipping</Link>
                <Link href={scheme === 'inland' ? path : switchHref} className={scheme === 'inland' ? 'on' : ''} aria-current={scheme === 'inland' ? 'true' : undefined}>Inland shipping</Link>
              </nav>
              <span className="site-user"><Icon n="users" s={14} />{session.name || session.email}</span>
              <button className="site-signout" onClick={signOut}>Sign out</button>
            </div>
          </div>
          <div className="site-bar">
            <button className="site-burger" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="site-menu" aria-label="Menu"><Icon n={open ? 'close' : 'menu'} s={24} /></button>
            <Link href={`${b}/`} className="site-name">Green Award</Link>
            <nav id="site-menu" className="site-nav" aria-label="Main">
              {sections.map((s) => (
                <Link key={s.label} href={s.href} className={s === current ? 'on' : ''} aria-current={s === current ? 'page' : undefined}>
                  {s.label}{s.count ? <span className="site-count" aria-label={`, ${s.count} need attention`}>{s.count}</span> : null}
                </Link>
              ))}
              <div className="site-nav-mobile">
                <Link href={switchHref}>Switch to {other.name}</Link>
                <button onClick={signOut}>Sign out</button>
              </div>
            </nav>
            <Link href={`${b}/`} className="site-logo" aria-label="Green Award client portal home"><img src="/brand/green-award-logo.svg" alt="" width={98} height={72} /></Link>
          </div>
          {current.sub ? (
            <nav className="site-sub" aria-label={current.label}>
              {current.sub.map((s) => (
                <Link key={s.href} href={s.href} className={subOn(s.href) ? 'on' : ''} aria-current={subOn(s.href) ? 'page' : undefined}>
                  {s.label}{s.count ? <span className="site-count" aria-label={`, ${s.count} need attention`}>{s.count}</span> : null}
                </Link>
              ))}
            </nav>
          ) : null}
        </header>

        <main className="site-main" id="main">
          {live?.error ? (
            <div className="af-alert bad site-alert" role="alert">
              <span>{live.error}</span>
              <button className="btn sm" onClick={dismissError}>Close</button>
            </div>
          ) : null}
          {closed && problem ? (
            // No access to a company in this workspace: its records, and applying for a new ship, are closed until Green Award links this sign-in.
            <section className="notice site-alert" role="status" style={{ display: 'grid', gap: 12, justifyItems: 'start' }}>
              <b>You do not have access to a company in {W.name} yet</b>
              <span>{problem}</span>
              <span className="small muted">Until then you cannot see applications or apply for a {W.unit.toLowerCase()} here, because that would give you the records of a company that is not yet linked to you.</span>
              <span style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <a className="btn primary sm" href={`mailto:${W.email}?subject=${encodeURIComponent('Portal access request')}`}>Ask Green Award for access</a>
                <Link className="btn sm" href={switchHref}>Switch to {other.name}</Link>
              </span>
            </section>
          ) : (
            <>
              {closed ? (
                <div className="notice site-alert">
                  <span>Your company has no {W.units.toLowerCase()} in {W.name} yet. {W.applyLabel} to start.</span>
                  {!path.endsWith('/applications/new/') && !rel.startsWith('/ship-waste/') ? <Link className="btn primary sm" href={`${b}/applications/new/`}>{W.applyLabel}</Link> : null}
                </div>
              ) : null}
              {children}
            </>
          )}
        </main>

        <footer className="site-foot">
          <div className="site-foot-top">
            <div>
              <h2>Get in touch with us</h2>
              <div className="site-foot-cols">
                <p>Green Award Foundation<br />Westerkade 7b<br />3016 CL Rotterdam</p>
                <p><a href="tel:+31102170200">+31 10 21 70 200</a><br /><a href="mailto:info@greenaward.org">info@greenaward.org</a><br />Inland shipping:<br /><a href="mailto:inlandshipping@greenaward.org">inlandshipping@greenaward.org</a></p>
              </div>
            </div>
            <div>
              <h2>Your account</h2>
              <p>{view.organisation.name}<br />{view.organisation.address}</p>
              <p><Link href={`${b}/organisation/`}>Organisation and contacts →</Link></p>
            </div>
          </div>
          <div className="site-foot-bar">
            <Link href={switchHref} className={`site-switch ${other.key}`}>Switch to {other.name}</Link>
            <span className="site-tag"><b>Green Award</b> · Quality · Safety · The environment</span>
            <span className="site-legal">
              <a href={`${W.site}disclaimer/`} target="_blank" rel="noopener noreferrer">Disclaimer</a>
              <a href={`${W.site}privacy/`} target="_blank" rel="noopener noreferrer">Privacy</a>
              <a href={W.site} target="_blank" rel="noopener noreferrer">greenaward.org</a>
            </span>
          </div>
        </footer>
      </div>
    </PortalCtx.Provider>
  );
}
