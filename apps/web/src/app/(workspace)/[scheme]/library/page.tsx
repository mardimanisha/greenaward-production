import { LibraryPage } from '@/features/operations/LibraryPage';
import { schemeOf, type SchemeParams } from '../scheme-param';

export const metadata = { title: 'Documents and templates' };

export default async function Page({ params }: { params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <LibraryPage scheme={scheme} />;
}
