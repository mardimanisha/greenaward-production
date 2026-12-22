'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { BackLink } from './BackLink';
import type { IconName } from './Icon';
import { InfoTip } from './InfoTip';
import { usePageTitle } from './use-page-title';
import { pageFromPath, routes } from '@/lib/routes';
import { PAGE_GROUP } from '@/lib/nav';
import { useT } from '@/lib/i18n';

/**
 * The page header (UX spec A4, S2): breadcrumb, title with the page explanation behind an (i), an optional one-line
 * status, and the page's actions at the right of the title. `admin` actions sit with the other actions.
 * `icon` is kept for callers but no longer drawn: the menu already shows it.
 */
export function PageHead({ title, sub, status, back, children, admin, crumb }: {
  icon?: IconName; title: string;
  /** What the page is for: shown behind the (i) next to the title. */
  sub?: ReactNode;
  /** One short line under the title: the date and what needs attention. */
  status?: ReactNode;
  /** Detail pages: the list this page belongs to. */
  back?: { href: string; label: string };
  children?: ReactNode; admin?: ReactNode;
  /** The breadcrumb's group; false hides it. By default it follows the menu group of the page. */
  crumb?: string | false;
}) {
  usePageTitle(title);
  const t = useT();
  const path = usePathname() ?? '/';
  const scheme = path.startsWith('/inland') ? 'inland' : 'sea';
  const page = pageFromPath(path);
  const group = PAGE_GROUP[page];
  const groupLabel = crumb !== undefined ? crumb : page === 'dashboard' || back ? false
    : group === 'audits' ? t(`${scheme}.audits`) : t(`nav.${group}`);
  return (
    <div className="page-head">
      <div style={{ minWidth: 0 }}>
        {back ? <BackLink {...back} /> : null}
        {groupLabel ? (
          <div className="ph-crumb">
            {group === 'settings' && page !== 'settings' ? <Link href={routes.settings(scheme)}>{groupLabel}</Link> : groupLabel} / <b>{title}</b>
          </div>
        ) : null}
        <div className="ph-title">
          <h1>{title}</h1>
          {sub ? <InfoTip label={`About ${title}`}>{sub}</InfoTip> : null}
        </div>
        {status ? <div className="ph-status">{status}</div> : null}
      </div>
      {children || admin ? <div className="ph-actions">{children}{admin}</div> : null}
    </div>
  );
}
