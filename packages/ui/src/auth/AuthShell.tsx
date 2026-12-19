/* eslint-disable @next/next/no-img-element -- static export, small SVG logo */
import Link from 'next/link';
import type { ReactNode } from 'react';

/** Two-column layout for account pages: Green Award brand panel and the form. Used by the console and the Client Portal. */
export function AuthShell({ product, pitchTitle, pitchText, children, home = '/sign-in/', homeLabel = 'sign in' }: {
  product: string; pitchTitle: string; pitchText: string; children: ReactNode;
  /** Where the logo leads. The role preview points it at its own picker, so a reviewer never lands on sign-in. */
  home?: string; homeLabel?: string;
}) {
  return (
    <div className="auth">
      <aside className="auth-brand">
        <Link href={home} className="auth-logo" aria-label={`Green Award ${product}, ${homeLabel}`}>
          <img src="/brand/green-award-logo.svg" alt="" width={68} height={49} />
          <span>Green Award<small>{product}</small></span>
        </Link>
        <div className="auth-pitch">
          <h2>{pitchTitle}</h2>
          <p>{pitchText}</p>
        </div>
        <p className="auth-tagline">Quality · Safety · The environment</p>
      </aside>
      <main className="auth-main">
        <div className="auth-card">{children}</div>
        <footer className="auth-foot">
          <span>Green Award Foundation · Rotterdam</span>
          <a href="https://greenaward.org/" target="_blank" rel="noopener noreferrer">greenaward.org</a>
        </footer>
      </main>
    </div>
  );
}

export function AuthHeading({ title, sub }: { title: string; sub?: ReactNode }) {
  return (
    <div className="auth-heading">
      <h1>{title}</h1>
      {sub ? <p>{sub}</p> : null}
    </div>
  );
}
