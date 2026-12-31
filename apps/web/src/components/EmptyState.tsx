'use client';

import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

/** One pattern for an empty list or page: an icon, one sentence and up to two next steps (UX spec A7). `brand` is for a whole empty page: the Green Award symbol instead of an icon. */
export function EmptyState({ icon = 'inbox', title, text, brand, children }: { icon?: IconName; title: string; text?: ReactNode; brand?: boolean; children?: ReactNode }) {
  return (
    <div className={`empty-state${brand ? ' brand' : ''}`} role="status">
      {brand ? <span className="brand-symbol" aria-hidden="true" /> : <span className="empty-state-ico"><Icon n={icon} s={22} /></span>}
      <b>{title}</b>
      {text ? <p className="muted">{text}</p> : null}
      {children ? <div className="empty-state-actions">{children}</div> : null}
    </div>
  );
}
