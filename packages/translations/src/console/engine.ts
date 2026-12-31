/**
 * Translates the text of the staff console while it is drawn. The pages are written in English; every piece of text
 * that reaches the screen passes through `consoleText` (see jsx-runtime.ts), which looks it up in the chosen language's
 * file (nl.json, de.json, fr.json). `{}` in a text stands for a value filled in at run time. Text that is not in the
 * file, such as names of ships, companies and people, stays as it is.
 */
export type ConsoleDictionary = Record<string, string>;

/** From this length on, a text is a sentence: it is translated as a whole or not at all. */
const LONG = 60;

interface Pattern { re: RegExp; out: string; letters: number; openStart: boolean }

let exact: Map<string, string> | null = null;
let patterns = new Map<string, Pattern[]>();
let months: string[] | null = null;
let cache = new Map<string, string>();

const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
let fullMonths: string[] | null = null;

/** The text with the most words of its own wins; one that opens with a value ("{} reports") gives way to "Back to {}". */
const weight = (p: Pattern) => p.letters - (p.openStart ? 4 : 0);
const words = (s: string) => s.match(/[\p{L}’']{2,}/gu) ?? [];
const longest = (s: string) => words(s).reduce((a, b) => (b.length > a.length ? b : a), '');

/** Chooses the language: its texts, or null for English. */
export function setConsoleLanguage(locale: string, texts: ConsoleDictionary | null): void {
  cache = new Map();
  patterns = new Map();
  exact = null; months = null; fullMonths = null;
  if (!texts) return;
  exact = new Map();
  const month = (length: 'short' | 'long', m: number) =>
    new Date(Date.UTC(2026, m, 1)).toLocaleDateString(locale, { month: length, timeZone: 'UTC' });
  months = MONTHS_EN.map((_, m) => month('short', m).replace(/\.$/, ''));
  fullMonths = FULL_EN.map((_, m) => month('long', m));
  for (const [en, out] of Object.entries(texts)) {
    if (!en.includes('{}')) { exact.set(en, out); continue; }
    const key = longest(en);
    if (!key) continue;
    const re = new RegExp(`^${en.split('{}').map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+?)')}$`, 'u');
    const list = patterns.get(key) ?? [];
    list.push({ re, out, letters: words(en).join('').length, openStart: en.startsWith('{}') });
    patterns.set(key, list);
  }
}

function dates(s: string): string {
  if (!months || !fullMonths) return s;
  const short = months, full = fullMonths;
  return s
    .replace(/\b(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\b/g, (_, d: string, m: string) => `${d} ${short[MONTHS_EN.indexOf(m.slice(0, 3))]}`)
    .replace(/\b(January|February|March|April|May|June|July|August|September|October|November|December) (\d{4})\b/g, (_, m: string, y: string) => `${full[FULL_EN.indexOf(m)]} ${y}`)
    .replace(/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)( \d{2,4}| ’\d\d)?$/, (_, m: string, y?: string) => `${short[MONTHS_EN.indexOf(m.slice(0, 3))]}${y ?? ''}`);
}

/** One text as a whole: as written, with another first letter, or as a text with values in it. */
function whole(s: string): string | null {
  if (!exact || !s) return null;
  const hit = exact.get(s);
  if (hit !== undefined) return hit;
  const first = s[0], other = first === first.toUpperCase() ? first.toLowerCase() : first.toUpperCase();
  if (other !== first && s.length < 40) {
    const alt = exact.get(other + s.slice(1));
    if (alt) return first === first.toUpperCase() ? alt[0].toUpperCase() + alt.slice(1) : alt;
  }
  let best: { p: Pattern; m: RegExpExecArray } | null = null;
  for (const w of new Set(words(s))) for (const p of patterns.get(w) ?? []) {
    if (best && weight(best.p) >= weight(p)) continue;
    const m = p.re.exec(s);
    if (!m) continue;
    // "Sent to the company · 31 Dec 2026" is two texts: it is split first, not read as "Sent {}".
    if (!p.re.source.includes(' · ') && m.slice(1).some((v) => v.includes(' · '))) continue;
    // Nor does a few words around two sentences ("{} to {}") make them one text.
    if (p.letters < 20 && m.slice(1).some((v) => /[.?!] \p{Lu}/u.test(v))) continue;
    // "Port of Rotterdam" is a name, not "{} of {}": a short text that opens with a value needs values we recognise.
    if (p.openStart && p.letters < 12 && m.slice(1).some((v) => !/\d|^[–—]$/.test(v) && whole(v) === null)) continue;
    // English prose that happens to fit a short text ("Review of {}") is not that text.
    if (p.letters < 20 && m.slice(1).some((v) => /^\p{Ll}[^\d@]*$/u.test(v) && whole(v) === null)) continue;
    if (s.length > LONG && p.letters < words(s).join('').length * 0.4 && m.slice(1).some((v) => /(^| )\p{Ll}+ \p{Ll}/u.test(v) && whole(v) === null)) continue;
    best = { p, m };
  }
  if (!best) return null;
  let i = 1;
  const { p, m } = best;
  const out = p.out.replace(/\{\}/g, () => { const v = m[i++]; return v === undefined ? '' : consoleText(v); });
  // "Register ship" is "Schip registreren": a value that moves to the front takes the capital.
  return !p.openStart && p.out.startsWith('{}') && /^\p{Lu}/u.test(s) ? out[0].toUpperCase() + out.slice(1) : out;
}

function part(s: string): string | null {
  const plain = /^(.*[^.])\.$/su.exec(s), known = plain ? exact?.get(plain[1]) : undefined;
  if (known && exact?.get(s) === undefined) return `${known}.`;
  const w = whole(s);
  if (w !== null) return w;
  // "200 Management elements": the code stays in front.
  const code = /^([A-Z]{0,2}\d[\w.]* )(\p{L}.*)$/u.exec(s);
  const title = code ? whole(code[2]) : null;
  if (title !== null) return code![1] + title;
  const end = /^(.*)([.:,;…])$/su.exec(s);
  const closed = end ? whole(end[1]) : null;
  if (closed !== null) return closed + end![2];
  // Punctuation around a text that is known without it: "· 3 requirements", "Waiting:".
  const m = /^([\s·,;:(–•‹›←→+]*)(.*?)([\s·,;:)(–.…]*)$/su.exec(s);
  if (m && m[2] && m[2] !== s) { const inner = whole(m[2]); if (inner !== null) return m[1] + inner + m[3]; }
  // "Office audit (85%)", "Interim (2)"
  const n = /^(.+) (\([^()]*\d[^()]*\))$/u.exec(s);
  const named = n ? whole(n[1]) : null;
  return named === null ? null : `${named} ${n![2]}`;
}

const SPLITS: [RegExp, string][] = [
  [/ · /, ' · '],
  [/(?<=[a-z)}”"][.?!])\s+(?=[A-Z{“"\d])/, ' '],
  [/(?<=[.?!])\s+(?=[A-Z“"])/, ' '],
  [/: /, ': '],
  [/, /, ', '],
];

/** `strict`: null unless every part is known, so that a longer text is never half translated. */
function pieces(s: string, from: number, strict: boolean): string | null {
  const w = part(s);
  if (w !== null) return w;
  for (let i = from; i < SPLITS.length; i++) {
    const [at, join] = SPLITS[i];
    const list = s.split(at);
    if (list.length < 2) continue;
    const all = strict || join === ', ' || (i > 0 && s.length > LONG);
    const out = list.map((x) => pieces(x, i + 1, all));
    if (out.every((x) => x !== null)) return out.join(join);
    if (strict) return null;
  }
  const d = s.length > LONG ? s : dates(s);
  return strict && d === s && /\p{L}{2}/u.test(s) ? null : d;
}

/** Text as it should appear on screen in the chosen language. `action`: it is on a button or link, so "Open" is a verb. */
export function consoleText(s: string, action = false): string {
  if (!exact || !/\p{L}{2}/u.test(s)) return s;
  const verb = action ? exact.get(`${s.trim()}|action`) : undefined;
  if (verb !== undefined) return s.replace(s.trim(), verb);
  const known = cache.get(s);
  if (known !== undefined) return known;
  const lead = /^\s*/.exec(s)![0], tail = s.length > lead.length ? /\s*$/.exec(s)![0] : '';
  const out = lead + (pieces(s.trim().replace(/\s+/g, ' '), 0, false) ?? s.trim()) + tail;
  if (cache.size > 20000) cache = new Map();
  cache.set(s, out);
  return out;
}

let paused = false;
export const consoleTranslates = () => exact !== null && !paused;

/** Builds a document for the client, which stays in English whatever language the console has. */
export function inEnglish<T>(build: () => T): T {
  const before = paused;
  paused = true;
  try { return build(); } finally { paused = before; }
}
