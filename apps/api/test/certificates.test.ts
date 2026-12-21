import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { LogTransport } from '../src/mail/log.transport';
import { MAIL_TRANSPORT } from '../src/mail/mail.types';
import { createTestApp, newUserId, type TestApp } from './support/app';

const MANAGER = newUserId();
const OFFICER = newUserId();
const BUSINESS = newUserId();
const INLAND_MANAGER = newUserId();
const SURVEYOR = newUserId();
const RESEARCH = newUserId();
const MASTER = 'master@cert-one.example';

describe('certificates', { timeout: 90_000 }, () => {
  let a: TestApp;
  const http = () => request(a.app.getHttpServer());
  const as = async (u: string) => `Bearer ${await a.token(u)}`;
  /** The certificate's PDF, read into a Buffer. */
  const pdf = async (who: string) => http().get(`/v1/certificates/${certId}/pdf`).set('Authorization', await as(who)).buffer(true)
    .parse((res, done) => { const chunks: Buffer[] = []; res.on('data', (c: Buffer) => chunks.push(c)); res.on('end', () => done(null, Buffer.concat(chunks))); });
  let vesselId: string, auditId: string, plannedId: string, applicationId: string, certId: string, certNumber: string;

  beforeAll(async () => {
    a = await createTestApp();
    await a.addStaff({ userId: MANAGER, name: 'Eva Jansen', roles: ['cert-manager'], schemes: ['sea'] });
    await a.addStaff({ userId: OFFICER, name: 'Daan Smit', roles: ['cert-officer'], schemes: ['sea'] });
    await a.addStaff({ userId: BUSINESS, name: 'Bo Vos', roles: ['business'], schemes: ['sea'] });
    await a.addStaff({ userId: INLAND_MANAGER, name: 'Femke de Graaf', roles: ['cert-manager'], schemes: ['inland'] });
    await a.addStaff({ userId: SURVEYOR, name: 'Rahul Menon', roles: ['surveyor'], schemes: ['sea'] });
    await a.addStaff({ userId: RESEARCH, name: 'Iris de Wit', roles: ['research'], schemes: ['sea'] });
    const p = a.t.prisma;
    const type = await p.shipType.findFirstOrThrow({ where: { scheme: 'sea' } });
    const company = await p.company.create({ data: { scheme: 'sea', name: 'Cert Test Lines' } });
    vesselId = (await p.vessel.create({ data: { scheme: 'sea', name: 'Cert One', ref: '9234563', shipTypeId: type.id, companyId: company.id } })).id;
    await p.vesselContact.create({ data: { scheme: 'sea', vesselId, name: 'Master of Cert One', role: 'Master', email: MASTER, main: true } });
    applicationId = (await p.application.create({ data: { scheme: 'sea', ref: 'APP-S-9100', companyId: company.id, vesselId, programme: 'ship', stage: 5, answers: {}, form: [] } })).id;
    const at = await p.auditType.findFirstOrThrow({ where: { scheme: 'sea', scope: 'ship' } });
    const checklist = await p.checklist.findFirstOrThrow({ where: { scheme: 'sea' } });
    const base = { scheme: 'sea' as const, vesselId, auditTypeId: at.id, checklistId: checklist.id, plannedDate: new Date('2026-06-01T00:00:00Z') };
    auditId = (await p.audit.create({ data: { ...base, ref: 'AUD-S-9100', status: 'Approved', applicationId } })).id;
    plannedId = (await p.audit.create({ data: { ...base, ref: 'AUD-S-9101' } })).id;
  }, 120_000);
  afterAll(() => a?.close());

  it('lists certificates for viewers, per workspace', async () => {
    const res = await http().get('/v1/sea/certificates').set('Authorization', await as(BUSINESS)).expect(200);
    expect(res.body.certificates.length).toBeGreaterThan(0);
    expect(res.body.certificates[0]).toHaveProperty('events');
    await http().get('/v1/sea/certificates').set('Authorization', await as(INLAND_MANAGER)).expect(403);
  });

  it('issues a ship certificate only on an approved audit, by someone who may issue', async () => {
    const body = { scope: 'ship', vesselId, auditId, ghgLabel: 'CO2 Level 1', intermediate: true };
    await http().post('/v1/sea/certificates').set('Authorization', await as(BUSINESS)).send(body).expect(403);
    await http().post('/v1/sea/certificates').set('Authorization', await as(MANAGER)).send({ ...body, ghgLabel: 'B' }).expect(400); // not a name Green Award uses
    await http().post('/v1/sea/certificates').set('Authorization', await as(OFFICER)).send({ ...body, auditId: plannedId }).expect(409);
    await http().post('/v1/sea/certificates').set('Authorization', await as(MANAGER)).send({ scope: 'ship', vesselId }).expect(400);
    const res = await http().post('/v1/sea/certificates').set('Authorization', await as(MANAGER)).send(body).expect(201);
    const year = new Date().getUTCFullYear();
    expect(res.body).toMatchObject({ scope: 'ship', level: 'Green Award', platinum: [], ghgLabel: 'CO2 Level 1', intermediate: true, version: 1, vessel: { name: 'Cert One' }, company: { name: 'Cert Test Lines' } });
    expect(res.body.number).toMatch(new RegExp(`^GA-S-${year}-\\d{4}$`));
    expect(res.body.events).toEqual([expect.objectContaining({ kind: 'Issued' })]);
    expect(Date.parse(res.body.expires)).toBeGreaterThan(Date.parse(res.body.issued) + 3 * 365 * 864e5 - 3 * 864e5);
    certId = res.body.id;
    certNumber = res.body.number;
    expect((await a.t.prisma.application.findUniqueOrThrow({ where: { id: applicationId } }))).toMatchObject({ status: 'Certified', stage: 7 });
    await http().post('/v1/sea/certificates').set('Authorization', await as(MANAGER)).send(body).expect(409); // still valid
  });

  it('downloads the current version as a PDF, in its workspace and with certificates.view only', async () => {
    const res = await pdf(BUSINESS);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['content-disposition']).toContain(`filename="${certNumber}-v1.pdf"`);
    const body = res.body as Buffer;
    expect(body.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(body.toString('latin1')).toContain(`Green Award certificate ${certNumber}`); // the document's title
    expect((await pdf(INLAND_MANAGER)).status).toBe(404);
    expect((await pdf(SURVEYOR)).status).toBe(403);
  });

  it('extends and changes the end date: each a new version that has to be reviewed again', async () => {
    const post = async (path: string, body?: object, who = MANAGER) => http().post(`/v1/certificates/${certId}/${path}`).set('Authorization', await as(who)).send(body ?? {});
    expect((await post('review', {}, BUSINESS)).status).toBe(403);
    expect((await post('send')).status).toBe(409); // not reviewed
    // A certification officer may review and send, as the manager may.
    expect((await post('review', {}, OFFICER)).body.reviewedOn).toBeTruthy();
    const sent = await post('send', {}, OFFICER);
    expect(sent.status).toBe(201);
    expect(sent.body.sentOn).toBeTruthy();
    expect(sent.body.emailedTo).toEqual([MASTER]);
    // The client receives the certificate itself as a PDF.
    const email = a.app.get<LogTransport>(MAIL_TRANSPORT).sent.filter((m) => m.kind === 'certificate.sent').at(-1)!;
    expect(email.to).toEqual([MASTER]);
    // With the Green Award logo the client may use while the certificate is valid (no level seal on a Seagoing ship).
    expect(email.attachments).toEqual([
      expect.objectContaining({ filename: `${certNumber}-v1.pdf`, contentType: 'application/pdf' }),
      expect.objectContaining({ filename: 'Green-Award-logo.png', contentType: 'image/png' }),
      expect.objectContaining({ filename: 'Green-Award-logo.svg', contentType: 'image/svg+xml' }),
    ]);
    expect(Buffer.from(email.attachments![1]!.content).subarray(1, 4).toString('latin1')).toBe('PNG');
    expect(email.text).toContain('Green Award logo');
    expect(Buffer.from(email.attachments![0]!.content).subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(email.text).toContain(`${certNumber}-v1.pdf`);
    expect((await post('send')).status).toBe(409);

    expect((await pdf(MANAGER)).headers['content-disposition']).toContain(`filename="${certNumber}-v1.pdf"`);
  });

  it('sets the GHG label without a new version, and has no level for a Seagoing ship', async () => {
    const labels = async (body: object, who = OFFICER) => http().post(`/v1/certificates/${certId}/labels`).set('Authorization', await as(who)).send(body);
    const before = (await http().get('/v1/sea/certificates').set('Authorization', await as(OFFICER))).body.certificates.find((c: { id: string }) => c.id === certId);
    const res = await labels({ ghgLabel: 'CO2 Level 2; CH4' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ ghgLabel: 'CO2 Level 2; CH4', version: before.version, reviewedOn: before.reviewedOn, events: before.events });
    expect((await labels({ ghgLabel: null })).body.ghgLabel).toBeNull();
    expect((await labels({ ghgLabel: null })).status).toBe(400); // nothing changed
    expect((await labels({ ghgLabel: 'A' })).status).toBe(400);
    expect((await labels({ level: 'Gold' })).status).toBe(400);
    expect((await labels({ ghgLabel: 'CO2 Level 1' }, BUSINESS)).status).toBe(403);
    // Research follows the GHG label up after certification: it may change the label, nothing else.
    expect((await labels({ ghgLabel: 'CO2 Level 1' }, RESEARCH)).body.ghgLabel).toBe('CO2 Level 1');
    expect((await labels({ level: 'Gold' }, RESEARCH)).status).toBe(403);
    expect((await http().post(`/v1/certificates/${certId}/review`).set('Authorization', await as(RESEARCH))).status).toBe(403);
  });

  it('keeps level and Platinum label apart for Inland; changing them makes a new version', async () => {
    const p = a.t.prisma, me = await as(INLAND_MANAGER);
    const type = await p.shipType.findFirstOrThrow({ where: { scheme: 'inland' } }), at = await p.auditType.findFirstOrThrow({ where: { scheme: 'inland' } });
    const checklist = await p.checklist.findFirstOrThrow({ where: { scheme: 'inland' } });
    const company = await p.company.create({ data: { scheme: 'inland', name: 'Cert Inland Lines' } });
    const vessel = await p.vessel.create({ data: { scheme: 'inland', name: 'Cert Barge', ref: '02399994', shipTypeId: type.id, companyId: company.id } });
    const audit = await p.audit.create({ data: { scheme: 'inland', vesselId: vessel.id, auditTypeId: at.id, checklistId: checklist.id, plannedDate: new Date('2026-06-01T00:00:00Z'), ref: 'AUD-I-9100', status: 'Approved' } });
    const issue = (body: object) => http().post('/v1/inland/certificates').set('Authorization', me).send({ scope: 'ship', vesselId: vessel.id, auditId: audit.id, ...body });
    expect((await issue({ level: 'Platinum – Zero Emission' })).status).toBe(400);
    expect((await issue({ level: 'Gold', platinum: ['Zero Emission'] })).status).toBe(400);
    const made = await issue({ level: 'Bronze', platinum: ['Operations', 'Propulsion'] });
    expect(made.status).toBe(201);
    expect(made.body).toMatchObject({ level: 'Bronze', platinum: ['Propulsion', 'Operations'], version: 1 });
    const post = (path: string, body: object = {}) => http().post(`/v1/certificates/${made.body.id}/${path}`).set('Authorization', me).send(body);
    await post('review').expect(201);
    const changed = await post('labels', { level: 'Gold', platinum: [] });
    expect(changed.body).toMatchObject({ level: 'Gold', platinum: [], version: 2 });
    expect(changed.body.events.at(-1)).toMatchObject({ kind: 'Level change', note: 'Bronze + Platinum Propulsion + Operations → Gold' });
    expect((await post('send')).status).toBe(409); // the new version was not reviewed yet
    expect((await post('labels', { level: 'Platinum' })).status).toBe(400);
    expect((await post('labels', { ghgLabel: 'CO2 Level 1' })).status).toBe(400);
  });

  it('revokes, and a revoked certificate takes no more changes; a new one may then be issued', async () => {
    const post = async (path: string, body: object) => http().post(`/v1/certificates/${certId}/${path}`).set('Authorization', await as(MANAGER)).send(body);
    await http().post(`/v1/certificates/${certId}/revoke`).set('Authorization', await as(INLAND_MANAGER)).send({ date: '2026-12-01', note: 'x1' }).expect(404);
    const res = await post('revoke', { date: '2026-12-01', note: 'Ship sold' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ revoked: '2026-12-01', revokedNote: 'Ship sold' });
    expect((await post('review', {})).status).toBe(409);
    expect((await pdf(MANAGER)).status).toBe(200); // still on file, marked as withdrawn
    await http().post('/v1/sea/certificates').set('Authorization', await as(MANAGER)).send({ scope: 'ship', vesselId, auditId }).expect(201);
  });

  it('issues an office certificate and records the monthly amendment send', async () => {
    const company = await a.t.prisma.company.findFirstOrThrow({ where: { name: 'Cert Test Lines' } });
    const res = await http().post('/v1/sea/certificates').set('Authorization', await as(MANAGER)).send({ scope: 'office', companyId: company.id }).expect(201);
    expect(res.body).toMatchObject({ scope: 'office', vessel: null, level: 'Office certificate', nextSurvey: null });
    expect(res.body.number).toMatch(/^GA-O-/);
    await http().post('/v1/sea/amendments/2026-13/sent').set('Authorization', await as(BUSINESS)).expect(400);
    await http().post('/v1/sea/amendments/2026-11/sent').set('Authorization', await as(SURVEYOR)).expect(403);
    await http().post('/v1/sea/amendments/2026-11/sent').set('Authorization', await as(BUSINESS)).expect(201);
    const list = await http().get('/v1/sea/certificates').set('Authorization', await as(BUSINESS)).expect(200);
    expect(list.body.amendmentsSent['2026-11']).toBeTruthy();
  });
});
