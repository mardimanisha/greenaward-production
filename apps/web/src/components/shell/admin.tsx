'use client';

import type { ReactNode } from 'react';

/**
 * Actions only some roles may use. They sit where they are written: the dashed admin strip at the top of every page
 * is gone (UX spec A2), and pages pass their main action to PageHead, next to the title.
 */
export function AdminActions({ children, row }: { children: ReactNode; /** Keep the actions together as one row. */ row?: boolean }) {
  return <div style={row ? { display: 'flex', gap: 8, flexWrap: 'wrap' } : { display: 'contents' }}>{children}</div>;
}
