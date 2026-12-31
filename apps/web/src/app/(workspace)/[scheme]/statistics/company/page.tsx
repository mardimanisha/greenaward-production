import { Suspense } from 'react';
import { Loader } from '@/components/Loader';
import { CompanyReportPage } from '@/features/operations/CompanyReportPage';
import { schemeOf, type SchemeParams } from '../../scheme-param';

export const metadata = { title: 'Company benchmark report' };

export default async function Page({ params }: { params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <Suspense fallback={<Loader />}><CompanyReportPage scheme={scheme} /></Suspense>;
}
