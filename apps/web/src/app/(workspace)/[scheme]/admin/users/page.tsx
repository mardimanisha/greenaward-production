import { UsersPage } from '@/features/staff-access/UsersPage';
import { schemeOf, type SchemeParams } from '../../scheme-param';

export const metadata = { title: 'Users and roles' };

export default async function Page({ params }: { params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <UsersPage scheme={scheme} />;
}
