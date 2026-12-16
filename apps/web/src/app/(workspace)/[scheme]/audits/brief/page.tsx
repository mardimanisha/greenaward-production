import { Suspense } from 'react';
import { Loader } from '@/components/Loader';
import { BriefPage } from '@/features/operations/BriefPage';
import { schemeOf, type SchemeParams } from '../../scheme-param';

export const metadata = { title: 'Assignment' };

export default async function Page({ params }: { params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <Suspense fallback={<Loader />}><BriefPage scheme={scheme} /></Suspense>;
}
