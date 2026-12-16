import { ShipsPage } from '@/features/register/ShipsPage';
import { schemeOf, type SchemeParams } from '../scheme-param';

export const metadata = { title: 'Ships' };

export default async function Page({ params }: { params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <ShipsPage scheme={scheme} />;
}
