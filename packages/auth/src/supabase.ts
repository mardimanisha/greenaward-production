/**
 * Supabase implementation of `AuthService`. Used when NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY
 * are set; otherwise the apps keep using the mock (see service.ts).
 *
 * Staff sign in with email + password, then a 6-digit code from an authenticator app (Supabase MFA, TOTP);
 * staff without an authenticator yet connect one during their first sign-in.
 * Ship companies (Client Portal) sign in with email and password only.
 * Staff accounts (approved, pending, declined…) live in the Green Award API, not in Supabase: see api.ts.
 * Supabase only checks the password and the authenticator code.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { api, ApiError } from './api';
import { AuthError, type Audience, type AuthService, type MfaSetup, type Session, type StaffAccess } from './service';

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
/** Staff two-factor sign-in (authenticator app) is off for now; set NEXT_PUBLIC_STAFF_2FA=on, and STAFF_TWO_FACTOR=on in the API, to turn it back on. */
const STAFF_2FA = process.env.NEXT_PUBLIC_STAFF_2FA === 'on';
/** Whether staff set up and use an authenticator app, so screens only mention it when it is on. */
export const staffTwoStep = STAFF_2FA;

export const supabaseConfigured = Boolean(URL && KEY);

let client: SupabaseClient | null = null;
/** The browser Supabase client, or null when Supabase is not configured (mock mode). */
export function getSupabase(): SupabaseClient | null {
  if (!supabaseConfigured || typeof window === 'undefined') return null;
  client ??= createClient(URL, KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'gaf-sb-auth' } });
  return client;
}
const sb = () => {
  const c = getSupabase();
  if (!c) throw new AuthError('network', 'The sign-in service is not configured.');
  return c;
};

const SESSION = 'gaf-session';
/** Marker the code screen uses to say "open your authenticator app" instead of "we sent a code". */
export const AUTHENTICATOR = 'your authenticator app';

const BAD = 'The email or password is not right. Check them and try again.';
const BLOCKED: Partial<Record<StaffAccess, AuthError>> = {
  pending: new AuthError('pending_approval', 'Your account request is waiting for an administrator to approve it. You can sign in once it is approved.'),
  declined: new AuthError('access_declined', 'Your account request was not approved. Contact a Green Award administrator if you think this is a mistake.'),
  invited: new AuthError('invite_not_accepted', 'Finish setting up your account from the invitation link first, then sign in.'),
  deactivated: new AuthError('account_disabled', 'This account has been deactivated. Contact a Green Award administrator.'),
};

const fail = (e: { code?: string; message?: string; status?: number } | null | undefined, fallback: AuthError): never => {
  if (!e) throw fallback;
  if (e.code === 'email_not_confirmed') throw new AuthError('email_not_confirmed', 'Confirm your email address first: open the link we sent you, then sign in.');
  if (e.code === 'user_already_exists' || e.code === 'email_exists') throw new AuthError('email_taken', 'An account with this email already exists. Sign in instead, or reset your password.');
  if (e.code === 'weak_password') throw new AuthError('invalid_credentials', e.message ?? 'Choose a stronger password.');
  if (e.code === 'over_email_send_rate_limit' || e.status === 429) throw new AuthError('network', 'Too many attempts. Wait a few minutes and try again.');
  if (!e.status || e.status >= 500) throw new AuthError('network', 'We could not reach the sign-in service. Check your connection and try again.');
  throw fallback;
};

/**
 * With "Confirm email" on, signing up an email that already has an account returns a look-alike user and
 * no error (so outsiders cannot probe for accounts). That user has no identities.
 */
const alreadyRegistered = (user: { identities?: unknown[] } | null) => !!user && Array.isArray(user.identities) && user.identities.length === 0;

/* challenge ids: "mfa|<audience>|<factorId>|<challengeId>" or "enroll|<audience>|<factorId>" */
const parse = (id: string) => {
  const [kind, audience, factorId, challengeId] = id.split('|');
  if ((kind !== 'mfa' && kind !== 'enroll') || !factorId) return null;
  return { kind, audience: audience as Audience, factorId, challengeId };
};

/** Connects a new authenticator app: removes half-finished ones first, then returns the key and QR code. */
async function enroll(audience: Audience, email: string): Promise<MfaSetup> {
  const c = sb();
  const { data: list } = await c.auth.mfa.listFactors();
  for (const f of list?.all ?? []) if (f.factor_type === 'totp' && f.status !== 'verified') await c.auth.mfa.unenroll({ factorId: f.id });
  const { data, error } = await c.auth.mfa.enroll({ factorType: 'totp', issuer: 'Green Award', friendlyName: `Green Award ${new Date().toISOString().slice(0, 10)}` });
  if (error || !data) fail(error, new AuthError('network', 'Could not start the authenticator setup. Try again.'));
  const secret = data!.totp.secret.replace(/(.{4})/g, '$1 ').trim();
  return { challengeId: `enroll|${audience}|${data!.id}`, email, secret, qr: data!.totp.qr_code };
}

/** The signed-in person's staff account, from the API: approved, pending, declined… or none. */
async function staffAccess(): Promise<{ access: StaffAccess | 'none'; name?: string }> {
  try {
    return await api<{ access: StaffAccess | 'none'; name?: string }>('/staff-access');
  } catch (e) {
    throw new AuthError('network', e instanceof ApiError && e.status ? e.message : 'We could not reach the Green Award service. Try again.');
  }
}

async function finish(audience: Audience): Promise<Session> {
  const c = sb();
  const { data } = await c.auth.getSession();
  const s = data.session;
  if (!s) throw new AuthError('code_expired', 'This sign-in has expired. Start again.');
  const meta = (s.user.user_metadata ?? {}) as Record<string, string>;
  let name = meta.name || [meta.firstName, meta.lastName].filter(Boolean).join(' ') || (s.user.email ?? '');
  if (audience === 'staff') {
    const row = await staffAccess();
    if (row.name) name = row.name;
    // The sign-in date is a convenience; a failure here does not stop the sign-in.
    await api('/me/sign-in', { method: 'POST' }).catch(() => undefined);
  } else {
    // Links an invitation and registers the company from the sign-up form on first sign-in. The portal pages
    // ask the API again, so a failure here does not stop the sign-in.
    await api('/portal/sign-in', { method: 'POST' }).catch(() => undefined);
  }
  const session: Session = { email: (s.user.email ?? '').toLowerCase(), name, audience, expiresAt: (s.expires_at ?? 0) * 1000 || Date.now() + 3600_000 };
  try { localStorage.setItem(SESSION, JSON.stringify(session)); } catch { /* storage blocked */ }
  return session;
}

/** With two-factor sign-in off, the invitation ends here: sign out so the person signs in with email and password. */
async function afterInvite(email: string): Promise<MfaSetup | null> {
  if (STAFF_2FA) return enroll('staff', email);
  await sb().auth.signOut();
  return null;
}

export const supabaseAuthService: AuthService = {
  async signIn(audience, email, password) {
    const c = sb();
    const { data, error } = await c.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    if (error || !data.user) fail(error, new AuthError('invalid_credentials', BAD));
    const meta = (data.user!.user_metadata ?? {}) as Record<string, string>;
    if (audience === 'staff') {
      // The password was right. Ask the API whether this person may use the console.
      const row = await staffAccess().catch(async (e: unknown) => { await c.auth.signOut(); throw e; });
      let blocked = row.access === 'none' ? undefined : BLOCKED[row.access];
      if (row.access === 'none') {
        // No staff account yet: the first sign-in after a staff sign-up records the request, or accepts the
        // invitation the person signed up from (its token is saved with the account).
        const res = meta.audience === 'client'
          ? { result: 'client' }
          : await api<{ result: string }>('/staff-access/request', { method: 'POST' }).catch(() => ({ result: 'error' }));
        blocked = res.result === 'accepted' ? undefined
          : res.result === 'client' ? new AuthError('invalid_credentials', 'This is not a staff account. Ship companies sign in on the Client portal.')
          : res.result === 'invited' ? BLOCKED.invited
          : res.result === 'error' ? new AuthError('network', 'We could not reach the Green Award service. Try again.')
          : new AuthError('pending_approval', 'Your account request is now with the administrator. You can sign in once it is approved.');
      }
      if (blocked) { await c.auth.signOut(); throw blocked; }
    } else if (meta.audience !== 'client') {
      await c.auth.signOut();
      throw new AuthError('invalid_credentials', BAD);
    } else {
      // Client Portal: email and password are enough.
      return { session: await finish('client') };
    }
    if (audience === 'staff' && !STAFF_2FA) return { session: await finish('staff') };
    const { data: f } = await c.auth.mfa.listFactors();
    const totp = f?.totp?.[0];
    if (!totp) {
      const setup = await enroll(audience, data.user!.email ?? email);
      return { challengeId: setup.challengeId, maskedDestination: AUTHENTICATOR, setup };
    }
    const { data: ch, error: chErr } = await c.auth.mfa.challenge({ factorId: totp.id });
    if (chErr || !ch) fail(chErr, new AuthError('network', 'Could not start the code step. Try again.'));
    return { challengeId: `mfa|${audience}|${totp.id}|${ch!.id}`, maskedDestination: AUTHENTICATOR };
  },

  async verifyCode(challengeId, code) {
    const c = sb();
    const p = parse(challengeId);
    if (!p) throw new AuthError('code_expired', 'This sign-in has expired. Start again.');
    const { error } = p.kind === 'enroll'
      ? await c.auth.mfa.challengeAndVerify({ factorId: p.factorId, code })
      : await c.auth.mfa.verify({ factorId: p.factorId, challengeId: p.challengeId, code });
    if (error) {
      if (error.code === 'mfa_challenge_expired') throw new AuthError('code_expired', 'The code step expired. Sign in again.');
      fail(error.status && error.status < 500 ? { status: 400 } : error, new AuthError('invalid_code', 'That code is not right. Check the code in your authenticator app and try again.'));
    }
    return finish(p.audience);
  },

  async resendCode() { /* authenticator codes are not sent; a new one shows in the app every 30 seconds */ },

  async signUp(input) {
    const email = input.contact.email.trim().toLowerCase();
    const { data, error } = await sb().auth.signUp({
      email, password: input.password,
      options: {
        emailRedirectTo: `${window.location.origin}/sign-in/`,
        data: { audience: 'client', name: `${input.contact.firstName} ${input.contact.lastName}`.trim(), firstName: input.contact.firstName, lastName: input.contact.lastName, jobTitle: input.contact.jobTitle, phone: input.contact.phone, organisation: input.organisation },
      },
    });
    if (error) fail(error, new AuthError('network', 'We could not create the account. Try again.'));
    if (alreadyRegistered(data.user)) throw new AuthError('email_taken', 'An account with this email already exists. Sign in instead, or reset your password.');
    if (data.session) await sb().auth.signOut();
    return { email };
  },

  async signUpStaff(input) {
    const email = input.email.trim().toLowerCase();
    const { data, error } = await sb().auth.signUp({
      email, password: input.password,
      options: { emailRedirectTo: `${window.location.origin}/sign-in/`, data: { audience: 'staff', name: input.name.trim(), role: input.role, schemes: input.schemes } },
    });
    if (error) fail(error, new AuthError('network', 'We could not send the request. Try again.'));
    if (alreadyRegistered(data.user)) throw new AuthError('email_taken', 'This email already has an account. Sign in instead, or ask the administrator to approve or add it on Users and roles.');
    // With email confirmation off there is a session already: record the request now. Otherwise it is recorded at
    // the first sign-in. The request waits for an administrator; nobody stays signed in meanwhile.
    if (data.session) {
      await api('/staff-access/request', { method: 'POST' }).catch(() => undefined);
      await sb().auth.signOut();
    }
    return { email };
  },

  async resendVerification(email) {
    const { error } = await sb().auth.resend({ type: 'signup', email: email.trim().toLowerCase() });
    if (error) fail(error, new AuthError('network', 'We could not send the email. Try again later.'));
  },

  async readInvite(token) {
    const bad = new AuthError('invalid_link', 'This invitation link is not valid or has expired. Ask your administrator to send a new one.');
    if (!/^[0-9a-f-]{36}$/i.test(token)) throw bad;
    try {
      return await api<{ email: string; name: string }>(`/invites/${token}`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 0) throw new AuthError('network', e.message);
      throw bad;
    }
  },

  async acceptInvite(token, password) {
    const invite = await supabaseAuthService.readInvite(token);
    const c = sb();
    // Opened from Supabase's invitation email: the link has already signed this person in, so only the password is set.
    const { data: existing } = await c.auth.getSession();
    if (existing.session?.user.email?.toLowerCase() === invite.email.toLowerCase()) {
      const { error: pwError } = await c.auth.updateUser({ password });
      if (pwError) fail(pwError, new AuthError('network', 'We could not save your password. Try again.'));
      try {
        await api(`/invites/${token}/accept`, { method: 'POST' });
      } catch (e) {
        await c.auth.signOut();
        throw new AuthError(e instanceof ApiError && e.status === 0 ? 'network' : 'invalid_link', e instanceof Error ? e.message : 'The invitation could not be accepted.');
      }
      return afterInvite(invite.email);
    }
    const { data, error } = await c.auth.signUp({ email: invite.email, password, options: { emailRedirectTo: `${window.location.origin}/sign-in/`, data: { audience: 'staff', name: invite.name, invite_token: token } } });
    if (error) fail(error, new AuthError('network', 'We could not set up the account. Try again.'));
    if (alreadyRegistered(data.user)) throw new AuthError('email_taken', 'This email already has an account. Sign in with it instead, or ask the administrator to send a new invitation.');
    // Staff email addresses are all inside the company, so no confirmation step is needed ("Confirm email" is off in Supabase).
    // If the project still has it on, there is no session yet: sign in straight away, and say what to change if that is refused.
    if (!data.session) {
      const { error: signInError } = await c.auth.signInWithPassword({ email: invite.email, password });
      if (signInError) {
        if (signInError.code === 'email_not_confirmed') throw new AuthError('email_not_confirmed', 'Your account was created, but this invitation cannot sign you in yet. Ask your Green Award administrator for a new one.');
        fail(signInError, new AuthError('network', 'We could not sign you in. Try again.'));
      }
    }
    try {
      await api(`/invites/${token}/accept`, { method: 'POST' });
    } catch (e) {
      await c.auth.signOut();
      throw new AuthError(e instanceof ApiError && e.status === 0 ? 'network' : 'invalid_link', e instanceof Error ? e.message : 'The invitation could not be accepted.');
    }
    return afterInvite(invite.email);
  },

  async confirmMfaSetup(challengeId, code) { return supabaseAuthService.verifyCode(challengeId, code); },

  async requestPasswordReset(email) {
    const { error } = await sb().auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: `${window.location.origin}/reset-password/?token=email` });
    // Same answer whether or not the account exists, so the form does not reveal who has one.
    if (error && (!error.status || error.status >= 500 || error.status === 429)) fail(error, new AuthError('network', 'Try again later.'));
  },

  async resetPassword(_token, password, code) {
    const c = sb();
    const { data } = await c.auth.getSession();
    if (!data.session) throw new AuthError('invalid_link', 'This reset link is not valid or has expired. Ask for a new one.');
    // The reset link signs in with the email only. With an authenticator app connected, Supabase changes the
    // password only after its code is entered too.
    const { data: aal } = await c.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal?.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
      if (!code) throw new AuthError('mfa_required', 'Enter the 6-digit code from your authenticator app to confirm it is you.');
      const { data: f } = await c.auth.mfa.listFactors();
      const totp = f?.totp?.[0];
      if (!totp) throw new AuthError('network', 'Your authenticator app could not be found. Ask an administrator to reset it.');
      const { error: mfaError } = await c.auth.mfa.challengeAndVerify({ factorId: totp.id, code });
      if (mfaError) fail(mfaError.status && mfaError.status < 500 ? { status: 400 } : mfaError, new AuthError('invalid_code', 'That code is not right. Check the code in your authenticator app and try again.'));
    }
    const { error } = await c.auth.updateUser({ password });
    if (error) fail(error, new AuthError('invalid_link', error.message || 'Could not change the password. Ask for a new link.'));
    await c.auth.signOut();
  },

  async signOut() {
    try { localStorage.removeItem(SESSION); } catch { /* storage blocked */ }
    await getSupabase()?.auth.signOut();
  },
};
