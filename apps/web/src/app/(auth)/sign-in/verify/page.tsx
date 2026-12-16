import { VerifyCodeScreen } from '@gaf/ui';

export const metadata = { title: 'Enter your code' };

export default function Page() {
  return <VerifyCodeScreen successHref="/sea/" />;
}
