'use client';

import { Fragment, useEffect, useState, type ReactNode } from 'react';
import type { Lang } from '@gaf/translations';
import { setConsoleLanguage, type ConsoleDictionary } from '@gaf/translations/console';
import { Loader } from '@/components/Loader';
import { useLang } from './i18n';

/* Only the chosen language is downloaded; English needs no file. */
const FILES: Record<Exclude<Lang, 'en'>, () => Promise<{ default: ConsoleDictionary }>> = {
  nl: () => import('@gaf/translations/console/nl.json'),
  de: () => import('@gaf/translations/console/de.json'),
  fr: () => import('@gaf/translations/console/fr.json'),
};

let active: Lang = 'en';

/** Draws the pages again in the chosen language. Loaded data stays: it lives above this component. */
export function ConsoleLanguage({ children }: { children: ReactNode }) {
  const lang = useLang();
  const [start] = useState(lang);
  const [shown, setShown] = useState<Lang>(active);

  useEffect(() => {
    if (lang === shown) return;
    let live = true;
    // Without a connection the file may be missing: the page then stays in English.
    void (lang === 'en' ? Promise.resolve(null) : FILES[lang]().then((m) => m.default, () => null)).then((texts) => {
      if (!live) return;
      setConsoleLanguage(lang, texts);
      active = lang;
      setShown(lang);
    });
    return () => { live = false; };
  }, [lang, shown]);

  if (start !== 'en' && shown === 'en' && lang !== 'en') return <Loader />;
  return <Fragment key={shown}>{children}</Fragment>;
}
