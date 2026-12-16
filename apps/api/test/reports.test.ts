import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LogTransport } from '../src/mail/log.transport';
import { MAIL_TRANSPORT } from '../src/mail/mail.types';
import { createTestApp, newUserId, type TestApp } from './support/app';

const MANAGER = newUserId();
const SURVEYOR = newUserId();
const INLAND = newUserId();

/** Benchmarking, history, sharing them by email, and the client emails of audits, certificates and invoices. */
describe('reports and client emails', { timeout: 120_000 }, () => {
  let a: TestApp;
  let mail: LogTransport;
  const http = () => request(a.app.getHttpServer());
  const as = async (u: string) => `Bearer ${await a.token(u)}`;
  const last = () => mail.sent[mail.sent.length - 1]!;
  const ids: Record<string, string> = {};
  let auditTypeCode = '';

  beforeAll(async () => {
    a = await createTestApp();
    mail = a.app.get(MAIL_TRANSPORT);
    const p = a.t.prisma;
    await a.addStaff({ userId: MANAGER, name: 'Eva Jansen', roles: ['cert-manager'], schemes: ['sea'] });
    await a.addStaff({ userId: SURVEYOR, name: 'Rahul Menon', roles: ['surveyor'], schemes: ['sea'] });
    await a.addStaff({ userId: INLAND, name: 'Femke de Graaf', roles: ['cert-manager'], schemes: ['inland'] });

    const cell = await p.assignment.findFirstOrThrow({ where: { scheme: 'sea', checklistId: { not: null }, auditType: { scope: 'ship' } }, include: { auditType: true } });
    auditTypeCode = cell.auditType.code;
    const company = await p.company.create({ data: { scheme: 'sea', name: 'Bench Test Lines', email: 'office@bench.example', invoiceEmail: 'accounts@bench.example' } });
    await p.clientContact.create({ data: { scheme: 'sea', companyId: company.id, name: 'Pat Main', email: 'pat@bench.example', main: true } });
    const vessel = await p.vessel.create({ data: { scheme: 'sea', name: 'Bench One', ref: '9234563', shipTypeId: cell.shipTypeId, companyId: company.id } });
    await p.vesselContact.create({ data: { scheme: 'sea', vesselId: vessel.id, name: 'Captain Ola', role: 'Master', email: 'master@benchone.example', main: true } });
    ids.company = company.id;
    ids.vessel = vessel.id;
    const base = { scheme: 'sea' as const, vesselId: vessel.id, auditTypeId: cell.auditTypeId, checklistId: cell.checklistId! };
    ids.approved = (await p.audit.create({ data: { ...base, ref: 'AUD-S-9300', status: 'Approved', plannedDate: new Date('2026-05-01T00:00:00Z') } })).id;
    ids.submitted = (await p.audit.create({ data: { ...base, ref: 'AUD-S-9301', status: 'Submitted', plannedDate: new Date('2026-09-01T00:00:00Z') } })).id;
    await p.finding.create({ data: { scheme: 'sea', auditId: ids.submitted, severity: 'Major', text: 'Garbage record book not signed.', dueDate: new Date('2026-12-31T00:00:00Z') } });
    ids.cert = (await p.certificate.create({
      data: { scheme: 'sea', number: 'GA-S-2026-9300', scope: 'ship', companyId: company.id, vesselId: vessel.id, auditId: ids.approved, issuedOn: new Date('2026-05-10T00:00:00Z'), expiresOn: new Date('2029-05-10T00:00:00Z'), level: 'Gold', reviewedOn: new Date('2026-05-11T00:00:00Z') },
    })).id;
    ids.invoice = (await p.invoice.create({
      data: { scheme: 'sea', number: 'GA-2026-9300', companyId: company.id, vesselId: vessel.id, issuedOn: new Date('2026-05-12T00:00:00Z'), dueOn: new Date('2026-06-12T00:00:00Z'), description: 'Initial survey', amount: 1250 },
    })).id;
  }, 150_000);
  afterAll(() => a?.close());

  it('lists the client contacts a report may go to', async () => {
    await http().get(`/v1/vessels/${ids.vessel}/recipients`).set('Authorization', await as(SURVEYOR)).expect(403);
    await http().get(`/v1/vessels/${ids.vessel}/recipients`).set('Authorization', await as(INLAND)).expect(404);
    const res = await http().get(`/v1/vessels/${ids.vessel}/recipients`).set('Authorization', await as(MANAGER)).expect(200);
    expect(res.body.map((r: { email: string }) => r.email)).toEqual(['master@benchone.example', 'pat@bench.example', 'office@bench.example']);
  });

  it('benchmarks a vessel against the fleet and its ship type', async () => {
    const res = await http().get(`/v1/vessels/${ids.vessel}/benchmark`).set('Authorization', await as(MANAGER)).expect(200);
    expect(res.body.vessel).toMatchObject({ name: 'Bench One', company: 'Bench Test Lines' });
    expect(res.body.audits.map((x: { ref: string }) => x.ref)).toEqual(['AUD-S-9301', 'AUD-S-9300']);
    expect(res.body.latest.ref).toBe('AUD-S-9301');
    expect(res.body.fleet.vessels).toBeGreaterThanOrEqual(1);
    expect(res.body.rank).toBeGreaterThanOrEqual(1);
    expect(typeof res.body.latest.pct).toBe('number');
  });

  it('exports the benchmark and the history as CSV', async () => {
    const b = await http().get(`/v1/vessels/${ids.vessel}/benchmark/export`).set('Authorization', await as(MANAGER)).expect(200);
    expect(b.headers['content-type']).toContain('text/csv');
    expect(b.headers['content-disposition']).toContain('benchmark-9234563-');
    expect(b.text).toContain('AUD-S-9301');
    const h = await http().get(`/v1/vessels/${ids.vessel}/history/export`).set('Authorization', await as(MANAGER)).expect(200);
    expect(h.text).toContain('Garbage record book not signed.');
    expect(h.text).toContain('GA-S-2026-9300');
  });

  it('shows the history: audits with findings, and certificates', async () => {
    const res = await http().get(`/v1/vessels/${ids.vessel}/history`).set('Authorization', await as(MANAGER)).expect(200);
    expect(res.body.audits[0]).toMatchObject({ ref: 'AUD-S-9301', status: 'Submitted', findings: [expect.objectContaining({ severity: 'Major', status: 'Open' })] });
    expect(res.body.certificates[0]).toMatchObject({ number: 'GA-S-2026-9300', level: 'Gold' });
  });

  it('shares the benchmark only with the vessel and company contacts, with the CSV attached', async () => {
    const url = `/v1/vessels/${ids.vessel}/benchmark/share`;
    await http().post(url).set('Authorization', await as(MANAGER)).send({ to: ['stranger@elsewhere.example'] }).expect(400);
    await http().post(url).set('Authorization', await as(MANAGER)).send({ to: [] }).expect(400);
    const res = await http().post(url).set('Authorization', await as(MANAGER)).send({ to: ['Master@BenchOne.example', 'pat@bench.example'], message: 'As discussed on board.' }).expect(200);
    expect(res.body.sentTo).toEqual(['master@benchone.example', 'pat@bench.example']);
    expect(last()).toMatchObject({ kind: 'report.benchmark', to: ['master@benchone.example', 'pat@bench.example'], replyTo: 'eva.jansen@example.org' });
    expect(last().text).toContain('As discussed on board.');
    expect(last().attachments?.[0]).toMatchObject({ contentType: 'text/csv', filename: expect.stringMatching(/^benchmark-9234563-.*\.csv$/) });
    expect(await a.t.prisma.auditLog.count({ where: { action: 'report.share-benchmark', entityId: ids.vessel } })).toBe(1);
  });

  it('shares the history', async () => {
    await http().post(`/v1/vessels/${ids.vessel}/history/share`).set('Authorization', await as(MANAGER)).send({ to: ['office@bench.example'] }).expect(200);
    expect(last()).toMatchObject({ kind: 'report.history', to: ['office@bench.example'] });
    expect(last().html).toContain('GA-S-2026-9300');
  });

  it('emails the vessel and company main contacts when an audit is planned or moved, unless told not to', async () => {
    const res = await http().post('/v1/sea/audits').set('Authorization', await as(MANAGER)).send({ vesselId: ids.vessel, auditType: auditTypeCode, plannedDate: '2027-03-10', place: 'Rotterdam', auditorUserId: SURVEYOR }).expect(201);
    expect(res.body.emailedTo).toEqual(['master@benchone.example', 'pat@bench.example']);
    expect(last()).toMatchObject({ kind: 'audit.planned', to: ['master@benchone.example', 'pat@bench.example'] });
    expect(last().text).toContain('Rotterdam');
    expect(last().text).toContain('Rahul Menon');

    const before = mail.sent.length;
    const quiet = await http().post('/v1/sea/audits').set('Authorization', await as(MANAGER)).send({ vesselId: ids.vessel, auditType: auditTypeCode, plannedDate: '2027-04-10', notifyClient: false }).expect(201);
    expect(quiet.body.emailedTo).toEqual([]);
    expect(mail.sent.length).toBe(before);

    const moved = await http().patch(`/v1/audits/${res.body.id}`).set('Authorization', await as(MANAGER)).send({ plannedDate: '2027-03-17' }).expect(200);
    expect(moved.body.emailedTo).toEqual(['master@benchone.example', 'pat@bench.example']);
    expect(last()).toMatchObject({ kind: 'audit.changed' });
    expect(last().text).toContain('2027-03-17');

    const n = mail.sent.length;
    await http().patch(`/v1/audits/${res.body.id}`).set('Authorization', await as(MANAGER)).send({ auditorUserId: SURVEYOR }).expect(200);
    expect(mail.sent.length).toBe(n); // nothing the client sees changed
  });

  it('emails the result and open findings when an audit is approved', async () => {
    const res = await http().post(`/v1/audits/${ids.submitted}/approve`).set('Authorization', await as(MANAGER)).expect(200);
    expect(res.body.emailedTo).toEqual(['master@benchone.example', 'pat@bench.example']);
    expect(last()).toMatchObject({ kind: 'audit.result' });
    expect(last().text).toContain('Garbage record book not signed.');
    expect(last().text).toContain('2026-12-31');
  });

  it('emails the certificate when it is sent', async () => {
    const res = await http().post(`/v1/certificates/${ids.cert}/send`).set('Authorization', await as(MANAGER)).expect((r) => { if (r.status >= 300) throw new Error(r.text); });
    expect(res.body.emailedTo).toEqual(['master@benchone.example', 'pat@bench.example']);
    expect(last()).toMatchObject({ kind: 'certificate.sent', subject: expect.stringContaining('GA-S-2026-9300') });
    expect(last().text).toContain('2029-05-10');
  });

  it('emails a payment reminder to the invoice address', async () => {
    const res = await http().post(`/v1/invoices/${ids.invoice}/remind`).set('Authorization', await as(MANAGER)).expect((r) => { if (r.status >= 300) throw new Error(r.text); });
    expect(res.body.emailedTo).toEqual(['accounts@bench.example']);
    expect(last()).toMatchObject({ kind: 'invoice.reminder', subject: 'Payment reminder: invoice GA-2026-9300' });
    expect(last().text).toMatch(/past its due date/);
    expect(last().text).toContain('€1,250.00');
  });
});
