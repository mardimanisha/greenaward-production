import { Loader } from '@/components/Loader';
import { PlatformProvider } from '@/lib/platform';

/** Workspace pages share one data store, so switching between /sea and /inland keeps it loaded. */
export default function WorkspaceGroupLayout({ children }: { children: React.ReactNode }) {
  return <PlatformProvider loading={<Loader label="Loading audits and the register" />}>{children}</PlatformProvider>;
}
