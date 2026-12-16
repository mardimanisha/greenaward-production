import { CertificatesPage } from '@/features/operations/CertificatesPage';
import { schemeOf, type SchemeParams } from '../scheme-param';

export const metadata = { title: 'Certificates' };

export default async function Page({ params }: { params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <CertificatesPage scheme={scheme} />;
}
