'use client';

import type { ReactNode } from 'react';
import { BackLink } from './BackLink';
import { Icon, type IconName } from './Icon';
import { AdminActions } from './shell/admin';
import { usePageTitle } from './use-page-title';

/** `admin` actions go to the admin section at the top of the page for an administrator; other roles with the right see them next to the other actions. */
export function PageHead({ icon, title, sub, back, children, admin }: { icon: IconName; title: string; sub?: string; /** Detail pages: the list this page belongs to. */ back?: { href: string; label: string }; children?: ReactNode; admin?: ReactNode }) {
  usePageTitle(title);
  return (
    <div className="page-head">
      <div style={{ minWidth: 0 }}>
        {back ? <BackLink {...back} /> : null}
        <div className="ph-left">
          <div className="ph-ico"><Icon n={icon} s={22} /></div>
          <div style={{ minWidth: 0 }}>
            <h1>{title}</h1>
            {sub ? <p>{sub}</p> : null}
          </div>
        </div>
      </div>
      {children || admin ? <div className="ph-actions">{children}{admin ? <AdminActions>{admin}</AdminActions> : null}</div> : null}
    </div>
  );
}
