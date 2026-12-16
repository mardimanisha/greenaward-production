import { Controller, Get } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditLogService } from '../src/audit-log/audit-log.service';
import { createTestApp, newUserId, type TestApp } from './support/app';

/** A route someone forgot to protect: the guard must refuse it. */
@Controller('forgotten')
class ForgottenController {
  @Get() open() { return { leaked: true }; }
}

const SEA_SURVEYOR = newUserId();
const INLAND_SURVEYOR = newUserId();
const RESEARCH_BOTH = newUserId();
const VIEWER = newUserId();
const REQUESTED = newUserId();
const DEACTIVATED = newUserId();
const NOT_STAFF = newUserId();

describe('access rules', () => {
  let a: TestApp;
  const get = (path: string, token?: string) => {
    const r = request(a.app.getHttpServer()).get(path);
    return token ? r.set('Authorization', `Bearer ${token}`) : r;
  };

  beforeAll(async () => {
    a = await createTestApp({ controllers: [ForgottenController] });
    await a.addStaff({ userId: SEA_SURVEYOR, name: 'Rahul Menon', roles: ['surveyor'], schemes: ['sea'] });
    await a.addStaff({ userId: INLAND_SURVEYOR, name: 'Lukas Becker', roles: ['surveyor'], schemes: ['inland'] });
    await a.addStaff({ userId: RESEARCH_BOTH, name: 'Pieter Jansen', roles: ['research'], schemes: ['sea', 'inland'] });
    await a.addStaff({ userId: VIEWER, name: 'Noor Hassan', roles: ['viewer'], schemes: ['sea', 'inland'] });
    await a.addStaff({ userId: REQUESTED, name: 'Jan de Vries', roles: ['surveyor'], schemes: ['inland'], status: 'Requested' });
    await a.addStaff({ userId: DEACTIVATED, name: 'Old Account', roles: ['surveyor'], schemes: ['sea'], status: 'Deactivated' });
  }, 90_000);
  afterAll(() => a?.close());

  describe('sign-in token', () => {
    it('keeps the health check open', () => get('/v1/health').expect(200));
    it('refuses a request without a token', () => get('/v1/me').expect(401));
    it('refuses a token that is not a token', () => get('/v1/me', 'not-a-token').expect(401));
    it('refuses an expired token', async () => get('/v1/me', await a.token(SEA_SURVEYOR, {}, { expiresIn: Math.floor(Date.now() / 1000) - 60 })).expect(401));
    it('refuses a token from another Supabase project', async () => get('/v1/me', await a.token(SEA_SURVEYOR, {}, { issuer: 'https://other.supabase.co/auth/v1' })).expect(401));
    it('refuses a session without the authenticator code', async () => {
      process.env.STAFF_TWO_FACTOR = 'on'; // two-factor sign-in is off by default for now
      try {
        const res = await get('/v1/me', await a.token(SEA_SURVEYOR, { aal: 'aal1' })).expect(401);
        expect(res.body.message).toMatch(/authenticator/);
      } finally { delete process.env.STAFF_TWO_FACTOR; }
    });
    it('refuses a token signed with another key', async () => {
      const other = await createTestApp();
      try { await get('/v1/me', await other.token(SEA_SURVEYOR)).expect(401); } finally { await other.close(); }
    }, 90_000);
  });

  describe('staff account', () => {
    it('refuses a signed-in person with no staff account (e.g. a portal client)', async () => get('/v1/me', await a.token(NOT_STAFF)).expect(403));
    it('refuses an account still waiting for approval', async () => get('/v1/me', await a.token(REQUESTED)).expect(403));
    it('refuses a deactivated account', async () => get('/v1/me', await a.token(DEACTIVATED)).expect(403));
    it('answers /v1/me for an active account', async () => {
      const res = await get('/v1/me', await a.token(SEA_SURVEYOR)).expect(200);
      expect(res.body).toMatchObject({ name: 'Rahul Menon', roles: ['surveyor'], schemes: ['sea'] });
      expect(res.body.permissions).toContain('audits.fillOwn');
      expect(res.body.permissions).not.toContain('audits.viewAll');
    });
  });

  describe('permissions', () => {
    it('refuses a route that declares no access rule, even for a signed-in person', async () => {
      await get('/v1/forgotten').expect(403);
      await get('/v1/forgotten', await a.token(RESEARCH_BOTH)).expect(403);
    });
    it('refuses a role without the permission', async () => get('/v1/sea/vessels', await a.token(VIEWER)).expect(403));
  });

  describe('Seagoing and Inland are kept apart', () => {
    it('shows a Seagoing surveyor the Seagoing register only', async () => {
      const res = await get('/v1/sea/vessels', await a.token(SEA_SURVEYOR)).expect(200);
      expect(res.body.length).toBe(11);
      expect(res.body.every((v: { scheme: string }) => v.scheme === 'sea')).toBe(true);
    });
    it('refuses the Inland list to a Seagoing surveyor', async () => {
      const res = await get('/v1/inland/vessels', await a.token(SEA_SURVEYOR)).expect(403);
      expect(res.body.message).toMatch(/Inland/);
    });
    it('refuses the Seagoing list to an Inland surveyor', async () => get('/v1/sea/vessels', await a.token(INLAND_SURVEYOR)).expect(403));
    it('hides an Inland vessel from a Seagoing surveyor who knows its id', async () => {
      const inland = await a.t.prisma.vessel.findFirstOrThrow({ where: { scheme: 'inland' } });
      await get(`/v1/vessels/${inland.id}`, await a.token(SEA_SURVEYOR)).expect(404);
      const res = await get(`/v1/vessels/${inland.id}`, await a.token(INLAND_SURVEYOR)).expect(200);
      expect(res.body.name).toBe(inland.name);
    });
    it('lets someone with both workspaces read both', async () => {
      const token = await a.token(RESEARCH_BOTH);
      expect((await get('/v1/sea/vessels', token).expect(200)).body.length).toBe(11);
      expect((await get('/v1/inland/vessels', token).expect(200)).body.length).toBe(7);
    });
    it('answers 404 for a workspace that does not exist', async () => get('/v1/river/vessels', await a.token(RESEARCH_BOTH)).expect(404));
  });

  describe('audit log', () => {
    it('records who made a change', async () => {
      const log = a.app.get(AuditLogService);
      const actor = { userId: SEA_SURVEYOR, staffId: 'x', name: 'Rahul Menon', email: 'r@example.org', roles: ['surveyor' as const], schemes: ['sea' as const], perms: [] };
      await log.record(actor, { action: 'update', entity: 'vessel', entityId: 'v1', scheme: 'sea', before: { flag: 'NO' }, after: { flag: 'DK' } });
      const row = await a.t.prisma.auditLog.findFirstOrThrow({ where: { entity: 'vessel', entityId: 'v1' } });
      expect(row).toMatchObject({ actorUserId: SEA_SURVEYOR, action: 'update', scheme: 'sea', before: { flag: 'NO' }, after: { flag: 'DK' } });
    });
  });
});
