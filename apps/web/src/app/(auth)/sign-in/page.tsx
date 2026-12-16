import { SignInScreen } from '@gaf/ui';
import { PORTAL_URL } from '@/lib/config';

export const metadata = { title: 'Sign in' };

export default function Page() {
  return (
    <SignInScreen audience="staff" successHref="/sea/" sub="Sign in with your Green Award work email."
      footer={
        <div style={{ display: 'grid', gap: 8 }}>
          <p className="auth-note">Staff accounts are by invitation. Ask a Green Award administrator to invite you.</p>
          <p className="auth-note">Ship companies sign in to the <a href={PORTAL_URL}>Client portal</a>.</p>
        </div>
      } />
  );
}
