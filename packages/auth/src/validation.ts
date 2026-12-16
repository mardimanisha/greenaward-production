/** Form validation shared by the account pages. Messages say what to fix, in plain words. */

export const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());

export const isPhone = (v: string) => !v.trim() || /^\+?[0-9][0-9 ()-]{6,19}$/.test(v.trim());

export const isUrl = (v: string) => !v.trim() || /^(https?:\/\/)?[\w-]+(\.[\w-]+)+([/?#].*)?$/i.test(v.trim());

export interface PasswordRule { id: string; label: string; test: (v: string) => boolean }

/** Password policy, matching what AWS Cognito / Entra ID will enforce. */
export const PASSWORD_RULES: PasswordRule[] = [
  { id: 'length', label: 'At least 12 characters', test: (v) => v.length >= 12 },
  { id: 'upper', label: 'An uppercase letter', test: (v) => /[A-Z]/.test(v) },
  { id: 'lower', label: 'A lowercase letter', test: (v) => /[a-z]/.test(v) },
  { id: 'number', label: 'A number', test: (v) => /\d/.test(v) },
  { id: 'symbol', label: 'A symbol, like ! or #', test: (v) => /[^A-Za-z0-9]/.test(v) },
];

export const passwordOk = (v: string) => PASSWORD_RULES.every((r) => r.test(v));

export const isCode = (v: string) => /^\d{6}$/.test(v);

export type Errors<K extends string> = Partial<Record<K, string>>;

export const required = (v: string, label: string) => (v.trim() ? undefined : `Enter ${label}.`);

export function emailError(v: string): string | undefined {
  if (!v.trim()) return 'Enter your email address.';
  if (!isEmail(v)) return 'Enter an email address like name@company.com.';
  return undefined;
}

export function newPasswordError(v: string): string | undefined {
  if (!v) return 'Create a password.';
  const missing = PASSWORD_RULES.filter((r) => !r.test(v)).map((r) => r.label.toLowerCase());
  return missing.length ? `Your password needs ${missing.join(', ')}.` : undefined;
}

export const confirmError = (password: string, confirm: string) =>
  !confirm ? 'Enter your password again.' : confirm !== password ? 'The two passwords do not match.' : undefined;

/** Drop keys whose value is undefined, so an empty object means "no errors". */
export function compact<K extends string>(e: Errors<K>): Errors<K> {
  return Object.fromEntries(Object.entries(e).filter(([, v]) => v)) as Errors<K>;
}
