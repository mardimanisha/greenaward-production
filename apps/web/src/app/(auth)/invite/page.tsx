import { Suspense } from 'react';
import { AcceptInvitePage } from '@/features/staff-access/AcceptInvitePage';

export const metadata = { title: 'Set up your account' };

export default function Page() {
  return <Suspense fallback={null}><AcceptInvitePage /></Suspense>;
}
