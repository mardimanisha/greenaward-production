import { SyncPage } from '@/features/operations/SyncPage';
import { schemeOf, type SchemeParams } from '../scheme-param';

export const metadata = { title: 'Field app sync' };

export default async function Page({ params }: { params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <SyncPage scheme={scheme} />;
}
