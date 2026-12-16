'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { AuthError, authService, compact, confirmError, isCode, newPasswordError, staffTwoStep, type MfaSetup } from '@gaf/auth';
import { AuthHeading, CodeInput, ErrorSummary, FormAlert, PasswordField } from '@gaf/ui';

/** No email confirmation step: staff addresses are all inside the company, so the account works as soon as the password is set. */
type Stage = 'loading' | 'invalid' | 'password' | 'mfa';

/** Opened from the invitation email: /invite/?token=… Set a password, then connect an authenticator app. */
export function AcceptInvitePage() {
  const router = useRouter();
  const token = useSearchParams().get('token') ?? '';
  const [stage, setStage] = useState<Stage>('loading');
  const [invite, setInvite] = useState<{ email: string; name: string } | null>(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [setup, setSetup] = useState<MfaSetup | null>(null);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let live = true;
    authService.readInvite(token)
      .then((i) => { if (live) { setInvite(i); setStage('password'); } })
      .catch(() => { if (live) setStage('invalid'); });
    return () => { live = false; };
  }, [token]);

  const validate = () => compact({ password: newPasswordError(password), confirm: confirmError(password, confirm) });
  const errors = attempt ? validate() : {};

  const savePassword = async (e: FormEvent) => {
    e.preventDefault();
    setServerError(null);
    if (Object.keys(validate()).length) { setAttempt((a) => a + 1); return; }
    setBusy(true);
    try {
      const next = await authService.acceptInvite(token, password);
      if (!next) { router.replace('/sign-in/?welcome=1'); return; }
      setSetup(next);
      setStage('mfa');
    } catch (err) {
      setServerError(err instanceof AuthError ? err.message : 'We could not save your password. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const confirmApp = async (value: string) => {
    if (!setup || busy) return;
    if (!isCode(value)) { setCodeError('Enter the 6-digit code from your authenticator app.'); return; }
    setBusy(true);
    setCodeError(null);
    try {
      await authService.confirmMfaSetup(setup.challengeId, value);
      router.replace('/sea/');
    } catch (err) {
      setCodeError(err instanceof AuthError ? err.message : 'We could not check the code. Try again.');
      setCode('');
    } finally {
      setBusy(false);
    }
  };

  const copyKey = async () => {
    if (!setup) return;
    try { await navigator.clipboard.writeText(setup.secret.replace(/\s/g, '')); setCopied(true); } catch { /* the key stays visible to copy by hand */ }
  };

  if (stage === 'loading') return <AuthHeading title="Checking your invitation…" />;
  if (stage === 'invalid') {
    return (
      <>
        <AuthHeading title="This invitation does not work" sub="The link is not valid or has expired. Invitations last 7 days. Ask your Green Award administrator to send a new one." />
        <Link className="btn" href="/sign-in/">Go to sign in</Link>
      </>
    );
  }

  return (
    <>
      {staffTwoStep ? (
        <ol className="af-steps" aria-label="Steps">
          <li className={stage === 'password' ? 'on' : 'done'} aria-current={stage === 'password' ? 'step' : undefined}>1. Password</li>
          <li className={stage === 'mfa' ? 'on' : ''} aria-current={stage === 'mfa' ? 'step' : undefined}>2. Authenticator app</li>
        </ol>
      ) : null}

      {stage === 'password' ? (
        <>
          <AuthHeading title={`Welcome to Green Award${invite?.name ? `, ${invite.name.split(' ')[0]}` : ''}`} sub={<>You were invited to the staff console as <b>{invite?.email}</b>. Choose a password to set up your account. You will then sign in with your email and password.</>} />
          <FormAlert message={serverError} />
          <ErrorSummary errors={errors} labels={{ password: 'Password', confirm: 'Confirm password' }} attempt={attempt} />
          <form className="auth-form" onSubmit={savePassword} noValidate>
            <input type="email" name="username" autoComplete="username" value={invite?.email ?? ''} readOnly hidden />
            <PasswordField id="password" label="Create a password" autoComplete="new-password" showRules value={password} onChange={setPassword} error={errors.password} />
            <PasswordField id="confirm" label="Confirm password" autoComplete="new-password" value={confirm} onChange={setConfirm} error={errors.confirm} />
            <button type="submit" className="btn primary block" disabled={busy} aria-busy={busy}>{busy ? 'Saving…' : 'Continue'}</button>
          </form>
        </>
      ) : (
        <>
          <AuthHeading title="Set up two-step sign-in" sub="Staff accounts use Google Authenticator for a code at every sign-in." />
          <ol className="af-review" style={{ paddingLeft: 32, margin: 0, gap: 8 }}>
            <li>Install <b>Google Authenticator</b> on your phone and open it. Tap <b>+</b>, then <b>Scan a QR code</b>.</li>
            <li>{setup?.qr ? 'Scan this code, or choose to enter a setup key and type the key:' : 'Choose to enter a setup key, and type this key:'}
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 6 }}>
                {/* eslint-disable-next-line @next/next/no-img-element -- QR code returned by the sign-in service as a data URL */}
                {setup?.qr ? <img src={setup.qr} alt="QR code for your authenticator app" width={150} height={150} style={{ background: '#fff', borderRadius: 8, padding: 6 }} /> : null}
                <code className="mono" style={{ fontSize: 16, letterSpacing: '.08em', padding: '4px 8px', border: '1px solid var(--line)', borderRadius: 6 }}>{setup?.secret}</code>
                <button type="button" className="btn sm" onClick={copyKey}>{copied ? 'Copied' : 'Copy key'}</button>
              </div>
            </li>
            <li>Enter the 6-digit code the app shows.</li>
          </ol>
          <form className="auth-form" onSubmit={(e) => { e.preventDefault(); void confirmApp(code); }} noValidate>
            <CodeInput value={code} onChange={(v) => { setCode(v); setCodeError(null); }} onComplete={(v) => void confirmApp(v)} error={codeError ?? undefined} label="Code from Google Authenticator" />
            <button type="submit" className="btn primary block" disabled={busy} aria-busy={busy}>{busy ? 'Checking…' : 'Finish set-up'}</button>
          </form>
        </>
      )}
    </>
  );
}
