'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export default function NotFound() {
  const inland = usePathname()?.startsWith('/inland');
  return (
    <div className="boot">
      <div className="notice" style={{ display: 'grid', gap: 10, justifyItems: 'start' }}>
        <b>Page not found</b>
        <span>This page does not exist, or the link is out of date.</span>
        <Link className="btn primary" href={inland ? '/inland/' : '/sea/'}>Go to the dashboard</Link>
      </div>
    </div>
  );
}
