'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { AUTHENTICATOR, AuthError, authService, isCode, readFlow, useCountdown, writeFlow, type AuthFlow } from '@gaf/auth';
import { CodeInput } from '../forms/CodeInput';
import { FormAlert } from '../forms/ErrorSummary';
import { AuthHeading } from './AuthShell';

/** Second sign-in step: the six-digit code from email or an authenticator app. */
export function VerifyCodeScreen({ successHref }: { successHref: string }) {
  const router = useRouter();
  const [flow, setFlow] = useState<AuthFlow | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const resend = useCountdown(30);

  // The challenge lives in this tab's session storage; read it after mount.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setFlow(readFlow()); }, []);

  const verify = async (value: string) => {
    if (!flow?.challengeId || busy) return;
    if (!isCode(value)) { setError('Enter all 6 digits of the code.'); return; }
    setBusy(true);
    setError(null);
    try {
      await authService.verifyCode(flow.challengeId, value);
      writeFlow({ challengeId: undefined, masked: undefined, setup: undefined });
      router.replace(successHref);
    } catch (err) {
      setError(err instanceof AuthError ? err.message : 'We could not check the code. Try again.');
      setCode('');
    } finally {
      setBusy(false);
    }
  };
  const submit = (e: FormEvent) => { e.preventDefault(); void verify(code); };
  const sendAgain = async () => {
    if (!flow?.challengeId) return;
    await authService.resendCode(flow.challengeId);
    setNotice('We sent a new code. Use the latest one.');
    resend.start(30);
  };

  if (flow && !flow.challengeId) {
    return (
      <>
        <AuthHeading title="Your sign-in has expired" sub="For your security, the code step only lasts a few minutes. Sign in again to get a new code." />
        <Link className="btn primary" href="/sign-in/">Sign in again</Link>
      </>
    );
  }

  const app = flow?.masked === AUTHENTICATOR;
  const setup = flow?.setup;
  return (
    <>
      {setup ? (
        <>
          <AuthHeading title="Connect Google Authenticator" sub="Your account needs a second step at every sign-in. Do this once now." />
          <ol className="auth-note" style={{ display: 'grid', gap: 8, paddingLeft: 18, margin: '0 0 12px' }}>
            <li>Install <b>Google Authenticator</b> on your phone (App Store or Google Play) and open it. Tap <b>+</b>, then <b>Scan a QR code</b>.</li>
            <li>Scan this code, or choose to enter a setup key and type the key below.
              <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }}>
                {/* eslint-disable-next-line @next/next/no-img-element -- QR code returned by the sign-in service as a data URL */}
                {setup.qr ? <img src={setup.qr} alt="QR code for your authenticator app" width={150} height={150} style={{ background: '#fff', borderRadius: 8, padding: 6 }} /> : null}
                <code className="mono" style={{ fontSize: 15, letterSpacing: '.08em', padding: '4px 8px', border: '1px solid var(--line)', borderRadius: 6, wordBreak: 'break-all' }}>{setup.secret}</code>
              </div>
            </li>
            <li>Enter the 6-digit code the app shows under <b>Green Award</b>.</li>
          </ol>
        </>
      ) : (
        <AuthHeading title="Enter your code" sub={app
          ? <>Open <b>Google Authenticator</b> and enter the 6-digit code it shows under Green Award. A new code appears every 30 seconds.</>
          : <>We sent a 6-digit code to <b>{flow?.masked ?? 'your email'}</b>. It expires in 10 minutes. If you use an authenticator app, enter the code it shows.</>} />
      )}
      <FormAlert message={notice} tone="good" />
      <form className="auth-form" onSubmit={submit} noValidate>
        <CodeInput value={code} onChange={(v) => { setCode(v); setError(null); }} onComplete={(v) => void verify(v)} error={error ?? undefined} />
        <button type="submit" className="btn primary block" disabled={busy || !flow} aria-busy={busy}>{busy ? 'Checking…' : 'Verify and sign in'}</button>
      </form>
      <div className="auth-links">
        {app ? <span className="auth-note">New phone, or switching apps? Ask the administrator to reset your two-factor sign-in. You then scan a new QR code.</span>
          : resend.left > 0 ? <span className="auth-note">You can ask for a new code in {resend.left} s</span> : <button type="button" className="btn sm ghost" onClick={sendAgain}>Send a new code</button>}
        <Link href="/sign-in/">Use a different account</Link>
      </div>
    </>
  );
}
