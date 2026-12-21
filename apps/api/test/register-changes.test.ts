import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { companyRecipients } from '../src/mail/recipients';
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

  it('changes every field of a company: status, more email addresses, emptied fields', async () => {
    const url = `/v1/companies/${companyId}`;
    const upd = await http().patch(url).set('Authorization', await as(OFFICER)).send({
      state: 'inactive', email: 'Office@Adria.example', moreEmails: ['Fleet@Adria.example', 'fleet@adria.example'], moreInvoiceEmails: ['ap@adria.example'], vat: null, address: 'Riva 1\nFloor 3\n51000 Rijeka',
    }).expect(200);
    expect(upd.body).toMatchObject({ state: 'inactive', email: 'office@adria.example', moreEmails: ['fleet@adria.example'], moreInvoiceEmails: ['ap@adria.example'], vat: null, address: 'Riva 1\nFloor 3\n51000 Rijeka' });
    await http().patch(url).set('Authorization', await as(OFFICER)).send({ moreEmails: ['nonsense'] }).expect(400);
    await http().patch(url).set('Authorization', await as(OFFICER)).send({ state: 'withdrawn' }).expect(400); // one status is enough
    expect((await http().patch(url).set('Authorization', await as(OFFICER)).send({ state: 'active', email: null }).expect(200)).body).toMatchObject({ state: 'active', email: null });
  });

  it('lets two companies share a name when their ship types differ', async () => {
    const post = async (body: object) => http().post('/v1/sea/companies').set('Authorization', await as(OFFICER)).send({ name: 'Fleet Management Limited', ...body });
    expect((await post({ shipTypes: ['oil'] })).status).toBe(201);
    expect((await post({})).status).toBe(409);
    expect((await post({ shipTypes: ['bulk', 'oil'] })).status).toBe(409);
    expect((await post({ shipTypes: ['submarine'] })).status).toBe(400);
    const second = await post({ shipTypes: ['bulk'] });
    expect(second.status).toBe(201);
    await http().patch(`/v1/companies/${second.body.id}`).set('Authorization', await as(OFFICER)).send({ shipTypes: ['oil'] }).expect(409);
  });

  it('keeps the contacts of a company, with a single main contact', async () => {
    const url = `/v1/companies/${companyId}/contacts`;
    await http().post(url).set('Authorization', await as(SURVEYOR)).send({ name: 'Eva Kral' }).expect(403);
    await http().post(url).set('Authorization', await as(INLAND_OFFICER)).send({ name: 'Eva Kral' }).expect(404);
    const first = await http().post(url).set('Authorization', await as(OFFICER)).send({ name: 'Eva Kral', role: 'DPA', email: 'Eva@Adria.example' }).expect(201);
    expect(first.body).toMatchObject({ email: 'eva@adria.example', main: true, allVessels: true });
    await http().post(url).set('Authorization', await as(OFFICER)).send({ name: 'Eva Again', email: 'eva@adria.example' }).expect(409);
    const second = await http().post(url).set('Authorization', await as(OFFICER)).send({ name: 'Ivo Babic', phone: '+385 51 1' }).expect(201);
    const one = `/v1/company-contacts/${second.body.id}`;
    expect((await http().patch(one).set('Authorization', await as(OFFICER)).send({ email: 'ivo@adria.example', main: true }).expect(200)).body).toMatchObject({ email: 'ivo@adria.example', main: true });
    await http().patch(one).set('Authorization', await as(OFFICER)).send({ main: false }).expect(400);
    await http().patch(one).set('Authorization', await as(INLAND_OFFICER)).send({ name: 'Nope' }).expect(404);
    await http().delete(one).set('Authorization', await as(OFFICER)).expect(200);
    expect(await a.t.prisma.clientContact.findMany({ where: { companyId } })).toMatchObject([{ name: 'Eva Kral', main: true }]);
    // Someone who signs in to the portal keeps their address and is not removed here.
    await a.t.prisma.clientContact.update({ where: { id: first.body.id }, data: { access: 'Invited' } });
    await http().patch(`/v1/company-contacts/${first.body.id}`).set('Authorization', await as(OFFICER)).send({ email: 'other@adria.example' }).expect(409);
    await http().delete(`/v1/company-contacts/${first.body.id}`).set('Authorization', await as(OFFICER)).expect(409);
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

  it('changes a ship, and corrects its number only to a free, well-formed one', async () => {
    const v = await a.t.prisma.vessel.findFirstOrThrow({ where: { ref: '9234563' } });
    const upd = await http().patch(`/v1/vessels/${v.id}`).set('Authorization', await as(OFFICER)).send({ name: 'Adria Star II', flag: 'Croatia' }).expect(200);
    expect(upd.body).toMatchObject({ name: 'Adria Star II', flag: 'Croatia', ref: '9234563' });
    await http().patch(`/v1/vessels/${v.id}`).set('Authorization', await as(OFFICER)).send({ ref: '94060' }).expect(400);
    const taken = (await a.t.prisma.vessel.findFirstOrThrow({ where: { scheme: 'sea', NOT: { id: v.id } } })).ref;
    await http().patch(`/v1/vessels/${v.id}`).set('Authorization', await as(OFFICER)).send({ ref: taken }).expect(409);
    await http().patch(`/v1/vessels/${v.id}`).set('Authorization', await as(SURVEYOR)).send({ name: 'Nope' }).expect(403);
    await http().patch(`/v1/vessels/${v.id}`).set('Authorization', await as(INLAND_OFFICER)).send({ name: 'Nope' }).expect(404);
    expect(await a.t.prisma.auditLog.count({ where: { action: 'vessel.update', entityId: v.id } })).toBe(1);
    const all = { ref: '9406087', owner: 'Adria Star Shipping Ltd', active: false, built: 2016, invoiceEmails: ['Star@Adria.example'] };
    expect((await http().patch(`/v1/vessels/${v.id}`).set('Authorization', await as(OFFICER)).send(all).expect(200)).body).toMatchObject({ ...all, invoiceEmails: ['star@adria.example'] });
    await http().patch(`/v1/vessels/${v.id}`).set('Authorization', await as(OFFICER)).send({ ref: '9234563', active: true }).expect(200);
  });

  it('sends the invoices of a ship to its own invoice address, and else to all of the company\'s', async () => {
    const v = await a.t.prisma.vessel.findFirstOrThrow({ where: { ref: '9234563' } });
    const to = async () => (await companyRecipients(a.t.prisma, companyId, { invoice: true, vesselId: v.id })).map((r) => r.email);
    expect(await to()).toEqual(['star@adria.example']);
    await http().patch(`/v1/vessels/${v.id}`).set('Authorization', await as(OFFICER)).send({ invoiceEmails: [] }).expect(200);
    expect(await to()).toEqual(['invoices@adria.example', 'ap@adria.example']);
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
