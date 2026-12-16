# @gaf/offline-sync

Offline outbox for audit changes. A change is saved on the device first, then sent; if the connection is down it waits (and survives a page reload) and is sent in order when the connection is back.

- Latest change per audit and question wins while unsent.
- A change the server refuses because the answer was changed elsewhere (409) is shown to the person, never forced through.
- Storage is an interface. The web console uses browser storage (`localStorageStore`); the field app will use SQLite.

Used by `apps/web/src/lib/api-data.ts` (`saveAnswer`, `saveEngines`, submit) and the audit sheet banner. Tests: `npm run test --workspace @gaf/offline-sync`.

Opening the console with no connection (production builds, or `NEXT_PUBLIC_OFFLINE=on`):

- `apps/web/public/sw.js` keeps the pages, scripts and checklist data on the device. Pages are network-first, so online users always get the newest version. Bump `VERSION` in it to drop every stored page.
- `apps/web/src/lib/snapshots.ts` keeps the last workspace data from the API in IndexedDB, per person; used when the API cannot be reached.
- The signed-in person's own account is kept on the device (`gaf-me-v1`), so an offline start does not sign them out. The API still checks everything when changes are sent.
- Sign-out deletes the device copy and the saved account.

Not yet: photo files and the React Native field app.
