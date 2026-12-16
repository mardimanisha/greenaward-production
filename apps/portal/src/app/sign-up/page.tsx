'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/** Accounts are made by registering a ship: the old sign-up address leads there. */
export default function Page() {
  const router = useRouter();
  useEffect(() => { router.replace('/register/'); }, [router]);
  return <div className="boot"><span className="spinner" aria-label="Loading" /></div>;
}
