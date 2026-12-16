import type { ReactNode } from 'react';

/** Says plainly that what is changed here is not stored for everyone yet, before anyone puts work into it. */
export function UnsavedNotice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="status-banner warn" role="note">
      <span className="sb-ico"><i>!</i></span>
      <span className="sb-msg"><b>{title}</b> {children}</span>
    </div>
  );
}
