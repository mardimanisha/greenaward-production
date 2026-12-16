'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { AuthError, authService, compact, confirmError, emailError, newPasswordError } from '@gaf/auth';
import { Field } from '../forms/Field';
import { PasswordField } from '../forms/PasswordField';
import { CodeInput } from '../forms/CodeInput';
import { ErrorSummary, FormAlert } from '../forms/ErrorSummary';
import { AuthHeading } from './AuthShell';

export function ForgotPasswordScreen() {
  const [email, setEmail] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const error = attempt ? emailError(email) : undefined;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (emailError(email)) { setAttempt((a) => a + 1); document.getElementById('email')?.focus(); return; }
    setBusy(true);
    setServerError(null);
    try {
      await authService.requestPasswordReset(email);
      setSent(true);
    } catch {
      setServerError('We could not send the email. Try again in a moment.');
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <>
        {/* Same message whether or not the address has an account, so the page does not reveal who is registered. */}
        <AuthHeading title="Check your email" sub={<>If <b>{email.trim()}</b> has a Green Award account, we sent it a link to choose a new password. The link works for 1 hour.</>} />
        <div className="auth-actions">
          <Link className="btn primary" href="/sign-in/">Back to sign in</Link>
          <button type="button" className="btn" onClick={() => setSent(false)}>Use a different email</button>
        </div>
      </>
    );
  }
  return (
    <>
      <AuthHeading title="Reset your password" sub="Enter the email address you sign in with. We will send you a link to choose a new password." />
      <FormAlert message={serverError} />
      <form className="auth-form" onSubmit={submit} noValidate>
        <Field id="email" label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={error} />
        <button type="submit" className="btn primary block" disabled={busy} aria-busy={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
      </form>
      <p className="auth-note"><Link href="/sign-in/">Back to sign in</Link></p>
    </>
  );
}

/** Opened from the reset email: /reset-password/?token=… */
export function ResetPasswordScreen() {
  const token = useSearchParams().get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  // Shown once the service says the account has an authenticator app.
  const [needCode, setNeedCode] = useState(false);
  const [code, setCode] = useState('');

  const validate = () => compact({ password: newPasswordError(password), confirm: confirmError(password, confirm) });
  const errors = attempt ? validate() : {};

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (Object.keys(validate()).length) { setAttempt((a) => a + 1); return; }
    if (needCode && !/^\d{6}$/.test(code)) { setServerError('Enter the 6-digit code from your authenticator app.'); return; }
    setBusy(true);
    setServerError(null);
    try {
      await authService.resetPassword(token, password, needCode ? code : undefined);
      setDone(true);
    } catch (err) {
      if (err instanceof AuthError && err.code === 'mfa_required') setNeedCode(true);
      if (err instanceof AuthError && err.code === 'invalid_code') setCode('');
      setServerError(err instanceof AuthError ? err.message : 'We could not change your password. Try again.');
    } finally {
      setBusy(false);
    }
  };

  if (!token) {
    return (
      <>
        <AuthHeading title="This link does not work" sub="The reset link is missing or incomplete. Ask for a new one and use the latest email." />
        <Link className="btn primary" href="/forgot-password/">Ask for a new link</Link>
      </>
    );
  }
  if (done) {
    return (
      <>
        <AuthHeading title="Password changed" sub="You can now sign in with your new password. For your security, other devices have been signed out." />
        <Link className="btn primary" href="/sign-in/">Sign in</Link>
      </>
    );
  }
  return (
    <>
      <AuthHeading title="Choose a new password" />
      <FormAlert message={serverError} />
      <ErrorSummary errors={errors} labels={{ password: 'New password', confirm: 'Confirm password' }} attempt={attempt} />
      <form className="auth-form" onSubmit={submit} noValidate>
        <PasswordField id="password" label="New password" autoComplete="new-password" showRules value={password} onChange={setPassword} error={errors.password} />
        <PasswordField id="confirm" label="Confirm new password" autoComplete="new-password" value={confirm} onChange={setConfirm} error={errors.confirm} />
        {needCode ? <CodeInput label="Code from your authenticator app" value={code} onChange={(v) => { setCode(v); setServerError(null); }} /> : null}
        <button type="submit" className="btn primary block" disabled={busy} aria-busy={busy}>{busy ? 'Saving…' : 'Save new password'}</button>
      </form>
    </>
  );
}
