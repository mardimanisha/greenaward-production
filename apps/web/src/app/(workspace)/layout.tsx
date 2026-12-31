import { Loader } from '@/components/Loader';
import { ConsoleLanguage } from '@/lib/console-language';
import { PlatformProvider } from '@/lib/platform';

/** Workspace pages share one data store, so switching between /sea and /inland keeps it loaded. */
export default function WorkspaceGroupLayout({ children }: { children: React.ReactNode }) {
  return <PlatformProvider loading={<Loader label="Loading audits and the register" />}><ConsoleLanguage>{children}</ConsoleLanguage></PlatformProvider>;
}
