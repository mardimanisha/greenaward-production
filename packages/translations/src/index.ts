import { INLAND_ELEMENTS, INLAND_QUESTIONS } from './inland-checklist';
import { UI, type UiKey } from './ui';
import { NL } from './ui-nl';

export { UI, type UiKey } from './ui';
export { NL } from './ui-nl';
export { INLAND_ELEMENTS, INLAND_QUESTIONS } from './inland-checklist';

export type Lang = 'en' | 'nl' | 'de' | 'fr';
export const LANGS: { id: Lang; label: string; name: string }[] = [
  { id: 'en', label: 'EN', name: 'English' },
  { id: 'nl', label: 'NL', name: 'Nederlands' },
  { id: 'de', label: 'DE', name: 'Deutsch' },
  { id: 'fr', label: 'FR', name: 'Français' },
];
export const isLang = (v: unknown): v is Lang => v === 'en' || v === 'nl' || v === 'de' || v === 'fr';

/** Interface text in the chosen language, with `{name}` filled from `vars`. Falls back to English. */
export function translate(lang: Lang, key: UiKey, vars: Record<string, string | number> = {}): string {
  const entry = UI[key] as Record<'en' | 'de' | 'fr', string>;
  const s = (lang === 'nl' ? NL[key] : entry[lang]) || entry.en;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/**
 * A checklist requirement's text in the chosen language. Only the Inland checklist has German and French; anything
 * without a translation keeps its English text.
 */
export function questionText<T extends { id: string; text: string; prompt?: string }>(lang: Lang, q: T): { text: string; prompt?: string } {
  if (lang === 'en' || lang === 'nl') return { text: q.text, prompt: q.prompt }; // no Dutch checklist text yet
  const tr = INLAND_QUESTIONS[q.id]?.[lang];
  return tr ? { text: tr.text, prompt: tr.prompt ?? q.prompt } : { text: q.text, prompt: q.prompt };
}

/** A checklist element's name in the chosen language (Inland only), else the English name. */
export function elementName(lang: Lang, code: string, name: string): string {
  return lang === 'en' || lang === 'nl' ? name : INLAND_ELEMENTS[code]?.[lang] ?? name;
}
