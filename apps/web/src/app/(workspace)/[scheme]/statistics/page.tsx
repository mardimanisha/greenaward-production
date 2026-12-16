import { StatisticsPage } from '@/features/operations/StatisticsPage';
import { schemeOf, type SchemeParams } from '../scheme-param';

export const metadata = { title: 'Statistics' };

export default async function Page({ params }: { params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <StatisticsPage scheme={scheme} />;
}
