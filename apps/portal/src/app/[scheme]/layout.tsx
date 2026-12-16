import { PortalShell } from '@/components/PortalShell';
import { schemeOf, type SchemeParams } from './scheme-param';

/** /sea and /inland: the client's Seagoing and Inland workspaces, built from the same pages. */
export function generateStaticParams() {
  return [{ scheme: 'sea' }, { scheme: 'inland' }];
}
export const dynamicParams = false;

export default async function WorkspaceLayout({ children, params }: { children: React.ReactNode; params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <PortalShell scheme={scheme}>{children}</PortalShell>;
}
