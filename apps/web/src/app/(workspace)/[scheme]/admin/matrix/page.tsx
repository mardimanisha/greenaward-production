import { MatrixPage } from '@/features/admin/MatrixPage';
import { schemeOf, type SchemeParams } from '../../scheme-param';

export const metadata = { title: 'Assignment matrix' };

export default async function Page({ params }: { params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <MatrixPage scheme={scheme} />;
}
