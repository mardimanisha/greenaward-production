import { TypesPage } from '@/features/register/TypesPage';
import { schemeOf, type SchemeParams } from '../scheme-param';

export const metadata = { title: 'Ship and audit types' };

export default async function Page({ params }: { params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <TypesPage scheme={scheme} />;
}
