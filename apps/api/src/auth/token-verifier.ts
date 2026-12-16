import { Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from 'jose';
import type { Env } from '../config/env';

/** The parts of a Supabase access token the API uses. */
export interface TokenClaims {
  /** Supabase user id. */
  sub: string;
  email?: string;
  /** aal2 = the authenticator code was entered in this session. */
  aal?: string;
  /** What the person entered at sign-up (name, requested role, workspaces, audience). Not trusted for access. */
  meta: Record<string, unknown>;
}

type Key = JWTVerifyGetKey | Uint8Array;

/**
 * Checks Supabase access tokens: signature, expiry, issuer and audience.
 * Uses the project's public signing keys, or the legacy shared secret when SUPABASE_JWT_SECRET is set.
 */
@Injectable()
export class TokenVerifier {
  private readonly key: Key | null;
  private readonly issuer?: string;

  constructor(config: ConfigService<Env, true>) {
    const url = config.get('SUPABASE_URL', { infer: true });
    const secret = config.get('SUPABASE_JWT_SECRET', { infer: true });
    this.issuer = url ? `${url}/auth/v1` : undefined;
    this.key = secret ? new TextEncoder().encode(secret) : url ? createRemoteJWKSet(new URL(`${url}/auth/v1/.well-known/jwks.json`)) : null;
  }

  /** For tests: a verifier with a fixed key and issuer. */
  static withKey(key: Key, issuer: string): TokenVerifier {
    const v = Object.create(TokenVerifier.prototype) as TokenVerifier;
    Object.assign(v, { key, issuer });
    return v;
  }

  async verify(token: string): Promise<TokenClaims> {
    if (!this.key) throw new ServiceUnavailableException('The sign-in check is not configured (SUPABASE_URL).');
    try {
      const { payload } = await jwtVerify(token, this.key as JWTVerifyGetKey, {
        issuer: this.issuer,
        audience: 'authenticated',
        algorithms: this.key instanceof Uint8Array ? ['HS256'] : ['ES256', 'RS256'],
      });
      if (typeof payload.sub !== 'string' || !payload.sub) throw new UnauthorizedException('The sign-in token has no user.');
      const meta = payload.user_metadata && typeof payload.user_metadata === 'object' ? (payload.user_metadata as Record<string, unknown>) : {};
      return {
        sub: payload.sub,
        email: typeof payload.email === 'string' ? payload.email.toLowerCase() : undefined,
        aal: typeof payload.aal === 'string' ? payload.aal : undefined,
        meta,
      };
    } catch (e) {
      if (e instanceof UnauthorizedException) throw e;
      if (e instanceof errors.JWTExpired) throw new UnauthorizedException('Your session has expired. Sign in again.');
      if (e instanceof errors.JOSEError) throw new UnauthorizedException('The sign-in token is not valid.');
      throw new ServiceUnavailableException('The sign-in keys could not be loaded.');
    }
  }
}
