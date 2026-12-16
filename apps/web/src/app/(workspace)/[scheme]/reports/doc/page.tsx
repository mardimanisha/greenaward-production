import { Suspense } from 'react';
import { Loader } from '@/components/Loader';
import { ReportDocPage } from '@/features/operations/ReportDocPage';
import { schemeOf, type SchemeParams } from '../../scheme-param';

export const metadata = { title: 'Report' };

export default async function Page({ params }: { params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <Suspense fallback={<Loader />}><ReportDocPage scheme={scheme} /></Suspense>;
}
