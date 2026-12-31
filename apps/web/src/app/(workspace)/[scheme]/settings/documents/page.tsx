import { DocumentsPage } from '@/features/admin/DocumentsPage';
import { schemeOf, type SchemeParams } from '../../scheme-param';

export const metadata = { title: 'Scheme documents' };

export default async function Page({ params }: { params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <DocumentsPage key={scheme} scheme={scheme} />;
}
