'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { readSession } from '@gaf/auth';
import { Loader } from '@/components/Loader';
import { routes } from '@/lib/routes';

/** A review build (NEXT_PUBLIC_ROLE_PREVIEW=true) opens on the role picker unless someone is signed in. */
const REVIEW_SITE = process.env.NEXT_PUBLIC_ROLE_PREVIEW === 'true';

/** The app opens on the Seagoing workspace. A static export cannot redirect on the server, so this happens in the browser. */
export default function Home() {
  const router = useRouter();
  useEffect(() => { router.replace(REVIEW_SITE && !readSession() ? '/preview/' : routes.dashboard('sea')); }, [router]);
  return <Loader />;
}
