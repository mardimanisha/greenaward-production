import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { payBy } from '../src/modules/invoices/invoices.service';
import { createTestApp, newUserId, type TestApp } from './support/app';

const BUSINESS = newUserId();
const OFFICER = newUserId();
const INLAND_BUSINESS = newUserId();
const FINANCE = newUserId();
const ADMIN = newUserId();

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
    await a.addStaff({ userId: FINANCE, name: 'Lotte Vermeer', roles: ['finance'], schemes: ['sea'] });
    await a.addStaff({ userId: ADMIN, name: 'Ada Admin', roles: ['admin'], schemes: ['sea', 'inland'] });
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

  it('gives Seagoing invoices 30 days and Inland invoices 14 days to pay', () => {
    const issued = new Date('2026-03-01T00:00:00Z');
    expect(payBy('sea', issued).toISOString().slice(0, 10)).toBe('2026-03-31');
    expect(payBy('inland', issued).toISOString().slice(0, 10)).toBe('2026-03-15');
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

  it('reminds and marks paid, whether or not the invoice was exported to finance', async () => {
    const post = async (path: string) => http().post(path).set('Authorization', await as(BUSINESS));
    const rem = await post(`/v1/invoices/${invoiceId}/remind`);
    expect(rem.status).toBe(201);
    expect(rem.body.remindedOn).toBeTruthy();

    const batch = await post('/v1/sea/invoices/export');
    expect(batch.status).toBe(201);
    expect(batch.body.invoices.map((i: { id: string }) => i.id)).toContain(invoiceId);
    expect(batch.body.invoices.every((i: { status: string }) => i.status === 'Exported to finance')).toBe(true);
    expect((await post('/v1/sea/invoices/export')).status).toBe(409); // nothing left
    expect((await post(`/v1/invoices/${invoiceId}/remind`)).status).toBe(201); // still a raised invoice

    const paid = await post(`/v1/invoices/${invoiceId}/pay`);
    expect(paid.body).toMatchObject({ status: 'Paid' });
    expect(paid.body.paidOn).toBeTruthy();
    expect((await post(`/v1/invoices/${invoiceId}/pay`)).status).toBe(409);
    await http().post(`/v1/invoices/${invoiceId}/pay`).set('Authorization', await as(INLAND_BUSINESS)).expect(404);
    expect(await a.t.prisma.auditLog.count({ where: { entity: 'invoice', entityId: invoiceId } })).toBe(4); // raise, two reminders, pay
  });

  it('lets only finance and administrators change the tariffs, in their own workspace', async () => {
    const put = async (u: string, scheme: string, tariffs: unknown) => http().put(`/v1/${scheme}/tariffs`).set('Authorization', await as(u)).send({ tariffs });
    const seen = await http().get('/v1/sea/tariffs').set('Authorization', await as(OFFICER)).expect(200);
    expect(seen.body.map((t: { key: string; amount: number | null }) => [t.key, t.amount])).toEqual([['application', 1250], ['office', 3400], ['annual', 1850], ['renewal', 2950], ['cluster', null]]);
    for (const u of [OFFICER, BUSINESS]) expect((await put(u, 'sea', [{ key: 'office', amount: 1 }])).status).toBe(403);
    expect((await put(FINANCE, 'inland', [{ key: 'push', amount: 650 }])).status).toBe(403);
    expect((await put(ADMIN, 'inland', [{ key: 'push', amount: 650 }])).status).toBe(200);

    const res = await put(FINANCE, 'sea', [{ key: 'office', amount: 3500.5, note: ' From 2027 ' }, { key: 'annual', amount: 1900 }]);
    expect(res.status).toBe(200);
    expect(res.body.find((t: { key: string }) => t.key === 'office')).toMatchObject({ amount: 3500.5, note: 'From 2027' });
    expect(await a.t.prisma.auditLog.findFirst({ where: { entity: 'tariff', entityId: 'sea:office' } })).toMatchObject({ actorUserId: FINANCE, before: { amount: 3400, note: null }, after: { amount: 3500.5, note: 'From 2027' } });

    // What is waiting follows the new tariff; the invoice raised before keeps its amount.
    const list = await http().get('/v1/sea/invoices').set('Authorization', await as(FINANCE)).expect(200);
    expect(list.body.toRaise.find((w: { auditId: string | null }) => w.auditId === officeAuditId)).toMatchObject({ net: 3500.5, vat: 735.11 });
    expect(list.body.invoices.find((i: { id: string }) => i.id === invoiceId)).toMatchObject({ net: 1850 });
  });

  it('refuses tariffs that invoices could not use, and changes nothing then', async () => {
    const put = async (tariffs: unknown) => (await http().put('/v1/sea/tariffs').set('Authorization', await as(FINANCE)).send({ tariffs })).status;
    for (const amount of [0, -5, 10.005, '12', undefined]) expect(await put([{ key: 'renewal', amount }])).toBe(400);
    expect(await put([])).toBe(400);
    expect(await put([{ key: 'renewal', amount: 1 }, { key: 'renewal', amount: 2 }])).toBe(400);
    expect(await put([{ key: 'renewal', amount: 1 }, { key: 'push', amount: 2 }])).toBe(400); // an Inland line
    expect(await put([{ key: 'renewal', amount: 1 }, { key: 'application', amount: null }])).toBe(400); // invoices need it
    expect(await put([{ key: 'cluster', amount: null, note: '' }])).toBe(200);
    const { body } = await http().get('/v1/sea/tariffs').set('Authorization', await as(FINANCE)).expect(200);
    expect(body.find((t: { key: string }) => t.key === 'renewal').amount).toBe(2950);
    expect(body.find((t: { key: string }) => t.key === 'cluster')).toMatchObject({ amount: null, note: null });
  });
});
