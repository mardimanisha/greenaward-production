import { SignInScreen } from '@gaf/ui';
import { InvitationNote } from '@/features/staff-access/AuthFrame';

export const metadata = { title: 'Sign in' };

/* Staff only: ship companies have their own sign-in page on the client portal, so it is not mentioned here. */
export default function Page() {
  return (
    <SignInScreen audience="staff" successHref="/sea/" sub="Sign in with your Green Award work email." emailPlaceholder="name@greenaward.org"
      footer={<InvitationNote />} />
  );
}
