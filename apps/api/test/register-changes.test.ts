import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, newUserId, type TestApp } from './support/app';
import { withEnv } from './support/env';

const OFFICER = newUserId();
const SURVEYOR = newUserId();
const INLAND_OFFICER = newUserId();

describe('register changes', { timeout: 90_000 }, () => {
  let a: TestApp;
  const http = () => request(a.app.getHttpServer());
  const as = async (u: string) => `Bearer ${await a.token(u)}`;
  let companyId: string;
  let shipTypeCode: string;

  beforeAll(async () => {
    a = await createTestApp();
    await a.addStaff({ userId: OFFICER, name: 'Daan Smit', roles: ['cert-officer'], schemes: ['sea'] });
    await a.addStaff({ userId: SURVEYOR, name: 'Rahul Menon', roles: ['surveyor'], schemes: ['sea'] });
    await a.addStaff({ userId: INLAND_OFFICER, name: 'Femke de Graaf', roles: ['cert-officer'], schemes: ['inland'] });
    shipTypeCode = (await a.t.prisma.shipType.findFirstOrThrow({ where: { scheme: 'sea' } })).code;
  }, 120_000);
  afterAll(() => a?.close());

  it('lists companies with their ship count, for anyone who can see the register', async () => {
    const res = await http().get('/v1/sea/companies').set('Authorization', await as(SURVEYOR)).expect(200);
    expect(res.body.length).toBeGreaterThan(0);
    expect(res.body[0]).toHaveProperty('vessels');
    await http().get('/v1/sea/companies').set('Authorization', await as(INLAND_OFFICER)).expect(403); // other workspace
  });

  it('adds and changes a company; only register managers may', async () => {
    const body = { name: 'Adria Tankers d.o.o.', country: 'Croatia', invoiceEmail: 'Invoices@Adria.example' };
    await http().post('/v1/sea/companies').set('Authorization', await as(SURVEYOR)).send(body).expect(403);
    const created = await http().post('/v1/sea/companies').set('Authorization', await as(OFFICER)).send(body).expect(201);
    expect(created.body).toMatchObject({ name: 'Adria Tankers d.o.o.', country: 'Croatia', invoiceEmail: 'invoices@adria.example', vessels: 0 });
    companyId = created.body.id;
    await http().post('/v1/sea/companies').set('Authorization', await as(OFFICER)).send(body).expect(409);
    await http().post('/v1/sea/companies').set('Authorization', await as(OFFICER)).send({ name: 'X', bogus: 1 }).expect(400);
    const upd = await http().patch(`/v1/companies/${companyId}`).set('Authorization', await as(OFFICER)).send({ vat: 'HR123', phone: '+385 51 555 000' }).expect(200);
    expect(upd.body).toMatchObject({ vat: 'HR123', phone: '+385 51 555 000', name: 'Adria Tankers d.o.o.' });
    await http().patch(`/v1/companies/${companyId}`).set('Authorization', await as(INLAND_OFFICER)).send({ vat: 'x' }).expect(404);
    expect(await a.t.prisma.auditLog.count({ where: { action: { in: ['company.create', 'company.update'] } } })).toBe(2);
  });

  it('registers a ship, checking the IMO number and duplicates', async () => {
    const ship = { name: 'Adria Star', ref: '9234563', type: shipTypeCode, companyId, flag: 'Malta', built: 2015 };
    await http().post('/v1/sea/vessels').set('Authorization', await as(SURVEYOR)).send(ship).expect(403);
    await http().post('/v1/sea/vessels').set('Authorization', await as(OFFICER)).send({ ...ship, ref: '923456' }).expect(400); // not 7 digits
    await withEnv('IMO_CHECK', 'on', async () => {
      await http().post('/v1/sea/vessels').set('Authorization', await as(OFFICER)).send({ ...ship, ref: '9234567' }).expect(400); // check digit
    });
    await http().post('/v1/sea/vessels').set('Authorization', await as(OFFICER)).send({ ...ship, type: 'submarine' }).expect(400);
    await http().post('/v1/sea/vessels').set('Authorization', await as(OFFICER)).send({ ...ship, companyId: newUserId() }).expect(400);
    const ok = await http().post('/v1/sea/vessels').set('Authorization', await as(OFFICER)).send(ship).expect(201);
    expect(ok.body).toMatchObject({ name: 'Adria Star', ref: '9234563', flag: 'Malta', built: 2015, company: { id: companyId } });
    await http().post('/v1/sea/vessels').set('Authorization', await as(OFFICER)).send(ship).expect(409);
    const list = await http().get('/v1/sea/vessels').set('Authorization', await as(SURVEYOR)).expect(200);
    expect(list.body.find((v: { ref: string }) => v.ref === '9234563')).toMatchObject({ companyId, built: 2015 });
  });

  it('changes a ship but never its number', async () => {
    const v = await a.t.prisma.vessel.findFirstOrThrow({ where: { ref: '9234563' } });
    const upd = await http().patch(`/v1/vessels/${v.id}`).set('Authorization', await as(OFFICER)).send({ name: 'Adria Star II', flag: 'Croatia' }).expect(200);
    expect(upd.body).toMatchObject({ name: 'Adria Star II', flag: 'Croatia', ref: '9234563' });
    await http().patch(`/v1/vessels/${v.id}`).set('Authorization', await as(OFFICER)).send({ ref: '9406087' }).expect(400);
    await http().patch(`/v1/vessels/${v.id}`).set('Authorization', await as(SURVEYOR)).send({ name: 'Nope' }).expect(403);
    await http().patch(`/v1/vessels/${v.id}`).set('Authorization', await as(INLAND_OFFICER)).send({ name: 'Nope' }).expect(404);
    expect(await a.t.prisma.auditLog.count({ where: { action: 'vessel.update', entityId: v.id } })).toBe(1);
  });
  it('keeps contacts for one ship, with a single main contact', async () => {
    const v = await a.t.prisma.vessel.findFirstOrThrow({ where: { ref: '9234563' } });
    const url = `/v1/vessels/${v.id}/contacts`;
    await http().post(url).set('Authorization', await as(SURVEYOR)).send({ name: 'Eva Kral', email: 'eva@adria.example' }).expect(403);
    await http().post(url).set('Authorization', await as(INLAND_OFFICER)).send({ name: 'Eva Kral', email: 'eva@adria.example' }).expect(404);
    await http().post(url).set('Authorization', await as(OFFICER)).send({ name: 'E', email: 'not-an-email' }).expect(400);
    const first = await http().post(url).set('Authorization', await as(OFFICER)).send({ name: 'Eva Kral', role: 'Master', email: 'Eva@Adria.example' }).expect(201);
    expect(first.body).toMatchObject({ name: 'Eva Kral', email: 'eva@adria.example', main: true }); // the first contact is the main one
    await http().post(url).set('Authorization', await as(OFFICER)).send({ name: 'Eva Again', email: 'eva@adria.example' }).expect(409);
    const second = await http().post(url).set('Authorization', await as(OFFICER)).send({ name: 'Ivo Babic', email: 'ivo@adria.example', main: true }).expect(201);
    expect(second.body.main).toBe(true);
    const shown = await http().get(`/v1/vessels/${v.id}`).set('Authorization', await as(SURVEYOR)).expect(200);
    expect(shown.body.contacts.map((c: { name: string; main: boolean }) => [c.name, c.main])).toEqual([['Ivo Babic', true], ['Eva Kral', false]]);
    await http().patch(`/v1/vessel-contacts/${first.body.id}`).set('Authorization', await as(OFFICER)).send({ phone: '+385 51 555 111' }).expect(200);
    // Removing the main contact hands the mark to the one that is left.
    await http().delete(`/v1/vessel-contacts/${second.body.id}`).set('Authorization', await as(OFFICER)).expect(200);
    expect(await a.t.prisma.vesselContact.findFirstOrThrow({ where: { vesselId: v.id } })).toMatchObject({ name: 'Eva Kral', main: true, phone: '+385 51 555 111' });
    await http().delete(`/v1/vessel-contacts/${first.body.id}`).set('Authorization', await as(INLAND_OFFICER)).expect(404);
  });
});
