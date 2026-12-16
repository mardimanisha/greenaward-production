import { Suspense } from 'react';
import { Loader } from '@/components/Loader';
import { NewAuditPage } from '@/features/audits/NewAuditPage';
import { schemeOf, type SchemeParams } from '../../scheme-param';

export const metadata = { title: 'Plan audit' };

export default async function Page({ params }: { params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <Suspense fallback={<Loader />}><NewAuditPage scheme={scheme} /></Suspense>;
}
