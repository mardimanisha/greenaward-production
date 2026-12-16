import { RegisterForm } from '@/features/register/Register';

export const metadata = { title: 'Apply for certification: Inland shipping' };

export default function Page() {
  return <RegisterForm scheme="inland" />;
}
