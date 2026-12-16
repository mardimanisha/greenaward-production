import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { AppModule } from '../../src/app.module';
import { TokenVerifier } from '../../src/auth/token-verifier';
import { DatabaseService } from '../../src/database/database.service';
import { seedDatabase } from '../../src/database/seed';
import { setupApp } from '../../src/setup';
import type { RoleId } from '@gaf/access';
import type { SchemeKey } from '@gaf/checklist-schema';
import { createTestDatabase, loadChecklistData, type TestDatabase } from './database';

export const ISSUER = 'https://test-project.supabase.co/auth/v1';

export interface TestStaff { userId: string; name: string; roles: RoleId[]; schemes: SchemeKey[]; status?: 'Active' | 'Requested' | 'Deactivated' }

export interface TestApp {
  app: INestApplication;
  t: TestDatabase;
  /** Signs a token like Supabase does. Override any claim to test bad tokens. */
  token(userId: string, claims?: Record<string, unknown>, opts?: { expiresIn?: string | number; issuer?: string }): Promise<string>;
  addStaff(s: TestStaff): Promise<void>;
  close(): Promise<void>;
}

/** The API over a fresh seeded database, with a test signing key in place of Supabase's. */
export async function createTestApp(extra: { controllers?: Type[]; overrides?: { provide: Type | symbol; useValue: unknown }[] } = {}): Promise<TestApp> {
  const t = await createTestDatabase();
  await seedDatabase(t.prisma, await loadChecklistData());

  const { publicKey, privateKey } = await generateKeyPair('ES256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'test', alg: 'ES256' };
  const verifier = TokenVerifier.withKey(createLocalJWKSet({ keys: [jwk] }), ISSUER);

  const saved = { ...process.env };
  process.env.DATABASE_URL = t.url;
  process.env.DATABASE_POOL_MAX = '1';
  process.env.FILE_STORE = 'memory';
  let app: INestApplication;
  try {
    let builder = Test.createTestingModule({ imports: [AppModule], controllers: extra.controllers ?? [] })
      .overrideProvider(TokenVerifier).useValue(verifier);
    for (const o of extra.overrides ?? []) builder = builder.overrideProvider(o.provide).useValue(o.useValue);
    const module = await builder.compile();
    app = module.createNestApplication({ logger: process.env.GAF_TEST_LOG ? ['error'] : false });
    setupApp(app);
    await app.init();
  } finally {
    process.env = saved;
  }

  return {
    app, t,
    async token(userId, claims = {}, opts = {}) {
      return new SignJWT({ aal: 'aal2', role: 'authenticated', email: `${userId}@example.org`, ...claims })
        .setProtectedHeader({ alg: 'ES256', kid: 'test' })
        .setSubject(userId).setIssuer(opts.issuer ?? ISSUER).setAudience('authenticated')
        .setIssuedAt().setExpirationTime(opts.expiresIn ?? '5m')
        .sign(privateKey);
    },
    async addStaff(s) {
      await t.prisma.staff.create({ data: { userId: s.userId, name: s.name, email: `${s.name.toLowerCase().replace(/\W+/g, '.')}@example.org`, roles: s.roles, schemes: s.schemes, status: s.status ?? 'Active' } });
    },
    async close() { await app.get(DatabaseService).onModuleDestroy(); await app.close(); await t.close(); },
  };
}

export const newUserId = () => randomUUID();
