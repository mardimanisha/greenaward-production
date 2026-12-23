import { ReportsPage } from '@/features/operations/ReportsPage';
import { schemeOf, type SchemeParams } from '../scheme-param';

export const metadata = { title: 'Audit reports' };

export default async function Page({ params }: { params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <ReportsPage scheme={scheme} />;
}
