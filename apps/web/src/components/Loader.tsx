'use client';
/* eslint-disable @next/next/no-img-element -- static export, small SVG logo */

import { useLang } from '@/lib/i18n';

/* The texts of the chosen language are not loaded yet while this shows, so it brings its own word. */
const LOADING = { en: '', nl: 'Laden', de: 'Wird geladen', fr: 'Chargement' };

/** `label` says what is loading. */
export function Loader({ label = 'Loading the page' }: { label?: string }) {
  const lang = useLang();
  return (
    <div className="boot" role="status" aria-live="polite">
      <div className="boot-inner">
        <img src="/brand/green-award-logo.svg" alt="" width={78} height={56} />
        <span className="spinner" aria-hidden="true" />
        <span className="small muted" translate="no">{LOADING[lang] || label}…</span>
      </div>
    </div>
  );
}
