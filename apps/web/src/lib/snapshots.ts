/**
 * A copy of the last workspace data the service sent (audits, checklists, register, certificates), kept on this device so
 * the console can show it when there is no connection. Stored in IndexedDB (too big for localStorage), per person.
 * Removed at sign-out, so the next person on a shared laptop never sees it.
 */
const DB = 'gaf-device';
const STORE = 'snapshots';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then((db) => new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => { db.close(); resolve(req.result); };
    tx.onerror = tx.onabort = () => { db.close(); reject(tx.error); };
  }));
}

export interface Snapshot<T> { value: T; savedAt: number }

/** Keeps a copy. Failures (private mode, storage full) are ignored: the console then simply needs a connection. */
export async function saveSnapshot<T>(key: string, value: T): Promise<void> {
  try { await run('readwrite', (s) => s.put({ value, savedAt: Date.now() } satisfies Snapshot<T>, key)); } catch { /* no device copy */ }
}

export async function loadSnapshot<T>(key: string): Promise<Snapshot<T> | null> {
  try { return ((await run('readonly', (s) => s.get(key))) as Snapshot<T> | undefined) ?? null; } catch { return null; }
}

/** Deletes every copy on this device. Called at sign-out. */
export async function clearSnapshots(): Promise<void> {
  try { await run('readwrite', (s) => s.clear()); } catch { /* nothing stored */ }
}
