import { Suspense } from 'react';
import { Loader } from '@/components/Loader';
import { PreviewStart } from '@/features/preview/PreviewPages';
import { PREVIEW_ROLES } from '@/lib/preview';

export const metadata = { title: 'Role preview' };

/** One page per role, e.g. /preview/surveyor/ (static export). */
export function generateStaticParams() {
  return PREVIEW_ROLES.map((role) => ({ role }));
}
export const dynamicParams = false;

export default async function Page({ params }: { params: Promise<{ role: string }> }) {
  const { role } = await params;
  return <Suspense fallback={<Loader />}><PreviewStart role={role} /></Suspense>;
}
