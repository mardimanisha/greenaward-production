import { SignInScreen } from '@gaf/ui';

export const metadata = { title: 'Sign in' };

/* Staff only: ship companies have their own sign-in page on the client portal, so it is not mentioned here. */
export default function Page() {
  return (
    <SignInScreen audience="staff" successHref="/sea/" sub="Sign in with your Green Award work email." emailPlaceholder="name@greenaward.org"
      footer={<p className="auth-note">Staff accounts are by invitation. Ask a Green Award administrator to invite you.</p>} />
  );
}
