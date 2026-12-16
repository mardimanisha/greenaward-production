/**
 * Account service shared by the GAF console (staff) and the Client Portal (ship companies).
 *
 * Both apps only talk to the `AuthService` interface. `authService` (active.ts) is the Supabase service when
 * NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are set (supabase.ts), and this mock otherwise.
 * Mock behaviour, for testing the screens:
 *  - sign-in accepts any well-formed email with a password of 12+ characters; clients are then signed in, staff get a code step;
 *  - code steps accept any 6-digit code except 000000 (shows the error state);
 *  - an email ending in "@taken.test" is treated as already registered;
 *  - staff invite links carry a token of the form "inv_<email>" (made on the Users page);
 *  - staff sign-in only works for approved (active) staff in the console's staff list, which the console
 *    hands to the mock with `setMockStaffDirectory`. With the real API the server makes this check.
 */
export type Audience = 'staff' | 'client';

export interface SignUpInput {
  organisation: { name: string; type: string; country: string; website: string; schemes: ('sea' | 'inland')[]; fleetSize: string };
  contact: { firstName: string; lastName: string; jobTitle: string; email: string; phone: string };
  password: string;
  acceptedTerms: boolean;
}

/** GAF console: a staff member asks for an account with the role and workspaces they need. An administrator approves it. */
export interface StaffSignUpInput {
  name: string;
  email: string;
  role: string;
  schemes: ('sea' | 'inland')[];
  password: string;
}

/** Where a staff account stands, as far as signing in is concerned. */
export type StaffAccess = 'active' | 'pending' | 'declined' | 'invited' | 'deactivated' | 'unknown';

export interface Session { email: string; name: string; audience: Audience; expiresAt: number }

export type AuthErrorCode = 'invalid_credentials' | 'invalid_code' | 'code_expired' | 'email_taken' | 'invalid_link' | 'network'
  | 'pending_approval' | 'access_declined' | 'account_disabled' | 'invite_not_accepted' | 'email_not_confirmed'
  /** The account has an authenticator app: its code is needed before this step (e.g. a password reset). */
  | 'mfa_required';

export class AuthError extends Error {
  constructor(public code: AuthErrorCode, message: string) { super(message); }
}

export interface MfaSetup {
  challengeId: string;
  email: string;
  /** Key to type into an authenticator app. */
  secret: string;
  /** QR code (SVG data URL) of the same key, when the provider gives one. */
  qr?: string;
}

/** After email and password: signed in (clients), or the code step still to do (staff). */
export type SignInResult = { session: Session } | { challengeId: string; maskedDestination: string; setup?: MfaSetup };

export interface AuthService {
  /** Checks email and password. Clients are then signed in; staff also need a code from their authenticator app. */
  signIn(audience: Audience, email: string, password: string): Promise<SignInResult>;
  verifyCode(challengeId: string, code: string): Promise<Session>;
  resendCode(challengeId: string): Promise<void>;
  /** Client Portal only: ship companies create their own account. */
  signUp(input: SignUpInput): Promise<{ email: string }>;
  /** GAF console only: staff ask for an account; they can sign in once an administrator approves it. */
  signUpStaff(input: StaffSignUpInput): Promise<{ email: string }>;
  resendVerification(email: string): Promise<void>;
  /** GAF console only: staff accept an invitation, set a password and set up an authenticator app. */
  readInvite(token: string): Promise<{ email: string; name: string }>;
  /** Resolves to null when there is no authenticator step (staff two-factor sign-in is off): the person signs in next. */
  acceptInvite(token: string, password: string): Promise<MfaSetup | null>;
  confirmMfaSetup(challengeId: string, code: string): Promise<Session>;
  requestPasswordReset(email: string): Promise<void>;
  /** `code`: the authenticator app code, needed when the account has one (the call fails with 'mfa_required' without it). */
  resetPassword(token: string, password: string, code?: string): Promise<void>;
  signOut(): Promise<void>;
}

/* ---------- mock ---------- */

const wait = (ms = 650) => new Promise((r) => setTimeout(r, ms));
const store = {
  get<T>(key: string): T | null { try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : null; } catch { return null; } },
  set(key: string, value: unknown) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage blocked */ } },
};
const ACCOUNTS = 'gaf-mock-accounts';
const SESSION = 'gaf-session';

const maskEmail = (email: string) => {
  const [user, domain] = email.split('@');
  return `${user.slice(0, 1)}${'•'.repeat(Math.max(2, user.length - 1))}@${domain}`;
};
const challengeFor = (audience: Audience, email: string) => `ch_${audience}_${encodeURIComponent(email.trim().toLowerCase())}`;
const parseChallenge = (id: string) => {
  const m = /^ch_(staff|client)_(.+)$/.exec(id);
  return m ? { audience: m[1] as Audience, email: decodeURIComponent(m[2]) } : null;
};
const inviteEmail = (token: string) => (token.startsWith('inv_') ? decodeURIComponent(token.slice(4)) : '');

function mockSession(audience: Audience, email: string): Session {
  const contact = store.get<Record<string, SignUpInput>>(ACCOUNTS)?.[email]?.contact;
  const session: Session = { email, name: contact ? `${contact.firstName} ${contact.lastName}` : email, audience, expiresAt: Date.now() + 8 * 3600_000 };
  store.set(SESSION, session);
  return session;
}

let staffDirectory: (email: string) => StaffAccess = () => 'active';
/** Mock only: lets the console tell the mock which staff are approved. The real API checks this on the server. */
export function setMockStaffDirectory(lookup: (email: string) => StaffAccess) { staffDirectory = lookup; }

const BAD_CREDENTIALS = 'The email or password is not right. Check them and try again.';
const STAFF_BLOCKED: Partial<Record<StaffAccess, [AuthErrorCode, string]>> = {
  unknown: ['invalid_credentials', BAD_CREDENTIALS],
  pending: ['pending_approval', 'Your account request is waiting for an administrator to approve it. You can sign in once it is approved; we will email you.'],
  declined: ['access_declined', 'Your account request was not approved. Contact a Green Award administrator if you think this is a mistake.'],
  invited: ['invite_not_accepted', 'Finish setting up your account from the invitation email first, then sign in.'],
  deactivated: ['account_disabled', 'This account has been deactivated. Contact a Green Award administrator.'],
};

export const mockAuthService: AuthService = {
  async signIn(audience, email, password) {
    await wait();
    if (password.length < 12) throw new AuthError('invalid_credentials', BAD_CREDENTIALS);
    if (audience === 'staff') {
      const blocked = STAFF_BLOCKED[staffDirectory(email.trim().toLowerCase())];
      if (blocked) throw new AuthError(blocked[0], blocked[1]);
      return { challengeId: challengeFor(audience, email), maskedDestination: maskEmail(email.trim()) };
    }
    return { session: mockSession('client', email.trim().toLowerCase()) };
  },
  async verifyCode(challengeId, code) {
    await wait();
    const c = parseChallenge(challengeId);
    if (!c) throw new AuthError('code_expired', 'This sign-in has expired. Start again.');
    if (code === '000000') throw new AuthError('invalid_code', 'That code is not right. Check the latest code and try again.');
    return mockSession(c.audience, c.email);
  },
  async resendCode() { await wait(400); },
  async signUp(input) {
    await wait(900);
    const email = input.contact.email.trim().toLowerCase();
    const accounts = store.get<Record<string, SignUpInput>>(ACCOUNTS) ?? {};
    if (accounts[email] || email.endsWith('@taken.test')) throw new AuthError('email_taken', 'An account with this email already exists. Sign in instead, or reset your password.');
    accounts[email] = { ...input, password: '' }; // never store the password, even in the mock
    store.set(ACCOUNTS, accounts);
    return { email };
  },
  async signUpStaff(input) {
    await wait(900);
    const email = input.email.trim().toLowerCase();
    if (staffDirectory(email) !== 'unknown' || email.endsWith('@taken.test')) {
      throw new AuthError('email_taken', 'This email already has a staff account or a request waiting. Sign in instead, or reset your password.');
    }
    return { email }; // the password goes to the identity provider; the console records the request
  },
  async resendVerification() { await wait(400); },
  async readInvite(token) {
    await wait(300);
    const email = inviteEmail(token);
    if (!email) throw new AuthError('invalid_link', 'This invitation link is not valid or has expired. Ask your administrator to send a new one.');
    const name = email.split('@')[0].split(/[._-]/).map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
    return { email, name };
  },
  async acceptInvite(token) {
    await wait();
    const email = inviteEmail(token);
    if (!email) throw new AuthError('invalid_link', 'This invitation link is not valid or has expired. Ask your administrator to send a new one.');
    return null;
  },
  async confirmMfaSetup(challengeId, code) { return mockAuthService.verifyCode(challengeId, code); },
  async requestPasswordReset() { await wait(); },
  async resetPassword(token) {
    await wait();
    if (!token) throw new AuthError('invalid_link', 'This reset link is not valid or has expired. Ask for a new one.');
  },
  async signOut() { try { localStorage.removeItem(SESSION); } catch { /* storage blocked */ } },
};

/** The signed-in session in this browser, if any and not expired. */
export function readSession(): Session | null {
  const s = store.get<Session>(SESSION);
  return s && s.expiresAt > Date.now() ? s : null;
}

/* ---------- hand-off between steps (this browser tab only, never in the URL) ---------- */

const FLOW = 'gaf-auth-flow';
export interface AuthFlow {
  challengeId?: string;
  masked?: string;
  signedUpEmail?: string;
  /** First sign-in without an authenticator app yet: the key and QR code to connect one. */
  setup?: { secret: string; qr?: string };
}

export function readFlow(): AuthFlow {
  try { return JSON.parse(sessionStorage.getItem(FLOW) ?? '{}') as AuthFlow; } catch { return {}; }
}
export function writeFlow(patch: AuthFlow) {
  try { sessionStorage.setItem(FLOW, JSON.stringify({ ...readFlow(), ...patch })); } catch { /* storage blocked */ }
}
