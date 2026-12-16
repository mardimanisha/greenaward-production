import { Suspense } from 'react';
import { Loader } from '@/components/Loader';
import { VesselReportPage } from '@/features/operations/VesselReportPage';
import { schemeOf, type SchemeParams } from '../../scheme-param';

export const metadata = { title: 'Vessel report' };

export default async function Page({ params }: { params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <Suspense fallback={<Loader />}><VesselReportPage scheme={scheme} /></Suspense>;
}
