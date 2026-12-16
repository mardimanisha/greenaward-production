import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { schemeOf, type SchemeParams } from './scheme-param';

export const metadata = { title: 'Dashboard' };

export default async function Page({ params }: { params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <DashboardPage scheme={scheme} />;
}
