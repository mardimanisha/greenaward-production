'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Fragment, type ReactNode } from 'react';
import { BackLink } from './BackLink';
import { Icon, type IconName } from './Icon';
import { InfoTip } from './InfoTip';
import { usePageTitle } from './use-page-title';
import { canOpen, PAGE_SCHEME } from '@/lib/access';
import { pageFromPath, pageHref } from '@/lib/routes';
import { GROUP_HOME, PAGE_GROUP, PARENT } from '@/lib/nav';
import { usePlatform } from '@/lib/platform';
import { useT } from '@/lib/i18n';

/**
 * The page header (UX spec A4, S2): breadcrumb (every step a link), title with the page explanation behind an (i), an optional one-line
 * status, and the page's actions at the right of the title. `admin` actions sit with the other actions.
 * `icon` is kept for callers but no longer drawn: the menu already shows it.
 */
export function PageHead({ title, sub, status, back, children, admin, crumb, hero }: {
  icon?: IconName; title: string;
  /** What the page is for: shown behind the (i) next to the title. */
  sub?: ReactNode;
  /** One short line under the title of a detail page: what the page is about. */
  status?: ReactNode;
  /** Detail pages: the list this page belongs to. */
  back?: { href: string; label: string };
  children?: ReactNode; admin?: ReactNode;
  /** The breadcrumb's group; false hides it. By default it follows the menu group of the page. */
  crumb?: string | false;
  /** The dashboards: the title in a navy band. */
  hero?: boolean;
}) {
  usePageTitle(title);
  const t = useT();
  const { user } = usePlatform();
  const path = usePathname() ?? '/';
  const scheme = path.startsWith('/inland') ? 'inland' : 'sea';
  const page = pageFromPath(path);
  const group = PAGE_GROUP[page];
  const groupLabel = crumb !== undefined ? crumb : page === 'dashboard' || back ? false
    : group === 'audits' ? t(`${scheme}.audits`) : t(`nav.${group}`);
  const home = GROUP_HOME[group].find((id) => canOpen(user, id) && (PAGE_SCHEME[id] ?? scheme) === scheme);
  const parent = PARENT[page];
  const trail = groupLabel ? [
    { label: groupLabel, href: home ? pageHref(scheme, home) : undefined },
    ...(parent && canOpen(user, parent.id) ? [{ label: parent.label, href: pageHref(scheme, parent.id) }] : []),
  ] : [];
  return (
    <div className={`page-head${hero ? ' hero' : ''}`}>
      <div style={{ minWidth: 0 }}>
        {back ? <BackLink {...back} /> : null}
        {groupLabel ? (
          <nav className="ph-crumb" aria-label="Breadcrumb">
            {trail.map((c) => (
              <Fragment key={c.label}>
                {c.href ? <Link href={c.href}>{c.label}</Link> : <span>{c.label}</span>}
                <span className="ph-sep" aria-hidden="true"><Icon n="caretR" s={14} /></span>
              </Fragment>
            ))}
            {/* A ship's report needs the ship in its address, so its own name is not a link. */}
            {page === 'vessel' ? <span aria-current="page">{title}</span> : <Link href={path.endsWith('/') ? path : `${path}/`} aria-current="page">{title}</Link>}
          </nav>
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
