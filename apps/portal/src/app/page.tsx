'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/** The portal opens on sign-in. A static export cannot redirect on the server, so this happens in the browser. */
export default function Home() {
  const router = useRouter();
  useEffect(() => { router.replace('/sign-in/'); }, [router]);
  return null;
}
