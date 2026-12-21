import { RemindersPage } from '@/features/operations/RemindersPage';
import { schemeOf, type SchemeParams } from '../scheme-param';

export const metadata = { title: 'Client reminders' };

export default async function Page({ params }: { params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <RemindersPage scheme={scheme} />;
}
