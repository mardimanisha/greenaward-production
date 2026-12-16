'use client';

import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { isLang, translate, type Lang, type UiKey } from '@gaf/translations';

/* The chosen interface language, kept in this browser. English until someone picks another. */
const KEY = 'gaf-lang';
const EVENT = 'gaf-lang-changed';

const read = (): Lang => { try { const v = localStorage.getItem(KEY); return isLang(v) ? v : 'en'; } catch { return 'en'; } };
const subscribe = (cb: () => void) => {
  window.addEventListener(EVENT, cb);
  window.addEventListener('storage', cb); // another tab changed it
  return () => { window.removeEventListener(EVENT, cb); window.removeEventListener('storage', cb); };
};

export function setLang(lang: Lang) {
  try { localStorage.setItem(KEY, lang); } catch { /* storage blocked: this page only */ }
  window.dispatchEvent(new Event(EVENT));
}

/** The current language. The static pages are built in English, so the first render is English and then switches. */
export function useLang(): Lang {
  const lang = useSyncExternalStore(subscribe, read, () => 'en' as Lang);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  return lang;
}

/** `t('nav.findings')` in the current language. */
export function useT() {
  const lang = useLang();
  return useCallback((key: UiKey, vars?: Record<string, string | number>) => translate(lang, key, vars), [lang]);
}
