'use client';
/* eslint-disable @next/next/no-img-element -- static export, small SVG logo */

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { PageHead } from '@/components/ui';
import { Icon } from '@/components/Icon';
import { InlandApplication } from '@/features/portal/apply/InlandApplication';
import { RegisterApplyEnv, REGISTERED } from '@/features/portal/apply/env';
import { SeaApplication } from '@/features/portal/apply/SeaApplication';
import { ShipWasteApplication } from '@/features/portal/apply/ShipWasteApplication';
import { WORKSPACES, type SchemeKey } from '@/lib/workspaces';

/*
 * Register your ship or vessel, with no account yet. Later this is reached from the Green Award home page; the
 * client fills in the greenaward.org application form, chooses a password at the end, and logs in afterwards to
 * follow the application.
 */

/** The public pages' frame: the portal's header and footer without the signed-in menu. */
function PublicShell({ scheme, children }: { scheme?: SchemeKey; children: ReactNode }) {
  const W = WORKSPACES[scheme ?? 'sea'];
  return (
    <div className={`site ws-${scheme ?? 'sea'}`}>
      <a href="#main" className="skip">Skip to content</a>
      <header className="site-header">
        <div className="site-util">
          <div className="site-util-l">
            <span>Client portal</span>
            <a href="tel:+31102170200"><Icon n="phone" s={13} />+31 10 21 70 200</a>
            <a href={`mailto:${W.email}`}><Icon n="mail" s={13} />{W.email}</a>
          </div>
          <div className="site-util-r"><Link className="site-signout" href="/sign-in/">Log in</Link></div>
        </div>
        <div className="site-bar">
          <Link href="/register/" className="site-name">Green Award</Link>
          <nav className="site-nav" aria-label="Main">
            <Link href="/register/" className="on" aria-current="page">Apply for certification</Link>
            <Link href="/sign-in/">Log in</Link>
          </nav>
          <Link href="/register/" className="site-logo" aria-label="Green Award, apply for certification"><img src="/brand/green-award-logo.svg" alt="" width={98} height={72} /></Link>
        </div>
      </header>
      <main className="site-main" id="main">{children}</main>
      <footer className="site-foot">
        <div className="site-foot-bar">
          <span className="site-tag"><b>Green Award</b> · Westerkade 7b, 3016 CL Rotterdam · <a href="mailto:info@greenaward.org">info@greenaward.org</a></span>
          <span className="site-legal">
            <a href={`${W.site}privacy/`} target="_blank" rel="noopener noreferrer">Privacy</a>
            <a href={W.site} target="_blank" rel="noopener noreferrer">greenaward.org</a>
          </span>
        </div>
      </footer>
    </div>
  );
}

/** Choose Seagoing or Inland. */
export function RegisterStart() {
  return (
    <PublicShell>
      <PageHead kicker="Green Award certification" title="Apply for certification"
        sub="Fill in the application form for one ship. At the end you choose a password; with it you log in to follow your application, and later your audits, certificates and invoices." />
      <div className="pp-grid2 reg-pick">
        {(['sea', 'inland'] as const).map((k) => {
          const W = WORKSPACES[k];
          return (
            <Link key={k} href={`/register/${k}/`} className={`card pp-card reg-choice ws-${k}`}>
              <span className="site-kicker">{W.name}</span>
              <h2>{k === 'sea' ? 'Seagoing ships' : 'Inland vessels'}</h2>
              <p className="small">{k === 'sea'
                ? 'Tankers, gas carriers, bulk carriers, container ships and other seagoing ships with an IMO number.'
                : 'Inland tankers, dry cargo and container vessels, push boats, river cruise and day passenger vessels with an ENI number.'}</p>
              <span className="btn primary sm">{W.applyLabel}<Icon n="arrow" s={15} /></span>
            </Link>
          );
        })}
        <Link href="/register/ship-waste/" className="card pp-card reg-choice ws-sea" style={{ gridColumn: '1 / -1' }}>
          <span className="site-kicker">Sea shipping</span>
          <h2>Ship Waste module</h2>
          <p className="small">Only the ship waste verification of Regulation (EU) 2022/91, for a reduced waste fee in EU ports. Green Award certified ships do not need it.</p>
          <span className="btn primary sm">Apply for the Ship Waste module<Icon n="arrow" s={15} /></span>
        </Link>
      </div>
      <p className="small muted">Already registered? <Link href="/sign-in/">Log in</Link> to see your applications or to apply for another ship.</p>
    </PublicShell>
  );
}

/** The workspace's application form, ending with "Your account". */
export function RegisterForm({ scheme }: { scheme: SchemeKey }) {
  const W = WORKSPACES[scheme];
  return (
    <PublicShell scheme={scheme}>
      <PageHead kicker={`${W.name} · Application`} title={W.applyLabel}
        sub={scheme === 'sea'
          ? 'The Green Award application form for one ship. After you send it, Green Award starts the initial review and lets you know if anything is missing.'
          : 'The Green Award application form for one vessel. After you send it, Green Award checks the application and contacts you about the date and place of the inspection.'} />
      <RegisterApplyEnv W={W}>{scheme === 'sea' ? <SeaApplication /> : <InlandApplication />}</RegisterApplyEnv>
    </PublicShell>
  );
}

/** The Ship Waste module application form, ending with "Your account". */
export function RegisterShipWaste() {
  return (
    <PublicShell scheme="sea">
      <PageHead kicker="Sea shipping · Ship Waste module" title="Apply for the Ship Waste module"
        sub="The application form for one ship. After you send it, Green Award reviews it, asks for additional documents and then verifies the ship on board." />
      <RegisterApplyEnv W={WORKSPACES.sea}><ShipWasteApplication /></RegisterApplyEnv>
    </PublicShell>
  );
}

interface Sent { email: string; ref?: string; access?: string; scheme: SchemeKey; ship: string }

/** After sending: confirm the email, then log in. */
export function RegisterSent() {
  const [sent, setSent] = useState<Sent | null | undefined>(undefined);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- browser storage is read after mount
  useEffect(() => { try { setSent(JSON.parse(sessionStorage.getItem(REGISTERED) ?? 'null')); } catch { setSent(null); } }, []);
  if (sent === undefined) return <div className="boot"><span className="spinner" aria-label="Loading" /></div>;
  return (
    <PublicShell scheme={sent?.scheme}>
      <PageHead kicker="Application" title="Thank you, your application has been sent" />
      <section className="card pp-card reg-sent" aria-labelledby="sent-t">
        <h2 id="sent-t">Confirm your email address</h2>
        {sent ? (
          <>
            <p>We sent an email to <b>{sent.email}</b>. Open the link in it to confirm your address, then log in with your email and password.</p>
            <p>Green Award has received the application for <b>{sent.ship}</b>{sent.ref ? <> (reference <b>{sent.ref}</b>)</> : null} and starts the review. A second email confirms what we received and what happens next; we keep you informed by email at each step.</p>
            {sent.access === 'Requested' ? (
              <p className="notice">Your company was already registered with Green Award, so Green Award first checks that you belong to it. Until then you can log in, but you will not see the company’s records yet. We email you when access is ready.</p>
            ) : null}
          </>
        ) : <p>We sent you an email. Open the link in it to confirm your address, then log in with your email and password.</p>}
        <p className="small muted">No email after a few minutes? Check your spam folder, or contact Green Award.</p>
        <div><Link className="btn primary" href="/sign-in/">Log in</Link></div>
      </section>
    </PublicShell>
  );
}
