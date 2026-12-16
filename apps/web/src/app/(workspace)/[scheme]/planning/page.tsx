import { PlanningPage } from '@/features/operations/PlanningPage';
import { schemeOf, type SchemeParams } from '../scheme-param';

export const metadata = { title: 'Planning' };

export default async function Page({ params }: { params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <PlanningPage scheme={scheme} />;
}
