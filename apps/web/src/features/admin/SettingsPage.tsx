'use client';

import Link from 'next/link';
import type { SchemeKey } from '@gaf/checklist-schema';
import { Icon, type IconName } from '@/components/Icon';
import { PageHead } from '@/components/PageHead';
import { useWorkspace } from '@/lib/platform';
import { can, canOpen } from '@/lib/access';
import { routes, type PageId } from '@/lib/routes';
import { countGaps } from '@/lib/findings';
import { families } from '@/lib/checklists';
import { useStaff } from '@/lib/staff';
import { useT } from '@/lib/i18n';
import { TariffsCard } from '@/features/operations/TariffsCard';
import { SignatoryCard } from './SignatoryCard';
import { DocRefList } from '@/components/DocRefList';
import { schemeDocuments } from '@/lib/documents';

/** One place for the pages that are set up once and changed rarely (UX spec A1): checklists, types, users, tariffs and the scheme documents. */
export function SettingsPage({ scheme }: { scheme: SchemeKey }) {
  const { S, sd, user } = useWorkspace(scheme);
  const t = useT();
  const { users: staff } = useStaff();
  const gaps = countGaps(S, sd);
  const requests = staff.filter((u) => u.status === 'Requested' && u.schemes.includes(scheme)).length;
  const tiles: { id: PageId; icon: IconName; title: string; text: string; href: string; note?: string }[] = [
    { id: 'questions', icon: 'book', title: t('nav.questions'), text: `${sd.questions.filter((q) => !q.inactive).length} active requirements`, href: routes.questions(scheme) },
    { id: 'builder', icon: 'layers', title: t('nav.builder'), text: 'Make a checklist or a new version', href: routes.builder(scheme) },
    { id: 'checklists', icon: 'list', title: t('nav.checklists'), text: `${families(sd.checklists).filter((f) => !f.removed).length} checklists and their versions`, href: routes.checklists(scheme) },
    { id: 'matrix', icon: 'table', title: t('nav.matrix'), text: `Which checklist each ${S.unit.toLowerCase()} type and ${S.audit.toLowerCase()} type uses`, href: routes.matrix(scheme), note: gaps ? `${gaps} without a checklist` : undefined },
    { id: 'types', icon: 'info', title: t(`nav.types.${scheme}`), text: `${S.shipTypes.length} ${S.unit.toLowerCase()} types, ports and countries`, href: routes.types(scheme) },
    { id: 'users', icon: 'users', title: t('nav.users'), text: 'Staff accounts, roles and schemes', href: routes.users(scheme), note: requests ? `${requests} access request${requests === 1 ? '' : 's'}` : undefined },
  ];
  const shown = tiles.filter((x) => canOpen(user, x.id));
  return (
    <>
      <PageHead icon="gear" title={t('nav.settings')} crumb={false} sub="Set-up that changes rarely. Every change here is recorded in the audit log." />
      {shown.length ? (
        <div className="settings-grid">
          {shown.map((x) => (
            <Link key={x.id} className="settings-tile" href={x.href}>
              <span className="ico"><Icon n={x.icon} s={16} /></span>
              <span><b>{x.title}</b><span className="muted">{x.text}</span>{x.note ? <span className="pill warn" style={{ marginTop: 6 }}>{x.note}</span> : null}</span>
            </Link>
          ))}
        </div>
      ) : null}
      <section className="card docref-card" id="scheme-documents" aria-label="Scheme documents" style={{ marginTop: 16 }}>
        <div className="card-h"><h2>Scheme documents</h2></div>
        <p className="small muted">Rules and forms of the {S.name} scheme. Blank checklists print from Checklists; each audit document shows the template it is made from.</p>
        <DocRefList label="Scheme documents" docs={schemeDocuments(scheme)} />
      </section>
      {can(user, 'certificates.issue') ? <SignatoryCard scheme={scheme} /> : null}
      {can(user, 'invoices.view') || can(user, 'tariffs.manage') ? <section id="tariffs" aria-label="Tariffs"><TariffsCard key={scheme} scheme={scheme} /></section> : null}
    </>
  );
}
