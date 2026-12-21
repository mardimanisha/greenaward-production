import { IncentivesPage } from '@/features/register/IncentivesPage';
import { schemeOf, type SchemeParams } from '../scheme-param';

export const metadata = { title: 'Incentive providers' };

export default async function Page({ params }: { params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <IncentivesPage scheme={scheme} />;
}
