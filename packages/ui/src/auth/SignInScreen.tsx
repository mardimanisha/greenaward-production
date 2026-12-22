'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent, type ReactNode } from 'react';
import { AuthError, authService, compact, emailError, writeFlow, type Audience } from '@gaf/auth';
import { Field } from '../forms/Field';
import { PasswordField } from '../forms/PasswordField';
import { ErrorSummary, FormAlert } from '../forms/ErrorSummary';
import { AuthHeading } from './AuthShell';

/** Email + password. Staff then go to the code step on /sign-in/verify/; clients go straight to `successHref`. */
export function SignInScreen({ audience, sub, footer, successHref = '/home/', emailPlaceholder }: { audience: Audience; sub: string; footer: ReactNode; successHref?: string; /** An example address in the e-mail field. */ emailPlaceholder?: string }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const validate = () => compact({ email: emailError(email), password: password ? undefined : 'Enter your password.' });
  const errors = attempt ? validate() : {};

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setServerError(null);
    if (Object.keys(validate()).length) { setAttempt((a) => a + 1); return; }
    setBusy(true);
    try {
      const res = await authService.signIn(audience, email, password);
      if ('session' in res) { router.replace(successHref); return; }
      const { challengeId, maskedDestination, setup } = res;
      writeFlow({ challengeId, masked: maskedDestination, setup: setup ? { secret: setup.secret, qr: setup.qr } : undefined });
      router.push('/sign-in/verify/');
    } catch (err) {
      setServerError(err instanceof AuthError ? err.message : 'We could not reach the sign-in service. Check your connection and try again.');
      setPassword('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <AuthHeading title="Sign in" sub={sub} />
      <FormAlert message={serverError} />
      <ErrorSummary errors={errors} labels={{ email: 'Email', password: 'Password' }} attempt={attempt} />
      <form className="auth-form" onSubmit={submit} noValidate>
        <Field id="email" label="Email" type="email" autoComplete="username" placeholder={emailPlaceholder} value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} />
        <PasswordField id="password" label="Password" autoComplete="current-password" value={password} onChange={setPassword} error={errors.password} />
        <div className="auth-links"><span /><Link href="/forgot-password/">Forgot your password?</Link></div>
        <button type="submit" className="btn primary block" disabled={busy} aria-busy={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
      <div className="auth-divider" />
      {footer}
    </>
  );
}
