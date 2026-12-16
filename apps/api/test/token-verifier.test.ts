import { ConfigService } from '@nestjs/config';
import { SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { TokenVerifier } from '../src/auth/token-verifier';
import { validateEnv } from '../src/config/env';

const SECRET = 'a-legacy-supabase-jwt-secret-of-at-least-32-chars';
const verifierFor = (raw: Record<string, string>) => new TokenVerifier(new ConfigService(validateEnv(raw)) as never);

describe('token verifier settings', () => {
  it('accepts the legacy shared secret (HS256)', async () => {
    const v = verifierFor({ SUPABASE_URL: 'https://abc.supabase.co/', SUPABASE_JWT_SECRET: SECRET });
    const token = await new SignJWT({ aal: 'aal2' }).setProtectedHeader({ alg: 'HS256' }).setSubject('u1')
      .setIssuer('https://abc.supabase.co/auth/v1').setAudience('authenticated').setExpirationTime('5m').sign(new TextEncoder().encode(SECRET));
    await expect(v.verify(token)).resolves.toMatchObject({ sub: 'u1', aal: 'aal2' });
  });
  it('answers 503 when sign-in is not configured', async () => {
    await expect(verifierFor({}).verify('x')).rejects.toMatchObject({ status: 503 });
  });
  it('needs SUPABASE_URL in production', () => {
    expect(() => validateEnv({ NODE_ENV: 'production', DATABASE_URL: 'postgresql://h/db' })).toThrow(/SUPABASE_URL/);
  });
});
