import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyMigrations, startLocalDatabase } from '../scripts/local-db';
import { importStaff, SUPABASE_STAFF_QUERY, type SupabaseStaffRow } from '../src/database/import-staff';
import { createTestApp, newUserId, type TestApp } from './support/app';

const ADMIN = newUserId();
const MANAGER = newUserId();

describe('staff management in the API', () => {
  let a: TestApp;
  const http = () => request(a.app.getHttpServer());
  const as = async (userId: string, claims: Record<string, unknown> = {}) => `Bearer ${await a.token(userId, claims)}`;

  beforeAll(async () => {
    a = await createTestApp();
    await a.addStaff({ userId: ADMIN, name: 'Manisha Admin', roles: ['admin'], schemes: ['sea', 'inland'] });
    await a.addStaff({ userId: MANAGER, name: 'Sofia Marino', roles: ['cert-manager'], schemes: ['sea'] });
  }, 90_000);
  afterAll(() => a?.close());

  const adminId = async () => (await a.t.prisma.staff.findFirstOrThrow({ where: { userId: ADMIN } })).id;

  describe('who may manage users', () => {
    it('refuses staff without users.manage', async () => http().get('/v1/users').set('Authorization', await as(MANAGER)).expect(403));
    it('refuses the administrator without the authenticator step when two-factor is on', async () => {
      process.env.STAFF_TWO_FACTOR = 'on';
      try { await http().get('/v1/users').set('Authorization', await as(ADMIN, { aal: 'aal1' })).expect(401); } finally { delete process.env.STAFF_TWO_FACTOR; }
    });
    it('lets the administrator in with email and password only while two-factor is off', async () => http().get('/v1/users').set('Authorization', await as(ADMIN, { aal: 'aal1' })).expect(200));
    it('lists staff for the administrator', async () => {
      const res = await http().get('/v1/users').set('Authorization', await as(ADMIN)).expect(200);
      expect(res.body.map((u: { name: string }) => u.name)).toEqual(['Manisha Admin', 'Sofia Marino']);
    });
  });

  describe('invitations', () => {
    let token: string;
    let staffId: string;
    const newcomer = newUserId();

    it('invites a person', async () => {
      const res = await http().post('/v1/users').set('Authorization', await as(ADMIN))
        .send({ name: 'Grace Okafor', email: 'Grace.Okafor@Example.org', roles: ['surveyor'], schemes: ['sea'] }).expect(201);
      expect(res.body).toMatchObject({ email: 'grace.okafor@example.org', status: 'Invited', linked: false });
      token = res.body.inviteToken;
      staffId = res.body.id;
      expect(token).toMatch(/^[0-9a-f-]{36}$/);
    });
    it('refuses the same email twice', async () => {
      await http().post('/v1/users').set('Authorization', await as(ADMIN)).send({ name: 'Grace', email: 'grace.okafor@example.org', roles: ['surveyor'], schemes: ['sea'] }).expect(409);
    });
    it('checks what is sent', async () => {
      const auth = await as(ADMIN);
      const base = { name: 'X Person', email: 'x@example.org', roles: ['surveyor'], schemes: ['sea'] };
      await http().post('/v1/users').set('Authorization', auth).send({ ...base, roles: ['admin'] }).expect(400);
      await http().post('/v1/users').set('Authorization', auth).send({ ...base, roles: [] }).expect(400);
      await http().post('/v1/users').set('Authorization', auth).send({ ...base, schemes: ['river'] }).expect(400);
      await http().post('/v1/users').set('Authorization', auth).send({ ...base, email: 'not-an-email' }).expect(400);
      await http().post('/v1/users').set('Authorization', auth).send({ ...base, status: 'Active' }).expect(400);
    });
    it('shows the invitation page without sign-in', async () => {
      const res = await http().get(`/v1/invites/${token}`).expect(200);
      expect(res.body).toEqual({ name: 'Grace Okafor', email: 'grace.okafor@example.org' });
      await http().get('/v1/invites/00000000-0000-4000-8000-000000000000').expect(404);
    });
    it('refuses to accept with a different email', async () => {
      await http().post(`/v1/invites/${token}/accept`).set('Authorization', await as(newcomer, { aal: 'aal1', email: 'someone.else@example.org' })).expect(403);
    });
    it('activates the account on acceptance, before the authenticator step', async () => {
      const res = await http().post(`/v1/invites/${token}/accept`).set('Authorization', await as(newcomer, { aal: 'aal1', email: 'grace.okafor@example.org' })).expect(200);
      expect(res.body).toMatchObject({ status: 'Active', linked: true, inviteToken: null });
      await http().get(`/v1/invites/${token}`).expect(404);
      const me = await http().get('/v1/me').set('Authorization', await as(newcomer)).expect(200);
      expect(me.body.name).toBe('Grace Okafor');
    });
    it('records the sign-in date', async () => {
      await http().post('/v1/me/sign-in').set('Authorization', await as(newcomer)).expect(204);
      expect((await a.t.prisma.staff.findUniqueOrThrow({ where: { id: staffId } })).lastSignIn).not.toBeNull();
    });
    it('accepts an invitation at first sign-in when email confirmation came in between', async () => {
      const inv = await http().post('/v1/users').set('Authorization', await as(ADMIN)).send({ name: 'Erik Lindqvist', email: 'erik@example.org', roles: ['office-auditor'], schemes: ['sea'] }).expect(201);
      const erik = newUserId();
      const wrong = await http().post('/v1/staff-access/request').set('Authorization', await as(erik, { aal: 'aal1', email: 'erik@example.org', user_metadata: { audience: 'staff', invite_token: '00000000-0000-4000-8000-000000000000' } })).expect(200);
      expect(wrong.body).toEqual({ result: 'invited' });
      const res = await http().post('/v1/staff-access/request').set('Authorization', await as(erik, { aal: 'aal1', email: 'erik@example.org', user_metadata: { audience: 'staff', invite_token: inv.body.inviteToken } })).expect(200);
      expect(res.body).toEqual({ result: 'accepted' });
      expect((await http().get('/v1/staff-access').set('Authorization', await as(erik, { aal: 'aal1' }))).body).toEqual({ access: 'active', name: 'Erik Lindqvist' });
    });
    it('lets an invitation expire after 7 days', async () => {
      const res = await http().post('/v1/users').set('Authorization', await as(ADMIN)).send({ name: 'Late Person', email: 'late@example.org', roles: ['viewer'], schemes: ['sea'] }).expect(201);
      await a.t.prisma.staff.update({ where: { id: res.body.id }, data: { invitedAt: new Date(Date.now() - 8 * 86_400_000) } });
      await http().get(`/v1/invites/${res.body.inviteToken}`).expect(404);
      const again = await http().post(`/v1/users/${res.body.id}/reinvite`).set('Authorization', await as(ADMIN)).expect(200);
      expect(again.body.inviteToken).not.toBe(res.body.inviteToken);
      await http().get(`/v1/invites/${again.body.inviteToken}`).expect(200);
      await http().get(`/v1/invites/${res.body.inviteToken}`).expect(404);
    });
  });

  describe('access requests from staff sign-ups', () => {
    const jan = newUserId();
    const janClaims = { aal: 'aal1', email: 'jan.devries@example.org', user_metadata: { audience: 'staff', name: 'Jan de Vries', role: 'surveyor', schemes: ['inland'] } };
    let janId: string;

    it('says "none" for a sign-in without a staff record', async () => {
      const res = await http().get('/v1/staff-access').set('Authorization', await as(jan, janClaims)).expect(200);
      expect(res.body).toEqual({ access: 'none' });
    });
    it('records the request with what was asked for', async () => {
      const res = await http().post('/v1/staff-access/request').set('Authorization', await as(jan, janClaims)).expect(200);
      expect(res.body).toEqual({ result: 'requested' });
      const row = await a.t.prisma.staff.findUniqueOrThrow({ where: { userId: jan } });
      expect(row).toMatchObject({ name: 'Jan de Vries', roles: ['surveyor'], schemes: ['inland'], status: 'Requested' });
      janId = row.id;
      expect((await http().get('/v1/staff-access').set('Authorization', await as(jan, janClaims))).body).toEqual({ access: 'pending', name: 'Jan de Vries' });
      expect((await http().post('/v1/staff-access/request').set('Authorization', await as(jan, janClaims))).body).toEqual({ result: 'exists' });
    });
    it('keeps a pending person out of the API', async () => http().get('/v1/me').set('Authorization', await as(jan)).expect(403));
    it('never gives Administrator from a sign-up', async () => {
      const sneaky = newUserId();
      await http().post('/v1/staff-access/request').set('Authorization', await as(sneaky, { email: 'sneaky@example.org', user_metadata: { role: 'admin', schemes: ['sea', 'inland'] } })).expect(200);
      expect((await a.t.prisma.staff.findUniqueOrThrow({ where: { userId: sneaky } })).roles).toEqual(['viewer']);
    });
    it('ignores client portal accounts', async () => {
      const res = await http().post('/v1/staff-access/request').set('Authorization', await as(newUserId(), { email: 'owner@ship.example', user_metadata: { audience: 'client' } })).expect(200);
      expect(res.body).toEqual({ result: 'client' });
    });
    it('lets the administrator approve, adjusting the workspaces', async () => {
      const res = await http().post(`/v1/users/${janId}/approve`).set('Authorization', await as(ADMIN)).send({ schemes: ['sea', 'inland'] }).expect(200);
      expect(res.body).toMatchObject({ status: 'Active', schemes: ['sea', 'inland'], decidedBy: 'Manisha Admin' });
      await http().get('/v1/me').set('Authorization', await as(jan)).expect(200);
      await http().post(`/v1/users/${janId}/approve`).set('Authorization', await as(ADMIN)).send({}).expect(409);
    });
    it('declines a request', async () => {
      const kim = newUserId();
      await http().post('/v1/staff-access/request').set('Authorization', await as(kim, { email: 'kim@example.org' })).expect(200);
      const id = (await a.t.prisma.staff.findUniqueOrThrow({ where: { userId: kim } })).id;
      await http().post(`/v1/users/${id}/decline`).set('Authorization', await as(ADMIN)).expect(200);
      expect((await http().get('/v1/staff-access').set('Authorization', await as(kim, { email: 'kim@example.org' }))).body.access).toBe('declined');
    });
    it('deactivates and reactivates an account', async () => {
      await http().post(`/v1/users/${janId}/deactivate`).set('Authorization', await as(ADMIN)).expect(200);
      await http().get('/v1/me').set('Authorization', await as(jan)).expect(403);
      await http().post(`/v1/users/${janId}/reactivate`).set('Authorization', await as(ADMIN)).expect(200);
      await http().get('/v1/me').set('Authorization', await as(jan)).expect(200);
    });
    it('changes roles and workspaces', async () => {
      const res = await http().patch(`/v1/users/${janId}`).set('Authorization', await as(ADMIN)).send({ roles: ['surveyor', 'research'], schemes: ['inland'] }).expect(200);
      expect(res.body).toMatchObject({ roles: ['surveyor', 'research'], schemes: ['inland'] });
    });
  });

  describe('protections', () => {
    it('does not let anyone change the administrator account here', async () => {
      await http().patch(`/v1/users/${await adminId()}`).set('Authorization', await as(ADMIN)).send({ name: 'New name' }).expect(403);
      await http().post(`/v1/users/${await adminId()}/deactivate`).set('Authorization', await as(ADMIN)).expect(403);
    });
    it('writes every change to the audit log with who made it', async () => {
      const rows = await a.t.prisma.auditLog.findMany({ where: { entity: 'staff', actorUserId: ADMIN } });
      expect(rows.map((r) => r.action)).toEqual(expect.arrayContaining(['invite', 'approve', 'decline', 'deactivate', 'reactivate', 'update', 'reinvite']));
    });
  });
});

describe('copying staff from Supabase', () => {
  const row = (r: Partial<SupabaseStaffRow> & { email: string }): SupabaseStaffRow => ({
    user_id: null, name: r.email.split('@')[0], roles: ['viewer'], schemes: ['sea'], status: 'Active', invited_at: '2026-11-01',
    last_sign_in: null, decided_by: null, decided_at: null, invite_token: null, ...r,
  });

  it('reads the Supabase table and copies it, matched by email, safe to repeat', async () => {
    // A stand-in for Supabase's public.staff table, read with the same query the script uses.
    const supa = await startLocalDatabase();
    const target = await startLocalDatabase();
    await applyMigrations(target.db);
    const { createPrismaClient } = await import('../src/database/client');
    const prisma = createPrismaClient(target.url, { max: 1 });
    const from = new pg.Client({ connectionString: supa.url });
    try {
      await supa.db.exec(`create table public.staff (id uuid primary key default gen_random_uuid(), user_id uuid, name text, email text, roles text[], schemes text[],
        status text, invited_at date, last_sign_in date, decided_by text, decided_at date, invite_token uuid, created_at timestamptz default now())`);
      const admin = newUserId(), surveyor = newUserId();
      await supa.db.query(`insert into public.staff (user_id, name, email, roles, schemes, status, invited_at, invite_token) values
        ($1, 'Admin', 'admin@example.org', '{admin}', '{sea,inland}', 'Active', '2026-01-12', null),
        ($2, 'Rahul', 'rahul@example.org', '{surveyor}', '{sea}', 'Active', '2026-02-03', null),
        (null, 'Maria', 'maria@example.org', '{business}', '{sea,inland}', 'Invited', '2026-11-20', gen_random_uuid())`, [admin, surveyor]);
      await from.connect();
      const { rows } = await from.query<SupabaseStaffRow>(SUPABASE_STAFF_QUERY);

      expect(await importStaff(prisma, rows)).toEqual({ added: 3, updated: 0, skipped: [] });
      expect(await importStaff(prisma, rows)).toEqual({ added: 0, updated: 3, skipped: [] });
      const maria = await prisma.staff.findUniqueOrThrow({ where: { email: 'maria@example.org' } });
      expect(maria.status).toBe('Invited');
      expect(maria.inviteToken).toBe(rows[2].invite_token);

      const res = await importStaff(prisma, [row({ email: 'second.admin@example.org', roles: ['admin'] }), row({ email: 'other@example.org', user_id: surveyor })]);
      expect(res.skipped.map((s) => s.email)).toEqual(['second.admin@example.org', 'other@example.org']);
    } finally {
      await from.end().catch(() => {});
      await prisma.$disconnect();
      await supa.stop();
      await target.stop();
    }
  }, 90_000);
});
