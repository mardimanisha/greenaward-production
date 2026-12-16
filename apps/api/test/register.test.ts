import { ConflictException } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ClientAccounts, type ClientSignUpData } from '../src/modules/portal/client-accounts';
import { createTestApp, newUserId, type TestApp } from './support/app';
import { withEnv } from './support/env';

/** Stands in for Supabase: remembers the accounts it made. */
class FakeAccounts {
  made = new Map<string, { userId: string; data: ClientSignUpData }>();
  async create(email: string, _password: string, data: ClientSignUpData) {
    if (this.made.has(email)) throw new ConflictException('An account with this email already exists.');
    const userId = newUserId();
    this.made.set(email, { userId, data });
    return { userId };
  }
}

const PASSWORD = 'Harbour-Light-2026';
const seaBody = (over: { email?: string; company?: string; imo?: string; type?: string } = {}) => ({
  account: { firstName: 'Lena', lastName: 'Kovač', email: over.email ?? 'lena@adria-tankers.example', password: PASSWORD, jobTitle: 'Fleet manager', phone: '+385 51 555 010' },
  company: { name: over.company ?? 'Adria Tankers d.o.o.', country: 'Croatia', address: 'Riva 12\n51000 Rijeka', vat: 'HR12345678901', invoiceEmail: 'Invoices@Adria-Tankers.example', website: 'www.adria-tankers.example', phone: '+385 51 555 000' },
  application: {
    vessel: { name: 'Adria Star', ref: over.imo ?? '9234563', type: over.type ?? 'oilchem', flag: 'Malta', built: 2015, details: { gt: 29000 } },
    programme: 'ship', answers: { shipName: 'Adria Star' }, form: [{ title: 'The ship', rows: [['Ship name', 'Adria Star']] }], contactName: 'Lena Kovač',
    files: [{ name: 'DOC.pdf', size: 2000 }],
  },
});

describe('client registration', () => {
  let a: TestApp;
  const accounts = new FakeAccounts();
  const post = (scheme: string, body: object) => request(a.app.getHttpServer()).post(`/v1/portal/register/${scheme}`).send(body);

  beforeAll(async () => { a = await createTestApp({ overrides: [{ provide: ClientAccounts, useValue: accounts }] }); }, 90_000);
  afterAll(() => a?.close());

  it('registers the account, company, ship and application in one go, without signing in', async () => {
    const res = await post('sea', seaBody()).expect(201);
    expect(res.body).toEqual({ email: 'lena@adria-tankers.example', ref: 'APP-S-1044', company: 'Adria Tankers d.o.o.', access: 'Active' });

    const made = accounts.made.get('lena@adria-tankers.example')!;
    expect(made.data).toMatchObject({ audience: 'client', name: 'Lena Kovač', organisation: { name: 'Adria Tankers d.o.o.', schemes: ['sea'] } });

    const app = await a.t.prisma.application.findFirstOrThrow({ where: { ref: 'APP-S-1044' }, include: { company: { include: { contacts: true } }, vessel: { include: { shipType: true } }, documents: true, steps: true } });
    expect(app).toMatchObject({ status: 'Submitted', officeNeeded: true, submittedBy: made.userId, contactName: 'Lena Kovač' });
    expect(app.company).toMatchObject({ name: 'Adria Tankers d.o.o.', vat: 'HR12345678901', invoiceEmail: 'invoices@adria-tankers.example', email: 'lena@adria-tankers.example' });
    expect(app.company.contacts).toEqual([expect.objectContaining({ userId: made.userId, main: true, access: 'Active', role: 'Fleet manager' })]);
    expect(app.vessel).toMatchObject({ name: 'Adria Star', ref: '9234563', built: 2015 });
    expect(app.vessel.shipType.code).toBe('oilchem');
    expect(app.documents.map((d) => d.name)).toEqual(['DOC.pdf']);
    expect(app.steps.map((s) => s.step)).toEqual([0]);
    expect(await a.t.prisma.auditLog.count({ where: { action: 'portal.register', entityId: app.id } })).toBe(1);
  });

  it('lets the new client log in and see the application, without an authenticator code', async () => {
    const { userId } = accounts.made.get('lena@adria-tankers.example')!;
    const token = await a.token(userId, { email: 'lena@adria-tankers.example', aal: 'aal1', user_metadata: accounts.made.get('lena@adria-tankers.example')!.data });
    const signIn = await request(a.app.getHttpServer()).post('/v1/portal/sign-in').set('Authorization', `Bearer ${token}`).expect(200);
    expect(signIn.body.workspaces.map((w: { company: { name: string } }) => w.company.name)).toEqual(['Adria Tankers d.o.o.']);
    expect(signIn.body.problems).toEqual([]);
    const ws = await request(a.app.getHttpServer()).get('/v1/portal/sea').set('Authorization', `Bearer ${token}`).expect(200);
    expect(ws.body.applications).toEqual([expect.objectContaining({ ref: 'APP-S-1044', status: 'Submitted', stage: 1 })]);
  });

  it('checks everything it can before making an account', async () => {
    const before = accounts.made.size;
    await post('sea', seaBody({ email: 'x1@example.com', imo: '923456' })).expect(400); // not 7 digits
    await withEnv('IMO_CHECK', 'on', () => post('sea', seaBody({ email: 'x1@example.com', imo: '9234567' })).expect(400)); // check digit
    await post('sea', seaBody({ email: 'x2@example.com', imo: '9234563' })).expect(409); // ship already registered
    await post('sea', seaBody({ email: 'x3@example.com', imo: '9406087', type: 'submarine' })).expect(400);
    await post('sea', { ...seaBody({ email: 'x4@example.com', imo: '9406087' }), account: { ...seaBody().account, email: 'x4@example.com', password: 'short' } }).expect(400);
    await post('sea', { ...seaBody({ email: 'x5@example.com', imo: '9406087' }), application: { ...seaBody().application, programme: 'cargo' } }).expect(400);
    await post('air', seaBody({ email: 'x6@example.com', imo: '9406087' })).expect(404);
    await post('sea', {}).expect(400);
    await post('sea', { account: seaBody().account, company: seaBody().company }).expect(400);
    await post('sea', { ...seaBody({ email: 'x7@example.com', imo: '9406087' }), application: { ...seaBody().application, vessel: undefined } }).expect(400);
    expect(accounts.made.size).toBe(before);
  });

  it('refuses an email that already has an account', async () => {
    const res = await post('sea', seaBody({ imo: '9406087' })).expect(409);
    expect(res.body.message).toMatch(/already exists/);
  });

  it('files a registration under an already registered company, but keeps that company closed to the newcomer', async () => {
    const res = await post('sea', seaBody({ email: 'newcomer@example.com', company: 'Meridian Gas Carriers', imo: '9406087' })).expect(201);
    expect(res.body.access).toBe('Requested');
    const { userId } = accounts.made.get('newcomer@example.com')!;
    const contact = await a.t.prisma.clientContact.findFirstOrThrow({ where: { userId } });
    expect(contact.access).toBe('Requested');
    // Meridian's records stay closed to this sign-in
    const token = await a.token(userId, { email: 'newcomer@example.com', aal: 'aal1', user_metadata: accounts.made.get('newcomer@example.com')!.data });
    const signIn = await request(a.app.getHttpServer()).post('/v1/portal/sign-in').set('Authorization', `Bearer ${token}`).expect(200);
    expect(signIn.body.workspaces).toEqual([]);
    expect(signIn.body.problems[0].message).toMatch(/checking your access/);
    await request(a.app.getHttpServer()).get('/v1/portal/sea').set('Authorization', `Bearer ${token}`).expect(403);
    // Green Award still has the application
    const app = await a.t.prisma.application.findFirstOrThrow({ where: { ref: res.body.ref }, include: { company: true } });
    expect(app.company.name).toBe('Meridian Gas Carriers');
    expect(app.officeNeeded).toBe(false); // Meridian holds a valid office certificate
  });

  it('registers an inland vessel with a type from the greenaward.org form', async () => {
    const res = await post('inland', {
      account: { firstName: 'Bram', lastName: 'Vos', email: 'bram@vos-scheepvaart.example', password: PASSWORD },
      company: { name: 'Vos Scheepvaart', country: 'Netherlands', vat: 'NL009876543B01', registration: '34123456' },
      application: { vessel: { name: 'Johanna', ref: '02327788', type: 'barge', flag: 'Netherlands', built: 1998, homePort: 'Nijmegen' }, programme: 'cargo', answers: {}, form: [] },
    }).expect(201);
    expect(res.body).toMatchObject({ ref: 'APP-I-0289', access: 'Active' });
    const v = await a.t.prisma.vessel.findFirstOrThrow({ where: { ref: '02327788' }, include: { shipType: true } });
    expect(v).toMatchObject({ homePort: 'Nijmegen', scheme: 'inland' });
    expect(v.shipType.code).toBe('barge');
  });
});
