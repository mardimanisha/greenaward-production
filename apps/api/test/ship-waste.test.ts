import { writeFileSync } from 'node:fs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { wasteExpiry } from '@gaf/checklist-schema';
import type { LogTransport } from '../src/mail/log.transport';
import { MAIL_TRANSPORT } from '../src/mail/mail.types';
import { createTestApp, newUserId, type TestApp } from './support/app';

const OFFICER = newUserId(), MANAGER = newUserId(), SURVEYOR = newUserId(), OTHER = newUserId(), INLAND = newUserId();
const today = new Date().toISOString().slice(0, 10);
const day = (d: string) => new Date(`${d}T00:00:00Z`);

describe('ship waste module', { timeout: 90_000 }, () => {
  let a: TestApp;
  let applicationId: string, vesselId: string, certifiedId: string, caseId: string;
  const call = async (who: string, method: 'get' | 'post', path: string, body?: object) => {
    const r = request(a.app.getHttpServer())[method](`/v1/${path}`).set('Authorization', `Bearer ${await a.token(who)}`);
    return body ? r.send(body) : r;
  };
  const post = (who: string, path: string, body: object = {}) => call(who, 'post', path, body);
  const step = (who: string, name: string, body: object = {}) => post(who, `ship-waste/${caseId}/${name}`, body);
  const list = async () => (await call(OFFICER, 'get', 'sea/ship-waste')).body.ships as { id: string; imo: string; applicationRef: string | null; certificate: string }[];
  const sent = (kind: string) => a.app.get<LogTransport>(MAIL_TRANSPORT).sent.filter((m) => m.kind === kind);

  beforeAll(async () => {
    a = await createTestApp();
    await a.addStaff({ userId: OFFICER, name: 'Daan Smit', roles: ['cert-officer'], schemes: ['sea'] });
    await a.addStaff({ userId: MANAGER, name: 'Mara Visser', roles: ['cert-manager'], schemes: ['sea'] });
    await a.addStaff({ userId: SURVEYOR, name: 'Rahul Menon', roles: ['surveyor'], schemes: ['sea'] });
    await a.addStaff({ userId: OTHER, name: 'Ana Costa', roles: ['surveyor'], schemes: ['sea'] });
    await a.addStaff({ userId: INLAND, name: 'Femke de Graaf', roles: ['cert-officer'], schemes: ['inland'] });
    const p = a.t.prisma;
    const type = await p.shipType.findFirstOrThrow({ where: { scheme: 'sea' } });
    const company = await p.company.create({ data: { scheme: 'sea', name: 'Waste Test Lines' } });
    await p.clientContact.create({ data: { scheme: 'sea', companyId: company.id, name: 'Pat Applicant', email: 'pat@example.org', main: true } });
    const vessel = (name: string, ref: string) => p.vessel.create({ data: { scheme: 'sea', name, ref, shipTypeId: type.id, companyId: company.id } });
    vesselId = (await vessel('Waste One', '9234563')).id;
    certifiedId = (await vessel('Waste Two', '9234575')).id;
    applicationId = (await p.application.create({ data: { scheme: 'sea', ref: 'APP-S-9101', companyId: company.id, vesselId, programme: 'ship-waste', stage: 1, answers: {}, form: [] } })).id;
    await p.certificate.create({ data: { scheme: 'sea', number: 'GA-S-9101', scope: 'ship', companyId: company.id, vesselId: certifiedId, issuedOn: day('2026-01-01'), expiresOn: day('2099-01-01') } });
  }, 120_000);
  afterAll(() => a?.close());

  it('starts a verification when the application is accepted, and not before', async () => {
    await post(OFFICER, `applications/${applicationId}/decision`, { decision: 'review' });
    expect(await list()).toEqual([]);
    expect((await post(OFFICER, `applications/${applicationId}/decision`, { decision: 'accept' })).status).toBe(201);
    const [row] = await list();
    expect(row).toMatchObject({ imo: '9234563', name: 'Waste One', company: 'Waste Test Lines', applicationRef: 'APP-S-9101', certificate: 'none', started: today, issued: null, met: [], na: [] });
    caseId = row!.id;
    // The criteria are there before any register is loaded.
    expect((await call(OFFICER, 'get', 'sea/ship-waste')).body.criteria).toHaveLength(10);
  });

  it('plans the visit and emails the client and the surveyor', async () => {
    expect((await step(SURVEYOR, 'plan', { visitOn: '2027-01-10' })).status).toBe(403);
    expect((await step(INLAND, 'plan', { visitOn: '2027-01-10' })).status).toBe(404);
    expect((await step(OFFICER, 'plan', { visitOn: '2027-02-31' })).status).toBe(400);
    expect((await step(OFFICER, 'plan', { visitOn: '2027-01-10', verifierId: INLAND })).status).toBe(400);
    const res = await step(OFFICER, 'plan', { visitOn: '2027-01-10', port: 'Rotterdam', verifierId: SURVEYOR });
    expect(res.body).toMatchObject({ visitOn: '2027-01-10', port: 'Rotterdam', verifier: 'Rahul Menon', emailedTo: ['pat@example.org'] });
    expect(sent('waste.visit-planned')).toHaveLength(1);
    expect(sent('staff.waste-assigned').map((m) => m.to)).toEqual([['rahul.menon@example.org']]);
    // Saving the same plan again emails nobody.
    expect((await step(OFFICER, 'plan', { visitOn: '2027-01-10', port: 'Rotterdam', verifierId: SURVEYOR })).body.emailedTo).toEqual([]);
    expect(sent('staff.waste-assigned')).toHaveLength(1);
  });

  it('takes the result only from the surveyor of the ship, and only a valid one', async () => {
    const result = { verifiedOn: today, met: [10, 2, 5], na: [8] };
    expect((await step(OTHER, 'verify', result)).status).toBe(403);
    expect((await step(SURVEYOR, 'verify', { ...result, na: [5] })).status).toBe(400); // both met and not applicable
    expect((await step(SURVEYOR, 'verify', { ...result, na: [1] })).status).toBe(400); // mandatory criteria always apply
    expect((await step(SURVEYOR, 'verify', { ...result, met: [11] })).status).toBe(400);
    expect((await step(SURVEYOR, 'verify', { ...result, verifiedOn: '2099-01-01' })).status).toBe(400);
    expect((await step(OFFICER, 'assess')).status).toBe(409); // out of turn
    expect((await step(SURVEYOR, 'verify', result)).body).toMatchObject({ met: [2, 5, 10], na: [8], verifiedOn: today });
    expect(await a.t.prisma.application.findUniqueOrThrow({ where: { id: applicationId } })).toMatchObject({ stage: 3, status: 'InProgress' });
  });

  it('issues no report without both mandatory criteria, and can go back to the surveyor', async () => {
    expect((await step(SURVEYOR, 'assess')).status).toBe(403);
    expect((await step(OFFICER, 'assess')).body).toMatchObject({ assessor: 'Daan Smit', assessedOn: today });
    expect((await step(OFFICER, 'approve')).status).toBe(403); // a manager's step
    expect((await step(MANAGER, 'approve')).status).toBe(409); // criterion 1 not met
    expect((await step(OFFICER, 'return', { note: ' ' })).status).toBe(400);
    expect((await step(OFFICER, 'return', { note: 'Check criterion 1.' })).body).toMatchObject({ verifiedOn: null, assessedOn: null, returnNote: 'Check criterion 1.', met: [2, 5, 10] });
    expect(await a.t.prisma.application.findUniqueOrThrow({ where: { id: applicationId } })).toMatchObject({ stage: 2 });
    expect((await step(SURVEYOR, 'verify', { verifiedOn: today, met: [1, 2, 5, 10], na: [8], remarks: 'Garbage record book seen.' })).body.returnNote).toBeNull();
    await step(OFFICER, 'assess');
    expect((await step(MANAGER, 'approve')).body).toMatchObject({ approver: 'Mara Visser' });
  });

  it('issues the report for three years and emails it as a PDF', async () => {
    expect((await call(OFFICER, 'get', `ship-waste/${caseId}/report`)).status).toBe(409);
    expect((await step(OFFICER, 'issue')).status).toBe(403);
    expect((await step(MANAGER, 'issue')).body).toMatchObject({ issued: today, emailedTo: ['pat@example.org'] });
    expect((await step(MANAGER, 'issue')).status).toBe(409); // one report, however often it is clicked
    expect(sent('waste.report')).toHaveLength(1);
    const email = sent('waste.report')[0]!;
    expect(email.to).toEqual(['pat@example.org']);
    expect(email.attachments).toEqual([expect.objectContaining({ filename: `ship-waste-report-9234563-${today}.pdf` })]);
    const pdf = Buffer.from(email.attachments![0]!.content);
    expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    if (process.env.GAF_TEST_PDF) writeFileSync(process.env.GAF_TEST_PDF, pdf);
    const download = await call(SURVEYOR, 'get', `ship-waste/${caseId}/report`);
    expect(download.headers['content-type']).toBe('application/pdf');
    expect(await list()).toEqual([expect.objectContaining({ issued: today, validUntil: wasteExpiry(today) })]);
    expect(await a.t.prisma.application.findUniqueOrThrow({ where: { id: applicationId } })).toMatchObject({ stage: 4, status: 'Certified' });
    expect((await step(OFFICER, 'close', { note: 'Too late' })).status).toBe(409);
  });

  it('publishes only after the client agrees, and logs every step', async () => {
    expect((await step(OFFICER, 'publish')).status).toBe(409);
    expect((await step(OFFICER, 'client', { agrees: 'yes' })).status).toBe(400);
    expect((await step(OFFICER, 'client', { agrees: true })).body).toMatchObject({ clientAgrees: true, clientOn: today });
    expect((await step(OFFICER, 'publish')).body).toMatchObject({ publishedOn: today });
    const log = await a.t.prisma.auditLog.findMany({ where: { entityId: caseId }, select: { action: true } });
    expect(new Set(log.map((l) => l.action))).toEqual(new Set(['plan', 'verify', 'assess', 'return', 'approve', 'issue', 'client', 'publish'].map((x) => `ship-waste.${x}`)));
  });

  it('starts one for a certified ship only, once, and closes it with a reason', async () => {
    expect((await post(OFFICER, 'sea/ship-waste', { vesselId })).status).toBe(409); // no certificate
    expect((await post(OFFICER, 'inland/ship-waste', { vesselId: certifiedId })).status).toBe(403);
    expect((await post(SURVEYOR, 'sea/ship-waste', { vesselId: certifiedId })).status).toBe(403);
    const started = await post(OFFICER, 'sea/ship-waste', { vesselId: certifiedId });
    expect(started.status).toBe(201);
    expect(started.body).toMatchObject({ name: 'Waste Two', certificate: 'valid', applicationRef: null });
    expect((await post(OFFICER, 'sea/ship-waste', { vesselId: certifiedId })).status).toBe(409);
    caseId = started.body.id;
    expect((await step(OFFICER, 'close', { note: 'Ship sold.' })).body).toMatchObject({ closedOn: today, closedNote: 'Ship sold.', emailedTo: [] });
    expect((await post(OFFICER, 'sea/ship-waste', { vesselId: certifiedId })).status).toBe(201); // a new one may start
  });

  it('counts three years to the same day', () => {
    expect(wasteExpiry('2023-12-01')).toBe('2026-12-01');
    expect(wasteExpiry('2028-02-29')).toBe('2031-02-28');
  });
});
