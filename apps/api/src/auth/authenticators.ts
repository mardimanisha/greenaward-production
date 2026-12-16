import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';

/**
 * Removes every authenticator app (Supabase MFA factor) from a sign-in, through Supabase's admin API. At the next
 * staff sign-in the console then shows a new QR code to connect one again: for a new phone, a lost phone, or a
 * switch of app (to another authenticator app). Needs the service role key, which only
 * the API holds. Returns how many were removed.
 */
export async function removeAuthenticators(supabaseUrl: string, serviceKey: string, userId: string): Promise<number> {
  const base = `${supabaseUrl.replace(/\/+$/, '')}/auth/v1/admin/users/${encodeURIComponent(userId)}/factors`;
  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` };
  const call = async (url: string, method: 'GET' | 'DELETE') => {
    let res: Response;
    try { res = await fetch(url, { method, headers }); }
    catch { throw new ServiceUnavailableException('The sign-in service could not be reached. Try again in a few minutes.'); }
    // A sign-in that no longer exists has nothing to remove.
    if (res.status === 404) return null;
    if (res.status === 401 || res.status === 403) throw new ServiceUnavailableException('The sign-in service refused the reset. Check SUPABASE_SERVICE_ROLE_KEY in the API settings.');
    if (!res.ok) throw new ServiceUnavailableException(`The sign-in service could not reset the authenticator (${res.status}). Try again in a few minutes.`);
    return res;
  };
  const list = await call(base, 'GET');
  const factors = list ? ((await list.json().catch(() => [])) as { id?: string }[]) : [];
  let removed = 0;
  for (const f of Array.isArray(factors) ? factors : []) {
    if (!f.id) continue;
    if (await call(`${base}/${encodeURIComponent(f.id)}`, 'DELETE')) removed++;
  }
  return removed;
}

/** The API's way to reset someone's authenticator app. Replaced in tests. */
@Injectable()
export class Authenticators {
  constructor(private readonly config: ConfigService<Env, true>) {}

  /**
   * Emails an invitation through Supabase (its invite template). The link signs the person in and opens the
   * console's invitation page. Answers false when it cannot (no service role key, or Supabase refused), so the
   * caller can send its own email instead.
   */
  async invite(email: string, name: string, token: string, consoleUrl: string): Promise<boolean> {
    const url = this.config.get('SUPABASE_URL', { infer: true });
    const key = this.config.get('SUPABASE_SERVICE_ROLE_KEY', { infer: true });
    if (!url || !key) return false;
    const base = url.replace(/\/+$/, '');
    const redirect = encodeURIComponent(`${consoleUrl.replace(/\/+$/, '')}/invite/?token=${token}`);
    const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
    try {
      let res = await fetch(`${base}/auth/v1/invite?redirect_to=${redirect}`, {
        method: 'POST', headers, body: JSON.stringify({ email, data: { audience: 'staff', name, invite_token: token } }),
      });
      // Already known to Supabase (a resent invitation): send a fresh sign-in link to the same address instead.
      if (res.status === 422 || res.status === 409) {
        res = await fetch(`${base}/auth/v1/magiclink?redirect_to=${redirect}`, { method: 'POST', headers, body: JSON.stringify({ email }) });
      }
      return res.ok;
    } catch { return false; }
  }

  async reset(userId: string): Promise<number> {
    const url = this.config.get('SUPABASE_URL', { infer: true });
    const key = this.config.get('SUPABASE_SERVICE_ROLE_KEY', { infer: true });
    if (!url || !key) throw new ServiceUnavailableException('Resetting two-factor sign-in is not set up yet (SUPABASE_SERVICE_ROLE_KEY in the API settings).');
    return removeAuthenticators(url, key, userId);
  }
}
