import { AuditListPage } from '@/features/audits/AuditListPage';
import { schemeOf, type SchemeParams } from '../scheme-param';

export const metadata = { title: 'Audits' };

export default async function Page({ params }: { params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <AuditListPage scheme={scheme} />;
}
