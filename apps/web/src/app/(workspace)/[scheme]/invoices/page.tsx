import { Suspense } from 'react';
import { Loader } from '@/components/Loader';
import { InvoicesPage } from '@/features/operations/InvoicesPage';
import { schemeOf, type SchemeParams } from '../scheme-param';

export const metadata = { title: 'Invoices' };

export default async function Page({ params }: { params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <Suspense fallback={<Loader />}><InvoicesPage scheme={scheme} /></Suspense>;
}
