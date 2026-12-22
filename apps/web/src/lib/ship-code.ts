/**
 * Three-letter ship codes for compact calendar chips ("I · NAU"), as approved in UX spec J1:
 * the first letters of the ship's words, three characters, unique among the ships shown together
 * (one month of the calendar). When no letter combination is free, the last three IMO digits are used.
 */

/** Prefixes that say what kind of ship it is, not which one (MV Nordic Aurora → Nordic Aurora). */
const PREFIX = new Set(['MV', 'MT', 'MS', 'SS', 'MY', 'LNG', 'LPG', 'M/V', 'M/T']);

const wordsOf = (name: string) => {
  const w = name.toUpperCase().split(/[\s\-_.]+/).map((x) => x.replace(/[^A-Z0-9]/g, '')).filter(Boolean);
  return w.length > 1 && PREFIX.has(name.toUpperCase().split(/\s+/)[0]) ? w.slice(1) : w;
};

/** Codes to try for one name, best first: initials, then more letters of the words. */
export function codeCandidates(name: string): string[] {
  const w = wordsOf(name);
  if (!w.length) return [];
  const out: string[] = [];
  const add = (c: string) => { if (c.length === 3 && !out.includes(c)) out.push(c); };
  if (w.length >= 3) {
    add(w[0][0] + w[1][0] + w[2][0]);
    for (let i = 3; i < w.length; i++) add(w[0][0] + w[1][0] + w[i][0]);
  }
  if (w.length >= 2) {
    const [a, b] = [w[0], w[w.length - 1]];
    add(a[0] + b.slice(0, 2));
    add(a.slice(0, 2) + b[0]);
    for (let i = 1; i < b.length; i++) add(a[0] + b[0] + b[i]);
    for (let i = 1; i < a.length; i++) add(a[0] + a[i] + b[0]);
  }
  const one = w.join('');
  add(one.slice(0, 3));
  for (let i = 1; i < one.length; i++) for (let j = i + 1; j < one.length; j++) add(one[0] + one[i] + one[j]);
  return out;
}

/** The fallback: the last three digits of the IMO (or other) number. */
const digits = (ref: string | undefined) => (ref ?? '').replace(/\D/g, '').slice(-3).padStart(3, '0');

/**
 * Codes for the ships shown together. Ships are handled in name order, so the same set always gets the same codes.
 * Returns id → code.
 */
export function shipCodes(ships: { id: string; name: string; ref?: string }[]): Map<string, string> {
  const used = new Set<string>();
  const res = new Map<string, string>();
  const list = [...new Map(ships.map((s) => [s.id, s])).values()].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  for (const s of list) {
    let code = codeCandidates(s.name).find((c) => !used.has(c));
    if (!code) {
      code = digits(s.ref);
      for (let n = 1; used.has(code); n++) code = `${digits(s.ref).slice(0, 2)}${n}`;
    }
    used.add(code);
    res.set(s.id, code);
  }
  return res;
}
