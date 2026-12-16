'use client';

import Link from 'next/link';
import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { SchemeKey } from '@gaf/checklist-schema';
import { usePlatform } from '@/lib/platform';
import { routes, type PageId } from '@/lib/routes';

/** The admin section at the top of every page: a slot the page's admin actions are placed into, and quick links to the admin tools. */
export const AdminSlot = createContext<HTMLElement | null>(null);

/**
 * Actions only an administrator should reach. For an administrator they appear in the admin section at the top of the
 * page; anyone else who is allowed to use them (a role with that permission) sees them where they are written, in the lower section.
 */
export function AdminActions({ children, row }: { children: ReactNode; /** Keep the actions together as one row where they are written (outside the admin section). */ row?: boolean }) {
  const { user } = usePlatform();
  const slot = useContext(AdminSlot);
  if (user.admin && slot) return createPortal(children, slot);
  return <div style={row ? { display: 'flex', gap: 8, flexWrap: 'wrap' } : { display: 'contents' }}>{children}</div>;
}

const LINKS: { id: PageId; label: string | ((s: SchemeKey) => string); href: (s: SchemeKey) => string }[] = [
  { id: 'users', label: 'Users and roles', href: routes.users },
  { id: 'checklists', label: 'Checklists', href: routes.checklists },
  { id: 'questions', label: 'Question bank', href: routes.questions },
  { id: 'matrix', label: 'Assignment matrix', href: routes.matrix },
  { id: 'types', label: (s) => (s === 'sea' ? 'Ship and audit types' : 'Vessel and inspection types'), href: routes.types },
  { id: 'companies', label: 'Companies', href: routes.companies },
];

/** The admin section itself. Rendered by the workspace shell for administrators only. */
export function AdminSection({ scheme, page, slotRef }: { scheme: SchemeKey; page: PageId; slotRef: (el: HTMLElement | null) => void }) {
  return (
    <section className="admin-section" aria-label="Admin section">
      <span className="as-label">Admin</span>
      <div className="as-actions" ref={slotRef} />
      <nav className="as-actions" aria-label="Admin tools" style={{ flex: '0 1 auto' }}>
        {LINKS.filter((l) => l.id !== page).map((l) => <Link key={l.id} className="btn sm" href={l.href(scheme)}>{typeof l.label === 'string' ? l.label : l.label(scheme)}</Link>)}
      </nav>
    </section>
  );
}
