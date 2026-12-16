import { Co2Page } from '@/features/operations/Co2Page';
import { schemeOf, type SchemeParams } from '../scheme-param';

export const metadata = { title: 'CO₂ registrations' };

export default async function Page({ params }: { params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <Co2Page scheme={scheme} />;
}
