import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { validateEnv } from '../src/config/env';
import { connectionString } from '../src/database/client';
import { setupApp } from '../src/setup';
import { createTestDatabase, type TestDatabase } from './support/database';

async function startApp(env: Record<string, string | undefined>): Promise<INestApplication> {
  const saved = { ...process.env };
  Object.assign(process.env, env);
  for (const [k, v] of Object.entries(env)) if (v === undefined) delete process.env[k];
  try {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app = module.createNestApplication();
    setupApp(app);
    await app.init();
    return app;
  } finally {
    process.env = saved;
  }
}

describe('health check', () => {
  let t: TestDatabase;
  let withDb: INestApplication;
  let withoutDb: INestApplication;
  beforeAll(async () => {
    t = await createTestDatabase();
    withDb = await startApp({ DATABASE_URL: t.url, DATABASE_POOL_MAX: '1' });
    withoutDb = await startApp({ DATABASE_URL: undefined });
  }, 60_000);
  afterAll(async () => { await withDb?.close(); await withoutDb?.close(); await t?.close(); });

  it('reports the database as reachable', async () => {
    const res = await request(withDb.getHttpServer()).get('/v1/health').expect(200);
    expect(res.body).toEqual({ status: 'ok', database: 'ok', scoring: { engineMax: 600 } });
  });

  it('starts without a database and says so', async () => {
    const res = await request(withoutDb.getHttpServer()).get('/v1/health').expect(200);
    expect(res.body.database).toBe('not configured');
  });
});

describe('settings', () => {
  it('has local defaults', () => {
    expect(validateEnv({})).toEqual({ PORT: 4000, CORS_ORIGINS: ['http://localhost:3000', 'http://localhost:3001'], DATABASE_POOL_MAX: 10, PORTAL_URL: 'http://localhost:3001',
      CONSOLE_URL: 'http://localhost:3000', MAIL_TRANSPORT: 'log', MAIL_INBOX_DIR: '.data/mail', MAIL_FROM: 'Green Award <no-reply@greenaward.org>', MAIL_REPLY_TO_SEA: 'info@greenaward.org', MAIL_REPLY_TO_INLAND: 'inlandshipping@greenaward.org',
      FILE_STORE: 'local', FILES_DIR: '.data/files',
    });
    expect(() => validateEnv({ MAIL_REPLY_TO_SEA: 'Team <team@example.org>' })).toThrow(/MAIL_REPLY_TO/);
  });
  it('rejects a bad port and an open CORS rule', () => {
    expect(() => validateEnv({ PORT: 'abc' })).toThrow();
    expect(() => validateEnv({ CORS_ORIGINS: '*' })).toThrow();
  });
  it('needs a PostgreSQL address in production', () => {
    expect(() => validateEnv({ NODE_ENV: 'production' })).toThrow(/DATABASE_URL/);
    expect(() => validateEnv({ DATABASE_URL: 'mysql://x' })).toThrow();
    expect(validateEnv({ DATABASE_URL: 'postgresql://u:p@h:5432/db' }).DATABASE_URL).toBe('postgresql://u:p@h:5432/db');
  });
});

describe('database address', () => {
  it('reads sslmode=require as "encrypted", like PostgreSQL tools (Supabase)', () => {
    const url = new URL(connectionString('postgresql://u:p@aws-0-eu-central-1.pooler.supabase.com:5432/postgres?sslmode=require'));
    expect(url.searchParams.get('uselibpqcompat')).toBe('true');
  });
  it('leaves other addresses alone, apart from the migration-only schema setting', () => {
    expect(connectionString('postgresql://u:p@127.0.0.1:5433/postgres?sslmode=disable&schema=gaf')).toBe('postgresql://u:p@127.0.0.1:5433/postgres?sslmode=disable');
  });
});
