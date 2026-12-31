'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { EmptyState } from '@/components/EmptyState';

export default function NotFound() {
  const inland = usePathname()?.startsWith('/inland');
  return (
    <div className="boot nf">
      <EmptyState brand title="Page not found" text="This page does not exist, or the link is out of date.">
        <Link className="btn primary" href={inland ? '/inland/' : '/sea/'}>Go to the dashboard</Link>
      </EmptyState>
    </div>
  );
}
