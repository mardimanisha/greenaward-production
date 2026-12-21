'use client';

/**
 * Navigation feedback: a thin bar at the top of the window that starts the moment a page change is asked for
 * (a link click or router.push) and finishes when the new address is shown. Quick changes (under ~120 ms) show
 * nothing, so it only appears when something is actually loading.
 *
 * Use `useRouter` from here instead of `next/navigation` so programmatic navigations show the bar too.
 */
import { usePathname, useRouter as useNextRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';

type Listener = (on: boolean) => void;
const listeners = new Set<Listener>();
let active = false;

const here = () => location.pathname + location.search;
function target(href: string): string | null {
  try {
    const u = new URL(href, location.href);
    if (u.origin !== location.origin) return null;
    return u.pathname + u.search;
  } catch { return null; }
}

/** Starts the bar for a navigation to `href`. Ignored for links to the page already shown or to other sites. */
export function startNav(href?: string) {
  if (typeof window === 'undefined') return;
  if (href !== undefined) {
    const to = target(href);
    if (!to || to === here()) return;
  }
  active = true;
  listeners.forEach((l) => l(true));
}

function doneNav() {
  if (!active) return;
  active = false;
  listeners.forEach((l) => l(false));
}

/** next/navigation's router, with the progress bar on push and replace. */
export function useRouter() {
  const r = useNextRouter();
  return useMemo(() => ({
    ...r,
    push: (href: string, options?: Parameters<typeof r.push>[1]) => { startNav(href); r.push(href, options); },
    replace: (href: string, options?: Parameters<typeof r.replace>[1]) => { startNav(href); r.replace(href, options); },
  }), [r]);
}

/** Ends the bar once the address has changed. Needs Suspense for useSearchParams in the static export. */
function RouteWatcher() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  useEffect(() => { doneNav(); }, [pathname, search]);
  return null;
}

export function NavProgress() {
  const [state, setState] = useState<'idle' | 'loading' | 'done'>('idle');
  const show = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hide = useRef<ReturnType<typeof setTimeout> | null>(null);
  const guard = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const clear = () => { [show, hide, guard].forEach((t) => { if (t.current) clearTimeout(t.current); t.current = null; }); };
    const onChange: Listener = (on) => {
      clear();
      if (on) {
        show.current = setTimeout(() => setState('loading'), 120);
        // Never leave the bar running if a navigation is cancelled or fails.
        guard.current = setTimeout(doneNav, 15000);
      } else {
        setState((s) => (s === 'loading' ? 'done' : 'idle'));
        hide.current = setTimeout(() => setState('idle'), 400);
      }
    };
    listeners.add(onChange);

    // Every <Link> and plain <a> to another page of the console starts the bar on click.
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
      startNav(a.href);
    };
    // Back and forward buttons.
    const onPop = () => startNav();
    document.addEventListener('click', onClick, true);
    window.addEventListener('popstate', onPop);
    return () => { listeners.delete(onChange); clear(); document.removeEventListener('click', onClick, true); window.removeEventListener('popstate', onPop); };
  }, []);

  return (
    <>
      <Suspense fallback={null}><RouteWatcher /></Suspense>
      <div className={`nav-progress ${state}`} aria-hidden="true"><i /></div>
    </>
  );
}
