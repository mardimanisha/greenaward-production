import { Suspense } from 'react';
import { Loader } from '@/components/Loader';
import { ApplicationsPage } from '@/features/applications/ApplicationsPage';
import { schemeOf, type SchemeParams } from '../scheme-param';

export const metadata = { title: 'Applications' };

export default async function Page({ params }: { params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <Suspense fallback={<Loader />}><ApplicationsPage scheme={scheme} /></Suspense>;
}
