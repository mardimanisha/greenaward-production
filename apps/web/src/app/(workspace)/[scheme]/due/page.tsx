import { DuePage } from '@/features/operations/DuePage';
import { schemeOf, type SchemeParams } from '../scheme-param';

export const metadata = { title: 'Due and overdue' };

export default async function Page({ params }: { params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <DuePage scheme={scheme} />;
}
