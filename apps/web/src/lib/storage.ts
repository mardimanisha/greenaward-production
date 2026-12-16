/** localStorage helpers that never throw (private mode, blocked storage, server rendering). */
export function readStorage(key: string): string | null {
  try { return typeof window === 'undefined' ? null : window.localStorage.getItem(key); } catch { return null; }
}

export function writeStorage(key: string, value: string): void {
  try { if (typeof window !== 'undefined') window.localStorage.setItem(key, value); } catch { /* storage full or blocked */ }
}

export function readJson<T>(key: string): T | null {
  const raw = readStorage(key);
  if (!raw) return null;
  try { return JSON.parse(raw) as T; } catch { return null; }
}
