import { Suspense } from 'react';
import { Loader } from '@/components/Loader';
import { CompaniesPage } from '@/features/register/CompaniesPage';
import { schemeOf, type SchemeParams } from '../scheme-param';

export const metadata = { title: 'Companies' };

export default async function Page({ params }: { params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <Suspense fallback={<Loader />}><CompaniesPage scheme={scheme} /></Suspense>;
}
