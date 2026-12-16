'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { LAST_WORKSPACE } from '@/components/PortalShell';

/** After sign-in: open the workspace used last (Seagoing by default). */
export default function Home() {
  const router = useRouter();
  useEffect(() => {
    let ws = 'sea';
    try { ws = localStorage.getItem(LAST_WORKSPACE) === 'inland' ? 'inland' : 'sea'; } catch { /* storage blocked */ }
    router.replace(`/${ws}/`);
  }, [router]);
  return null;
}
