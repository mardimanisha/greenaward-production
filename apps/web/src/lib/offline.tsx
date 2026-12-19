'use client';

import { useEffect } from 'react';
import { PREVIEW_ENABLED, PREVIEW_ROLES } from './preview';

/** The service worker runs only in production builds, or when NEXT_PUBLIC_OFFLINE=on. `next dev` never registers it. */
export const OFFLINE_ENABLED = process.env.NODE_ENV === 'production' || process.env.NEXT_PUBLIC_OFFLINE === 'on';

// The home page is where the installed app starts. With the role preview on, its picker and role pages are kept too.
const PAGES = ['/', '/sea/', '/sea/audits/', '/sea/audits/sheet/', '/sea/findings/', '/inland/', '/inland/audits/', '/inland/audits/sheet/', '/inland/findings/',
  ...(PREVIEW_ENABLED ? ['/preview/', ...PREVIEW_ROLES.map((r) => `/preview/${r}/`)] : [])];

/** Asks the service worker to store the pages a surveyor needs in the field. Safe to call often. */
export function saveForOffline() {
  if (!OFFLINE_ENABLED || typeof navigator === 'undefined' || !navigator.onLine) return;
  void navigator.serviceWorker?.ready.then((reg) => reg.active?.postMessage({ type: 'warm', urls: PAGES }));
}

/** Registers the service worker once the page has loaded, then saves the working pages for offline use. */
export function OfflineRegister() {
  useEffect(() => {
    if (!OFFLINE_ENABLED || !('serviceWorker' in navigator)) return;
    const start = () => navigator.serviceWorker.register('/sw.js').then(() => saveForOffline()).catch(() => undefined);
    if (document.readyState === 'complete') start(); else window.addEventListener('load', start, { once: true });
  }, []);
  return null;
}
