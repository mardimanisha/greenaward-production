import { FindingsPage } from '@/features/findings/FindingsPage';
import { schemeOf, type SchemeParams } from '../scheme-param';

export const metadata = { title: 'Findings' };

export default async function Page({ params }: { params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <FindingsPage scheme={scheme} />;
}
