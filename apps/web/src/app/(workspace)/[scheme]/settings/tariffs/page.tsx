import { TariffsPage } from '@/features/operations/TariffsPage';
import { schemeOf, type SchemeParams } from '../../scheme-param';

export const metadata = { title: 'Tariffs' };

export default async function Page({ params }: { params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <TariffsPage key={scheme} scheme={scheme} />;
}
