import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, newUserId, type TestApp } from './support/app';

const BUSINESS = newUserId();
const OFFICER = newUserId();
const INLAND_BUSINESS = newUserId();

describe('invoices', { timeout: 90_000 }, () => {
  let a: TestApp;
  const http = () => request(a.app.getHttpServer());
  const as = async (u: string) => `Bearer ${await a.token(u)}`;
  let auditId: string, officeAuditId: string, plannedId: string, applicationId: string, invoiceId: string;

  beforeAll(async () => {
    a = await createTestApp();
    await a.addStaff({ userId: BUSINESS, name: 'Bo Vos', roles: ['business'], schemes: ['sea'] });
    await a.addStaff({ userId: OFFICER, name: 'Daan Smit', roles: ['cert-officer'], schemes: ['sea'] });
    await a.addStaff({ userId: INLAND_BUSINESS, name: 'Ina Berg', roles: ['business'], schemes: ['inland'] });
    const p = a.t.prisma;
    const type = await p.shipType.findFirstOrThrow({ where: { scheme: 'sea' } });
    const company = await p.company.create({ data: { scheme: 'sea', name: 'Invoice Test Lines' } });
    const vessel = await p.vessel.create({ data: { scheme: 'sea', name: 'Fee One', ref: '9234563', shipTypeId: type.id, companyId: company.id, flag: 'NL' } });
    applicationId = (await p.application.create({ data: { scheme: 'sea', ref: 'APP-S-9200', companyId: company.id, vesselId: vessel.id, programme: 'ship', status: 'InProgress', stage: 2, answers: {}, form: [] } })).id;
    const checklist = await p.checklist.findFirstOrThrow({ where: { scheme: 'sea' } });
    const shipType = await p.auditType.findFirstOrThrow({ where: { scheme: 'sea', scope: 'ship' } });
    const officeType = await p.auditType.findFirstOrThrow({ where: { scheme: 'sea', scope: 'office' } });
    const base = { scheme: 'sea' as const, vesselId: vessel.id, checklistId: checklist.id, plannedDate: new Date('2026-06-01T00:00:00Z'), approvedAt: new Date('2026-06-10T00:00:00Z') };
    auditId = (await p.audit.create({ data: { ...base, auditTypeId: shipType.id, ref: 'AUD-S-9200', status: 'Approved' } })).id;
    officeAuditId = (await p.audit.create({ data: { ...base, auditTypeId: officeType.id, ref: 'AUD-S-9201', status: 'Approved' } })).id;
    plannedId = (await p.audit.create({ data: { ...base, auditTypeId: shipType.id, ref: 'AUD-S-9202' } })).id;
  }, 120_000);
  afterAll(() => a?.close());

  it('lists invoices and what is waiting to be raised, with the fee and VAT the schedule gives', async () => {
    await http().get('/v1/sea/invoices').set('Authorization', await as(INLAND_BUSINESS)).expect(403);
    const res = await http().get('/v1/sea/invoices').set('Authorization', await as(OFFICER)).expect(200);
    const waiting = res.body.toRaise as { auditId: string | null; applicationId: string | null; net: number; vat: number; what: string }[];
    expect(waiting.find((w) => w.auditId === auditId)).toMatchObject({ net: 1850, vat: 388.5, what: 'AUD-S-9200 · survey fee' });
    expect(waiting.find((w) => w.auditId === officeAuditId)).toMatchObject({ net: 3400, vat: 714 });
    expect(waiting.find((w) => w.applicationId === applicationId && !w.auditId)).toMatchObject({ net: 1250, vat: 0, what: 'APP-S-9200 · application fee' });
    expect(waiting.some((w) => w.auditId === plannedId)).toBe(false); // not approved yet
    expect(res.body.invoices.length).toBeGreaterThan(0); // the seeded client invoices
  });

  it('raises an invoice once, by someone who manages invoices', async () => {
    await http().post('/v1/sea/invoices').set('Authorization', await as(OFFICER)).send({ auditId }).expect(403);
    await http().post('/v1/sea/invoices').set('Authorization', await as(BUSINESS)).send({}).expect(400);
    await http().post('/v1/sea/invoices').set('Authorization', await as(BUSINESS)).send({ auditId: plannedId }).expect(409);
    const res = await http().post('/v1/sea/invoices').set('Authorization', await as(BUSINESS)).send({ auditId }).expect(201);
    expect(res.body).toMatchObject({ status: 'Raised', net: 1850, vat: 388.5, amount: 2238.5, company: { name: 'Invoice Test Lines' }, vessel: { name: 'Fee One' } });
    expect(res.body.number).toMatch(/^GA-\d{4}-\d{4}$/);
    invoiceId = res.body.id;
    await http().post('/v1/sea/invoices').set('Authorization', await as(BUSINESS)).send({ auditId }).expect(409); // already invoiced
    const after = await http().get('/v1/sea/invoices').set('Authorization', await as(BUSINESS)).expect(200);
    expect(after.body.toRaise.some((w: { auditId: string | null }) => w.auditId === auditId)).toBe(false);
    await http().post('/v1/sea/invoices').set('Authorization', await as(BUSINESS)).send({ applicationId }).expect(201);
  });

  it('reminds, exports in a batch, and marks paid only after the export', async () => {
    const post = async (path: string) => http().post(path).set('Authorization', await as(BUSINESS));
    expect((await post(`/v1/invoices/${invoiceId}/pay`)).status).toBe(409); // not with finance yet
    const rem = await post(`/v1/invoices/${invoiceId}/remind`);
    expect(rem.status).toBe(201);
    expect(rem.body.remindedOn).toBeTruthy();

    const batch = await post('/v1/sea/invoices/export');
    expect(batch.status).toBe(201);
    expect(batch.body.invoices.map((i: { id: string }) => i.id)).toContain(invoiceId);
    expect(batch.body.invoices.every((i: { status: string }) => i.status === 'Exported to finance')).toBe(true);
    expect((await post('/v1/sea/invoices/export')).status).toBe(409); // nothing left
    expect((await post(`/v1/invoices/${invoiceId}/remind`)).status).toBe(409); // finance follows up now

    const paid = await post(`/v1/invoices/${invoiceId}/pay`);
    expect(paid.body).toMatchObject({ status: 'Paid' });
    expect(paid.body.paidOn).toBeTruthy();
    expect((await post(`/v1/invoices/${invoiceId}/pay`)).status).toBe(409);
    await http().post(`/v1/invoices/${invoiceId}/pay`).set('Authorization', await as(INLAND_BUSINESS)).expect(404);
    expect(await a.t.prisma.auditLog.count({ where: { entity: 'invoice', entityId: invoiceId } })).toBe(3); // raise, remind, pay
  });
});
