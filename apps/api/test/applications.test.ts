import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, newUserId, type TestApp } from './support/app';

const OFFICER = newUserId();
const SURVEYOR = newUserId();
const INLAND_OFFICER = newUserId();

describe('applications (staff side)', { timeout: 90_000 }, () => {
  let a: TestApp;
  const http = () => request(a.app.getHttpServer());
  const as = async (u: string) => `Bearer ${await a.token(u)}`;
  let appId: string;

  beforeAll(async () => {
    a = await createTestApp();
    await a.addStaff({ userId: OFFICER, name: 'Daan Smit', roles: ['cert-officer'], schemes: ['sea'] });
    await a.addStaff({ userId: SURVEYOR, name: 'Rahul Menon', roles: ['surveyor'], schemes: ['sea'] });
    await a.addStaff({ userId: INLAND_OFFICER, name: 'Femke de Graaf', roles: ['cert-officer'], schemes: ['inland'] });
    const p = a.t.prisma;
    const type = await p.shipType.findFirstOrThrow({ where: { scheme: 'sea' } });
    const company = await p.company.create({ data: { scheme: 'sea', name: 'Test Applicant Lines' } });
    const vessel = await p.vessel.create({ data: { scheme: 'sea', name: 'Applicant One', ref: '9234563', shipTypeId: type.id, companyId: company.id } });
    appId = (await p.application.create({
      data: { scheme: 'sea', ref: 'APP-S-9001', companyId: company.id, vesselId: vessel.id, programme: 'ship', stage: 1, officeNeeded: true, answers: {}, form: [], contactName: 'Pat Applicant' },
    })).id;
  }, 120_000);
  afterAll(() => a?.close());

  it('lists applications with company, ship and history, for anyone who may view them', async () => {
    await http().get('/v1/sea/applications').set('Authorization', await as(SURVEYOR)).expect(403);
    await http().get('/v1/sea/applications').set('Authorization', await as(INLAND_OFFICER)).expect(403);
    const res = await http().get('/v1/sea/applications').set('Authorization', await as(OFFICER)).expect(200);
    const mine = res.body.find((x: { ref: string }) => x.ref === 'APP-S-9001');
    expect(mine).toMatchObject({ status: 'Submitted', company: { name: 'Test Applicant Lines' }, vessel: { name: 'Applicant One', ref: '9234563' }, contact: 'Pat Applicant' });
    expect(mine.history).toEqual([expect.objectContaining({ status: 'Submitted', by: 'Pat Applicant' })]);
  });

  it('moves an application through review, asking for information, and acceptance', async () => {
    const dec = async (body: object, who = OFFICER) => http().post(`/v1/applications/${appId}/decision`).set('Authorization', await as(who)).send(body);
    expect((await dec({ decision: 'review' }, SURVEYOR)).status).toBe(403);
    expect((await dec({ decision: 'review' }, INLAND_OFFICER)).status).toBe(404);
    expect((await dec({ decision: 'accept' })).status).toBe(409); // not under review yet
    expect((await dec({ decision: 'ask' })).status).toBe(400); // must say what is needed
    expect((await dec({ decision: 'bogus' })).status).toBe(400);

    expect((await dec({ decision: 'review' })).body.status).toBe('InProgress');
    const asked = await dec({ decision: 'ask', note: 'Send the IMO certificate.' });
    expect(asked.body).toMatchObject({ status: 'ActionNeeded', note: 'Send the IMO certificate.' });
    expect((await dec({ decision: 'accept' })).status).toBe(409);
    expect((await dec({ decision: 'review' })).body).toMatchObject({ status: 'InProgress', note: null });

    const accepted = await dec({ decision: 'accept' });
    expect(accepted.status).toBe(201);
    expect(accepted.body).toMatchObject({ status: 'InProgress', stage: 2 }); // office audit is next
    expect(accepted.body.steps.map((s: { step: number }) => s.step)).toEqual([1]);
    expect(accepted.body.history.map((h: { status: string }) => h.status)).toEqual(['Submitted', 'Under review', 'More information needed', 'Information received', 'Accepted']);
    expect(accepted.body.history[2]).toMatchObject({ by: 'Daan Smit', note: 'Send the IMO certificate.' });
    expect((await dec({ decision: 'accept' })).status).toBe(409); // only once
    // The application fee is invoiced on acceptance, once.
    const invoices = await a.t.prisma.invoice.findMany({ where: { applicationId: appId } });
    expect(invoices).toHaveLength(1);
    expect(accepted.body.feeInvoice).toMatchObject({ number: invoices[0].number });
    expect(Number(invoices[0].amount)).toBe(1250);
    expect(invoices[0]).toMatchObject({ scheme: 'sea', description: 'APP-S-9001 · application fee', auditId: null, status: 'Open' });
    expect(await a.t.prisma.auditLog.count({ where: { action: 'application.decide', entityId: appId } })).toBe(4);
  });

  it('moves an accepted Ship Waste module application to the onboard verification, with no certification fee to invoice', async () => {
    const p = a.t.prisma;
    const base = await p.application.findUniqueOrThrow({ where: { id: appId } });
    const waste = await p.application.create({ data: { scheme: 'sea', ref: 'APP-S-9003', companyId: base.companyId, vesselId: base.vesselId, programme: 'ship-waste', stage: 1, answers: {}, form: [] } });
    const dec = async (decision: string) => http().post(`/v1/applications/${waste.id}/decision`).set('Authorization', await as(OFFICER)).send({ decision }).expect(201);
    await dec('review');
    expect((await dec('accept')).body).toMatchObject({ programme: 'ship-waste', status: 'InProgress', stage: 2, feeInvoice: null });
    expect(await p.invoice.count({ where: { applicationId: waste.id } })).toBe(0);
    const finance = newUserId();
    await a.addStaff({ userId: finance, name: 'Fin Ance', roles: ['admin'], schemes: ['sea'] });
    const inv = await http().get('/v1/sea/invoices').set('Authorization', await as(finance)).expect(200);
    expect(inv.body.toRaise.some((x: { applicationId: string }) => x.applicationId === waste.id)).toBe(false);
    expect(inv.body.toRaise.some((x: { applicationId: string }) => x.applicationId === appId)).toBe(false); // invoiced already
  });

  it('makes no application fee invoice for Inland', async () => {
    const p = a.t.prisma;
    const type = await p.shipType.findFirstOrThrow({ where: { scheme: 'inland' } });
    const company = await p.company.create({ data: { scheme: 'inland', name: 'Test Binnenvaart' } });
    const vessel = await p.vessel.create({ data: { scheme: 'inland', name: 'Inland One', ref: '02999001', shipTypeId: type.id, companyId: company.id } });
    const app = await p.application.create({ data: { scheme: 'inland', ref: 'APP-I-9001', companyId: company.id, vesselId: vessel.id, programme: 'cargo', stage: 1, answers: {}, form: [] } });
    const dec = async (decision: string) => http().post(`/v1/applications/${app.id}/decision`).set('Authorization', await as(INLAND_OFFICER)).send({ decision }).expect(201);
    await dec('review');
    expect((await dec('accept')).body.feeInvoice).toBeNull();
    expect(await p.invoice.count({ where: { applicationId: app.id } })).toBe(0);
  });

  it('declines with a reason, and a declined application stays declined', async () => {
    const p = a.t.prisma;
    const base = await p.application.findUniqueOrThrow({ where: { id: appId } });
    const other = await p.application.create({ data: { scheme: 'sea', ref: 'APP-S-9002', companyId: base.companyId, vesselId: base.vesselId, programme: 'ship', stage: 1, answers: {}, form: [] } });
    const url = `/v1/applications/${other.id}/decision`;
    await http().post(url).set('Authorization', await as(OFFICER)).send({ decision: 'decline' }).expect(400);
    const res = await http().post(url).set('Authorization', await as(OFFICER)).send({ decision: 'decline', note: 'Not eligible.' }).expect(201);
    expect(res.body).toMatchObject({ status: 'Declined', note: 'Not eligible.' });
    await http().post(url).set('Authorization', await as(OFFICER)).send({ decision: 'review' }).expect(409);
  });
});
