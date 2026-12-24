/** localStorage helpers that never throw (private mode, blocked storage, server rendering). */
export function readStorage(key: string): string | null {
  try { return typeof window === 'undefined' ? null : window.localStorage.getItem(key); } catch { return null; }
}

/** False when it could not be kept: storage full or blocked. */
export function writeStorage(key: string, value: string): boolean {
  try { if (typeof window === 'undefined') return false; window.localStorage.setItem(key, value); return true; } catch { return false; }
}

export function readJson<T>(key: string): T | null {
  const raw = readStorage(key);
  if (!raw) return null;
  try { return JSON.parse(raw) as T; } catch { return null; }
}
