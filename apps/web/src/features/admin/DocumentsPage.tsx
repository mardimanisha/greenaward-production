'use client';

import type { SchemeKey } from '@gaf/checklist-schema';
import { DocRefList } from '@/components/DocRefList';
import { PageHead } from '@/components/PageHead';
import { schemeDocuments } from '@/lib/documents';
import { can } from '@/lib/access';
import { useWorkspace } from '@/lib/platform';
import { SCHEMES } from '@/lib/schemes';
import { SignatoryCard } from './SignatoryCard';

/** Settings, Scheme documents: the rules and blank forms of the scheme, and the signature that goes on the certificates. */
export function DocumentsPage({ scheme }: { scheme: SchemeKey }) {
  const { user } = useWorkspace(scheme);
  return (
    <>
      <PageHead icon="file" title="Scheme documents" sub={`Rules and forms of the ${SCHEMES[scheme].name} scheme. Blank checklists print from Checklists; each document of ${scheme === 'sea' ? 'an audit' : 'an inspection'} shows the template it is made from.`} />
      <section className="card docref-card" aria-label="Scheme documents"><DocRefList label="Scheme documents" docs={schemeDocuments(scheme)} /></section>
      {can(user, 'certificates.issue') ? <SignatoryCard scheme={scheme} /> : null}
    </>
  );
}
