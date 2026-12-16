import { ChecklistsPage } from '@/features/admin/ChecklistsPage';
import { schemeOf, type SchemeParams } from '../../scheme-param';

export const metadata = { title: 'Checklists' };

export default async function Page({ params }: { params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <ChecklistsPage scheme={scheme} />;
}
