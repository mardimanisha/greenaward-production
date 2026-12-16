import { Suspense } from 'react';
import { Loader } from '@/components/Loader';
import { AuditSheetPage } from '@/features/audits/AuditSheetPage';
import { schemeOf, type SchemeParams } from '../../scheme-param';

export const metadata = { title: 'Audit sheet' };

export default async function Page({ params }: { params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <Suspense fallback={<Loader />}><AuditSheetPage scheme={scheme} /></Suspense>;
}
