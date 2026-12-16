import Link from 'next/link';
import { SignInScreen } from '@gaf/ui';

export const metadata = { title: 'Sign in' };

export default function Page() {
  return (
    <SignInScreen audience="client" sub="Sign in to see your ships, certificates and audit results."
      footer={<p className="auth-note">New to Green Award? <Link href="/register/">Apply for certification</Link></p>} />
  );
}
