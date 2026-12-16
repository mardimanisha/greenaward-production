'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { AuthHeading } from '@gaf/ui';
import { Loader } from '@/components/Loader';
import { PREVIEW_ENABLED, isRoleId, startPreview, stopPreview } from '@/lib/preview';
import { routes } from '@/lib/routes';
import { VISIBLE_ROLES, type RoleId } from '@/lib/staff';

const Off = () => (
  <>
    <AuthHeading title="Role preview is not available" sub="Previewing roles without signing in only works on a development machine." />
    <Link className="btn primary" href="/sign-in/">Go to sign-in</Link>
  </>
);

/** /preview/: pick a role and a workspace to look at the console as that role, with sample data. */
export function PreviewPicker() {
  // Leaving a preview lands here; make sure it is really over.
  useEffect(() => { stopPreview(); }, []);
  if (!PREVIEW_ENABLED) return <Off />;
  return (
    <>
      <AuthHeading title="Preview a role" sub="See the menu, dashboard and pages each role gets, without signing in. Uses the sample data; the real staff list is not touched. Development only." />
      <div style={{ display: 'grid', gap: 10 }}>
        {VISIBLE_ROLES.map((r) => (
          <div key={r.id} className="af-check" style={{ display: 'flex', alignItems: 'center', gap: 12, justifyContent: 'space-between', padding: '10px 14px' }}>
            <span style={{ minWidth: 0 }}><b>{r.name}</b><br /><span className="small muted">{r.description}</span></span>
            <span style={{ display: 'flex', gap: 6, flex: 'none' }}>
              <Link className="btn sm" href={`/preview/${r.id}/`}>Seagoing</Link>
              <Link className="btn sm" href={`/preview/${r.id}/?scheme=inland`}>Inland</Link>
            </span>
          </div>
        ))}
      </div>
      <p className="auth-note" style={{ marginTop: 12 }}>Direct links: <code>/preview/surveyor/</code>, <code>/preview/cert-manager/?scheme=inland</code>, …</p>
    </>
  );
}

/** /preview/<role>/: starts the preview and opens that role's dashboard. */
export function PreviewStart({ role }: { role: string }) {
  const router = useRouter();
  const scheme = useSearchParams().get('scheme') === 'inland' ? 'inland' : 'sea';
  const ok = PREVIEW_ENABLED && isRoleId(role);
  useEffect(() => {
    if (!ok) return;
    startPreview(role as RoleId);
    router.replace(routes.dashboard(scheme));
  }, [ok, role, router, scheme]);
  if (!PREVIEW_ENABLED) return <Off />;
  if (!isRoleId(role)) return <><AuthHeading title="Unknown role" sub={`There is no role called "${role}".`} /><Link className="btn primary" href="/preview/">Choose a role</Link></>;
  return <Loader />;
}
