'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { readSession } from '@gaf/auth';
import { Loader } from '@/components/Loader';
import { readPreview, REVIEW_SITE } from '@/lib/preview';
import { routes } from '@/lib/routes';

/**
 * The app opens on the Seagoing workspace. A static export cannot redirect on the server, so this happens in the browser.
 * It is also where the installed app starts (public/manifest.webmanifest): a review build (NEXT_PUBLIC_ROLE_PREVIEW=true)
 * opens on the role picker unless someone is signed in or a role is already chosen; other builds open on sign-in.
 */
export default function Home() {
  const router = useRouter();
  useEffect(() => { router.replace(REVIEW_SITE && !readSession() && !readPreview() ? '/preview/' : routes.dashboard('sea')); }, [router]);
  return <Loader />;
}
