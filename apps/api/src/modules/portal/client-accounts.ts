import { BadRequestException, ConflictException, HttpException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env';

/** What Supabase keeps with the account: the same shape as the portal's old sign-up form saved. */
export interface ClientSignUpData {
  audience: 'client';
  name: string;
  firstName: string;
  lastName: string;
  jobTitle?: string;
  phone?: string;
  organisation: { name: string; country?: string; website?: string; schemes: ('sea' | 'inland')[] };
}

/**
 * Creates a client's sign-in (email and password) in Supabase, through Supabase's own sign-up. Supabase sends the
 * email with the confirmation link, which leads to the portal's sign-in page. Replaced in tests.
 */
@Injectable()
export class ClientAccounts {
  constructor(private readonly config: ConfigService<Env, true>) {}

  async create(email: string, password: string, data: ClientSignUpData): Promise<{ userId: string }> {
    const url = this.config.get('SUPABASE_URL', { infer: true });
    const key = this.config.get('SUPABASE_ANON_KEY', { infer: true });
    if (!url || !key) throw new ServiceUnavailableException('Registration is not set up yet (SUPABASE_URL and SUPABASE_ANON_KEY). Contact Green Award.');
    const redirect = `${this.config.get('PORTAL_URL', { infer: true })}/sign-in/`;

    let res: Response;
    try {
      res = await fetch(`${url}/auth/v1/signup?redirect_to=${encodeURIComponent(redirect)}`, {
        method: 'POST',
        headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, data }),
      });
    } catch {
      throw new ServiceUnavailableException('The sign-in service could not be reached. Try again in a few minutes.');
    }
    const body = (await res.json().catch(() => ({}))) as { id?: string; identities?: unknown[]; user?: { id?: string; identities?: unknown[] }; code?: string | number; error_code?: string; msg?: string; message?: string };
    if (!res.ok) {
      const code = String(body.error_code ?? body.code ?? '');
      const msg = body.msg ?? body.message;
      if (code === 'user_already_exists' || code === 'email_exists') throw this.taken();
      if (code === 'weak_password') throw new BadRequestException(msg || 'Choose a stronger password.');
      if (code === 'email_address_invalid' || code === 'validation_failed') throw new BadRequestException('Enter a valid email address.');
      if (res.status === 429 || code === 'over_email_send_rate_limit') throw new HttpException('Too many registrations just now. Try again in a few minutes.', 429);
      throw new ServiceUnavailableException('The account could not be created. Try again in a few minutes.');
    }
    const user = body.user ?? body;
    // With "Confirm email" on, an email that already has an account gets a look-alike answer with no identities.
    if (Array.isArray(user.identities) && user.identities.length === 0) throw this.taken();
    if (!user.id) throw new ServiceUnavailableException('The account could not be created. Try again in a few minutes.');
    return { userId: user.id };
  }

  private taken() {
    return new ConflictException('An account with this email already exists. Log in to apply for another ship, or reset your password.');
  }
}
