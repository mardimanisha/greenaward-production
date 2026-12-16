import { Suspense } from 'react';
import { Loader } from '@/components/Loader';
import { BuilderPage } from '@/features/admin/BuilderPage';
import { schemeOf, type SchemeParams } from '../../scheme-param';

export const metadata = { title: 'Checklist builder' };

export default async function Page({ params }: { params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <Suspense fallback={<Loader />}><BuilderPage scheme={scheme} /></Suspense>;
}
