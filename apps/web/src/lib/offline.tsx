'use client';

import { useEffect } from 'react';
import { PREVIEW_ENABLED, PREVIEW_ROLES } from './preview';

/** The service worker runs only in production builds, or when NEXT_PUBLIC_OFFLINE=on. `next dev` never registers it. */
export const OFFLINE_ENABLED = process.env.NODE_ENV === 'production' || process.env.NEXT_PUBLIC_OFFLINE === 'on';

// The home page is where the installed app starts. With the role preview on, its picker and role pages are kept too.
const PAGES = ['/', '/sea/', '/sea/audits/', '/sea/audits/sheet/', '/sea/findings/', '/inland/', '/inland/audits/', '/inland/audits/sheet/', '/inland/findings/',
  ...(PREVIEW_ENABLED ? ['/preview/', ...PREVIEW_ROLES.map((r) => `/preview/${r}/`)] : [])];

const WARMED = 'gaf-offline-warmed';
const WARM_EVERY = 30 * 60 * 1000;

/**
 * Asks the service worker to store the pages a surveyor needs in the field. Safe to call often: it runs at most
 * every 30 minutes, so the download does not compete with the pages someone is opening on every visit.
 */
export function saveForOffline() {
  if (!OFFLINE_ENABLED || typeof navigator === 'undefined' || !navigator.onLine) return;
  try {
    const last = Number(localStorage.getItem(WARMED) ?? 0);
    if (Date.now() - last < WARM_EVERY) return;
    localStorage.setItem(WARMED, String(Date.now()));
  } catch { /* storage blocked: warm anyway */ }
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
