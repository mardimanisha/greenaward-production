'use client';

import { useEffect } from 'react';
import { consoleText } from '@gaf/translations/console';

/**
 * Gives the browser tab the same name as the page heading. The pages are built once for both schemes, so the title
 * in their metadata cannot say "Vessels" or name the audit that is open; this does.
 */
export function usePageTitle(title: string | undefined) {
  useEffect(() => {
    if (!title) return;
    const want = `${consoleText(title)} · Green Award`;
    const set = () => { if (document.title !== want) document.title = want; };
    set();
    // The framework writes its own title just after a page change.
    const watch = new MutationObserver(set);
    watch.observe(document.head, { childList: true, subtree: true, characterData: true });
    const stop = window.setTimeout(() => watch.disconnect(), 1500);
    return () => { window.clearTimeout(stop); watch.disconnect(); };
  }, [title]);
}
