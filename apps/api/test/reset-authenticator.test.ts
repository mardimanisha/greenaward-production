import { ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Authenticators, removeAuthenticators } from '../src/auth/authenticators';
import type { Env } from '../src/config/env';
import { createTestApp, newUserId, type TestApp } from './support/app';

const ADMIN = newUserId();
const MANAGER = newUserId();
const SURVEYOR = newUserId();
const REQUESTER = newUserId();

describe('resetting two-factor sign-in on Users and roles', () => {
  let a: TestApp;
  const resets: string[] = [];
  const fake = { reset: async (userId: string) => { resets.push(userId); return 1; } };
  const http = () => request(a.app.getHttpServer());
  const as = async (userId: string) => `Bearer ${await a.token(userId)}`;
  const idOf = async (userId: string) => (await a.t.prisma.staff.findFirstOrThrow({ where: { userId } })).id;

  beforeAll(async () => {
    a = await createTestApp({ overrides: [{ provide: Authenticators, useValue: fake }] });
    await a.addStaff({ userId: ADMIN, name: 'Manisha Admin', roles: ['admin'], schemes: ['sea', 'inland'] });
    await a.addStaff({ userId: MANAGER, name: 'Sofia Marino', roles: ['cert-manager'], schemes: ['sea'] });
    await a.addStaff({ userId: SURVEYOR, name: 'Rahul Menon', roles: ['surveyor'], schemes: ['sea'] });
    await a.addStaff({ userId: REQUESTER, name: 'Jan de Vries', roles: ['surveyor'], schemes: ['inland'], status: 'Requested' });
  }, 90_000);
  afterAll(() => a?.close());

  it('removes the authenticator app of an active staff member and logs it', async () => {
    const id = await idOf(SURVEYOR);
    const res = await http().post(`/v1/users/${id}/reset-2fa`).set('Authorization', await as(ADMIN)).expect(200);
    expect(res.body).toEqual({ removed: 1 });
    expect(resets).toEqual([SURVEYOR]);
    const log = await a.t.prisma.auditLog.findFirstOrThrow({ where: { action: 'reset-2fa', entityId: id } });
    expect(log.after).toMatchObject({ authenticatorsRemoved: 1 });
  });
  it('is only for those who manage users', async () => {
    await http().post(`/v1/users/${await idOf(SURVEYOR)}/reset-2fa`).set('Authorization', await as(MANAGER)).expect(403);
  });
  it('leaves the administrator account to the server script', async () => {
    await http().post(`/v1/users/${await idOf(ADMIN)}/reset-2fa`).set('Authorization', await as(ADMIN)).expect(403);
  });
  it('refuses requests that were never approved', async () => {
    await http().post(`/v1/users/${await idOf(REQUESTER)}/reset-2fa`).set('Authorization', await as(ADMIN)).expect(409);
  });
  it('answers 404 for an unknown person', async () => {
    await http().post('/v1/users/00000000-0000-4000-8000-000000000000/reset-2fa').set('Authorization', await as(ADMIN)).expect(404);
    expect(resets).toHaveLength(1);
  });
});

describe('removing authenticators through Supabase', () => {
  const URL = 'https://test-project.supabase.co';
  const USER = '11111111-1111-4111-8111-111111111111';
  afterEach(() => vi.unstubAllGlobals());

  it('lists the factors and deletes each one with the service key', async () => {
    const calls: [string, string, string | undefined][] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      calls.push([init.method ?? 'GET', url, (init.headers as Record<string, string>).apikey]);
      return init.method === 'GET' ? Response.json([{ id: 'f1' }, { id: 'f2' }]) : new Response(null, { status: 200 });
    }));
    expect(await removeAuthenticators(`${URL}/`, 'service-key', USER)).toBe(2);
    expect(calls).toEqual([
      ['GET', `${URL}/auth/v1/admin/users/${USER}/factors`, 'service-key'],
      ['DELETE', `${URL}/auth/v1/admin/users/${USER}/factors/f1`, 'service-key'],
      ['DELETE', `${URL}/auth/v1/admin/users/${USER}/factors/f2`, 'service-key'],
    ]);
  });
  it('removes nothing from a sign-in without factors, or one that is gone', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json([])));
    expect(await removeAuthenticators(URL, 'k', USER)).toBe(0);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })));
    expect(await removeAuthenticators(URL, 'k', USER)).toBe(0);
  });
  it('says when the service key is wrong', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 401 })));
    await expect(removeAuthenticators(URL, 'wrong', USER)).rejects.toThrow(/SUPABASE_SERVICE_ROLE_KEY/);
  });
  it('is refused until the service key is set', async () => {
    const config = { get: (k: keyof Env) => (k === 'SUPABASE_URL' ? URL : undefined) } as unknown as ConfigService<Env, true>;
    await expect(new Authenticators(config).reset(USER)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
