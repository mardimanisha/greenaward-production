import { SettingsPage } from '@/features/admin/SettingsPage';
import { schemeOf, type SchemeParams } from '../scheme-param';

export const metadata = { title: 'Settings' };

export default async function Page({ params }: { params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <SettingsPage scheme={scheme} />;
}
