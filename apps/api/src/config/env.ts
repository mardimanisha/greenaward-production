import { databaseUrl } from './database-url';

/** Settings come from environment variables only (apps/api/.env locally). Bad values stop the start-up. */
export interface Env {
  PORT: number;
  /** Web addresses allowed to call the API from a browser. */
  CORS_ORIGINS: string[];
  /** PostgreSQL connection string. Optional while developing; the health check then reports the database as not configured. */
  DATABASE_URL?: string;
  /** Largest number of database connections the API keeps open. */
  DATABASE_POOL_MAX: number;
  /** Supabase project address, e.g. https://abc.supabase.co. Sign-in tokens are checked against its public keys. */
  SUPABASE_URL?: string;
  /** Only for projects still on the legacy shared JWT secret (HS256). Leave empty for signing keys. */
  SUPABASE_JWT_SECRET?: string;
  /**
   * Supabase's public (anon / publishable) key, the same one the web apps use. Client registration creates the
   * sign-in with it, through Supabase's normal sign-up, so Supabase sends its confirmation email. Not a secret.
   */
  SUPABASE_ANON_KEY?: string;
  /**
   * Supabase's service role key (secret). For staff invitation emails and for resetting a person's authenticator app (Users and roles >
   * Reset 2FA, or scripts/reset-authenticator.ts). Without it, that one action is refused. Never put it in a web app.
   */
  SUPABASE_SERVICE_ROLE_KEY?: string;
  /** Address of the Client Portal; the confirmation email links back to its sign-in page. */
  PORTAL_URL: string;
  /** Address of the staff console; links in staff emails (invitations, approvals) point here. */
  CONSOLE_URL: string;
  /**
   * How email is sent: log (written to the API log), inbox (saved on this machine and shown at /v1/dev/mail; local
   * testing only) or smtp (a real provider, SMTP_* settings).
   */
  MAIL_TRANSPORT: 'log' | 'inbox' | 'smtp';
  /** Folder for MAIL_TRANSPORT=inbox. */
  MAIL_INBOX_DIR: string;
  /** SMTP server, only for MAIL_TRANSPORT=smtp. SMTP_PASS is a secret. */
  SMTP?: { host: string; port: number; secure: boolean; user?: string; pass?: string };
  /** Sender shown on emails. */
  MAIL_FROM: string;
  /** Where clients' replies go (Reply-To of client emails), per workspace: the Seagoing and Inland teams. */
  MAIL_REPLY_TO_SEA: string;
  MAIL_REPLY_TO_INLAND: string;
  /** Where uploaded files are kept: local (a folder, FILES_DIR), s3 (a private bucket, FILES_BUCKET) or memory (tests). */
  FILE_STORE: 'local' | 's3' | 'memory';
  FILES_DIR: string;
  FILES_BUCKET?: string;
}

/** AWS creates the secret with `not-set` in every field until someone fills it in (infra/aws/environment.yaml). */
const secret = (v: unknown) => { const s = String(v ?? '').trim(); return s && s !== 'not-set' ? s : undefined; };

export function validateEnv(raw: Record<string, unknown>): Env {
  const port = Number(raw.PORT || 4000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be a number from 1 to 65535.');
  const origins = String(raw.CORS_ORIGINS || 'http://localhost:3000,http://localhost:3001')
    .split(',').map((o) => o.trim()).filter(Boolean);
  if (origins.includes('*')) throw new Error('CORS_ORIGINS must list exact addresses, not *.');

  const url = databaseUrl(raw);
  if (url && !/^postgres(ql)?:\/\//.test(url)) throw new Error('DATABASE_URL must start with postgresql://');
  if (!url && raw.NODE_ENV === 'production') throw new Error('DATABASE_URL (or DB_HOST, DB_USER and DB_PASSWORD) is required in production.');
  const poolMax = Number(raw.DATABASE_POOL_MAX || 10);
  if (!Number.isInteger(poolMax) || poolMax < 1 || poolMax > 100) throw new Error('DATABASE_POOL_MAX must be a number from 1 to 100.');

  const supabaseUrl = String(raw.SUPABASE_URL ?? '').trim().replace(/\/+$/, '') || undefined;
  if (supabaseUrl && !/^https?:\/\//.test(supabaseUrl)) throw new Error('SUPABASE_URL must be a web address, e.g. https://abc.supabase.co');
  if (!supabaseUrl && raw.NODE_ENV === 'production') throw new Error('SUPABASE_URL is required in production.');
  const jwtSecret = String(raw.SUPABASE_JWT_SECRET ?? '').trim() || undefined;
  if (jwtSecret && jwtSecret.length < 32) throw new Error('SUPABASE_JWT_SECRET is too short.');

  const anonKey = String(raw.SUPABASE_ANON_KEY ?? '').trim() || undefined;
  const serviceKey = secret(raw.SUPABASE_SERVICE_ROLE_KEY);
  const portalUrl = String(raw.PORTAL_URL || 'http://localhost:3001').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//.test(portalUrl)) throw new Error('PORTAL_URL must be a web address, e.g. https://portal.greenaward.org');

  const consoleUrl = String(raw.CONSOLE_URL || 'http://localhost:3000').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//.test(consoleUrl)) throw new Error('CONSOLE_URL must be a web address, e.g. https://console.greenaward.org');
  const transport = String(raw.MAIL_TRANSPORT || 'log').trim();
  if (transport !== 'log' && transport !== 'inbox' && transport !== 'smtp') throw new Error('MAIL_TRANSPORT must be log, inbox or smtp.');
  if (transport === 'inbox' && raw.NODE_ENV === 'production') throw new Error('MAIL_TRANSPORT=inbox is for local testing only.');
  const inboxDir = String(raw.MAIL_INBOX_DIR || '.data/mail').trim();
  let smtp: Env['SMTP'];
  if (transport === 'smtp') {
    const host = String(raw.SMTP_HOST ?? '').trim();
    if (!host) throw new Error('SMTP_HOST is required when MAIL_TRANSPORT=smtp.');
    const smtpPort = Number(raw.SMTP_PORT || 587);
    if (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65535) throw new Error('SMTP_PORT must be a port number, usually 587.');
    const user = secret(raw.SMTP_USER);
    smtp = { host, port: smtpPort, secure: String(raw.SMTP_SECURE ?? (smtpPort === 465)) === 'true', ...(user ? { user, pass: secret(raw.SMTP_PASS) ?? '' } : {}) };
  }
  const from = String(raw.MAIL_FROM || 'Green Award <no-reply@greenaward.org>').trim();
  if (!from.includes('@')) throw new Error('MAIL_FROM must contain an email address.');
  const replySea = String(raw.MAIL_REPLY_TO_SEA || 'info@greenaward.org').trim();
  const replyInland = String(raw.MAIL_REPLY_TO_INLAND || 'inlandshipping@greenaward.org').trim();
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(replySea) || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(replyInland)) throw new Error('MAIL_REPLY_TO_SEA and MAIL_REPLY_TO_INLAND must be plain email addresses.');

  const fileStore = String(raw.FILE_STORE || 'local').trim();
  if (fileStore !== 'local' && fileStore !== 's3' && fileStore !== 'memory') throw new Error('FILE_STORE must be local, s3 or memory.');
  const filesBucket = String(raw.FILES_BUCKET ?? '').trim() || undefined;
  if (fileStore === 's3' && !filesBucket) throw new Error('FILES_BUCKET is required when FILE_STORE=s3.');
  const filesDir = String(raw.FILES_DIR || '.data/files').trim();

  return {
    PORT: port, CORS_ORIGINS: origins, ...(url ? { DATABASE_URL: url } : {}), DATABASE_POOL_MAX: poolMax,
    ...(supabaseUrl ? { SUPABASE_URL: supabaseUrl } : {}), ...(jwtSecret ? { SUPABASE_JWT_SECRET: jwtSecret } : {}),
    ...(anonKey ? { SUPABASE_ANON_KEY: anonKey } : {}), ...(serviceKey ? { SUPABASE_SERVICE_ROLE_KEY: serviceKey } : {}), PORTAL_URL: portalUrl,
    CONSOLE_URL: consoleUrl, MAIL_TRANSPORT: transport, ...(smtp ? { SMTP: smtp } : {}), MAIL_INBOX_DIR: inboxDir, MAIL_FROM: from, MAIL_REPLY_TO_SEA: replySea, MAIL_REPLY_TO_INLAND: replyInland, FILE_STORE: fileStore, FILES_DIR: filesDir, ...(filesBucket ? { FILES_BUCKET: filesBucket } : {}),
  };
}
