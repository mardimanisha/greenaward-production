import { WorkspaceShell } from '@/components/shell/WorkspaceShell';
import { schemeOf, type SchemeParams } from './scheme-param';

/** /sea and /inland are separate workspaces built from the same pages. */
export function generateStaticParams() {
  return [{ scheme: 'sea' }, { scheme: 'inland' }];
}
export const dynamicParams = false;

export default async function WorkspaceLayout({ children, params }: { children: React.ReactNode; params: SchemeParams }) {
  const scheme = await schemeOf(params);
  return <WorkspaceShell scheme={scheme}>{children}</WorkspaceShell>;
}
