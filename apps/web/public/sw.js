/*
 * Service worker: lets the console open with no connection.
 *
 * - Pages (HTML and the page data Next.js fetches while navigating): network first, so you always get the newest
 *   version when online; the last copy that was loaded is used when there is no connection.
 * - Scripts, styles and fonts under /_next/static/ never change for a given file name: cache first.
 * - Checklist data and brand files: use the cached copy at once and refresh it in the background.
 * - The Green Award API (another address) is never cached here. The app keeps its own copy of the data, see
 *   apps/web/src/lib/snapshots.ts, and its own outbox of unsent changes.
 *
 * It is registered only in production builds (or with NEXT_PUBLIC_OFFLINE=on), so development and demos on
 * `next dev` never see out-of-date pages.
 */
// Change this with a release that must drop every stored page (old copies are deleted on activation).
const VERSION = 'gaf-v3';
const PAGES = `${VERSION}-pages`;
const STATIC = `${VERSION}-static`;
const DATA = `${VERSION}-data`;

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (!key.startsWith(VERSION)) await caches.delete(key);
    await self.clients.claim();
  })());
});

const stripQuery = (u) => { const x = new URL(u); return x.origin + x.pathname; };

async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(request);
    // Stored by address without the query: the pages are the same for every audit id, and Next.js adds a token
    // to its page-data requests that changes with every build.
    if (res.ok) cache.put(stripQuery(request.url), res.clone());
    return res;
  } catch (err) {
    // The sheet page is one file for every audit (the id is in the query), so ignore the query when matching.
    const hit = await cache.match(stripQuery(request.url), { ignoreSearch: true });
    if (hit) return hit;
    // A page never stored: open the home page, which sends you on (role picker or workspace) like the installed app.
    if (request.mode === 'navigate') {
      for (const path of ['/', '/sea/']) {
        const shell = await cache.match(path, { ignoreSearch: true });
        if (shell) return shell;
      }
    }
    throw err;
  }
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) cache.put(request, res.clone());
  return res;
}

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  const refresh = fetch(request).then((res) => { if (res.ok) cache.put(request, res.clone()); return res; }).catch(() => undefined);
  return hit ?? (await refresh) ?? Response.error();
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // the API and Supabase: never cached here
  if (url.pathname === '/sw.js') return;

  if (url.pathname.startsWith('/_next/static/')) event.respondWith(cacheFirst(request, STATIC));
  else if (url.pathname.startsWith('/data/') || url.pathname.startsWith('/brand/') || url.pathname === '/manifest.webmanifest') event.respondWith(staleWhileRevalidate(request, DATA));
  else event.respondWith(networkFirst(request, PAGES));
});

/*
 * "Save for offline": the app sends the pages a surveyor will need (the workspace, the audit list and the audit sheet)
 * after sign-in. Each page is fetched and stored together with the scripts and styles it uses.
 */
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'warm' || !Array.isArray(event.data.urls)) return;
  event.waitUntil((async () => {
    const pages = await caches.open(PAGES);
    const statics = await caches.open(STATIC);
    for (const path of event.data.urls) {
      try {
        const res = await fetch(path, { cache: 'reload' });
        if (!res.ok) continue;
        pages.put(path, res.clone());
        const html = await res.text();
        const assets = new Set([...html.matchAll(/["'(](\/_next\/static\/[^"'()\s\\]+)/g)].map((m) => m[1]));
        for (const a of assets) {
          if (await statics.match(a)) continue;
          try { const r = await fetch(a); if (r.ok) await statics.put(a, r); } catch { /* try again next time */ }
        }
      } catch { /* offline now: keep what is already stored */ }
    }
  })());
});
