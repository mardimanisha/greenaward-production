import { InvoicesPage } from '@/features/operations/InvoicesPage';
import { schemeOf, type SchemeParams } from '../scheme-param';

export const metadata = { title: 'Invoices' };

export default async function Page({ params }: { params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <InvoicesPage scheme={scheme} />;
}
