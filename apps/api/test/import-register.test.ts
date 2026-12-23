import { NoSuchKey } from '@aws-sdk/client-s3';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseUrl } from '../src/config/database-url';
import { validateEnv } from '../src/config/env';
import { importRegister, tidyContacts, type RegisterFiles, type SourceCompany, type SourceShip } from '../src/database/import-register';
import { S3Store } from '../src/files/file-store';
import { createTestApp, newUserId, type TestApp } from './support/app';

const company = (id: string, name: string, over: Partial<SourceCompany> = {}): SourceCompany => ({
  id, name, country: 'Norway', address: null, postalAddress: 'Kai 1', invoiceAddress: null, invoiceEmail: null, vat: null, registration: null, imoNumber: null,
  website: null, phone: null, email: 'Office@Example.org', state: 'active', contacts: [], ...over,
});
const ship = (id: string, companyId: string, ref: string, type: string, over: Partial<SourceShip> = {}): SourceShip => ({ id, companyId, name: `Ship ${id}`, ref, type, owner: null, active: true, contacts: [], ...over });
const person = (name: string, email: string | null, main = false, phone: string | null = null) => ({ name, role: null, email, phone, main });

const files: RegisterFiles = {
  sea: {
    companies: [
      company('c1', 'Same Name', { contacts: [person('A', 'Info@Same.example', true, '1'), person('B', 'info@same.example', false, '2'), person('C', ''), person('D', 'broken@host')] }),
      company('c2', 'Same Name', { state: 'withdrawn' }),
    ],
    ships: [
      ship('s1', 'c1', '9111111', 'oil tanker', { owner: 'Owner KS', certNo: '250001', certDate: '2025-06-01', contacts: [person('M', 'master@same.example', true)] }),
      ship('s2', 'c2', '9222222', 'LNG carrier', { active: false, certNo: '200001', certDate: '2020-06-01' }),
      ship('s3', 'c1', '9734512', 'oil tanker'), // already in the sample register
    ],
  },
  inland: { companies: [company('i1', 'Barge BV')], ships: [ship('v1', 'i1', '2399999', 'mts.', { level: 'Silver', certNo: '2025001', certDate: '2025-01-10', certExpiry: '2028-01-10' }), ship('v2', 'i1', '4899999', 'dbk.'), ship('v3', 'i1', '6099999', 'rvb.')] },
  shipWaste: {
    criteria: [{ n: 1, code: 'W1', text: 'Segregation', annex: 'Annex V', mandatory: true }, { n: 2, code: 'W2', text: 'Other', annex: 'Annex I', mandatory: false }],
    ships: [{ imo: '9111111', name: 'Ship s1', type: 'oil tanker', company: 'Same Name', companyId: 'c1', issued: '2025-01-01', validUntil: '2028-01-01', criteria: ['Y', 'N'] }],
  },
};

describe('register import', () => {
  let a: TestApp; let token: string;
  beforeAll(async () => {
    a = await createTestApp();
    const id = newUserId();
    await a.addStaff({ userId: id, name: 'Reg Ister', roles: ['cert-manager'], schemes: ['sea', 'inland'] });
    token = await a.token(id);
  }, 90_000);
  afterAll(() => a?.close());
  const get = (path: string) => request(a.app.getHttpServer()).get(`/v1${path}`).set('Authorization', `Bearer ${token}`);

  it('imports companies, ships, contacts and certificates, and reports what needs a look', async () => {
    const r = await importRegister(a.t.prisma, files, new Date('2026-12-16'));
    expect(r.added).toEqual({ companies: 3, companyContacts: 3, ships: 5, shipContacts: 1, certificates: 2, shipTypes: 2, shipWasteCriteria: 2, shipWasteVerifications: 1 });
    expect(Object.fromEntries(r.check.map((c) => [c.what.split(' (')[0], c.refs]))).toEqual({
      'Company contact with an unusable email address': ['c1'],
      'Ship number already in the database under another record': ['9734512'],
      'Certificate older than three years with no expiry date in the source': ['200001'],
    });
  });

  it('shows them through the API', async () => {
    const companies = (await get('/sea/companies').expect(200)).body.filter((c: { name: string }) => c.name === 'Same Name');
    expect(companies.map((c: { state: string }) => c.state).sort()).toEqual(['active', 'withdrawn']);
    const c1 = companies.find((c: { state: string }) => c.state === 'active');
    expect(c1.contacts.map((c: { name: string; email: string; phone: string | null }) => [c.name, c.email, c.phone])).toEqual([['A, B', 'info@same.example', '1, 2'], ['C', '', null], ['D', '', null]]);
    const ships = (await get('/sea/vessels').expect(200)).body as { ref: string; active: boolean; owner: string | null }[];
    expect(ships.find((s) => s.ref === '9111111')).toMatchObject({ active: true, owner: 'Owner KS', shipType: { code: 'oil' } });
    expect(ships.find((s) => s.ref === '9222222')).toMatchObject({ active: false });
    const inland = (await get('/inland/vessels').expect(200)).body as { ref: string; shipType: { code: string } }[];
    expect(inland.filter((s) => s.ref.endsWith('99999')).map((s) => [s.ref, s.shipType.code]).sort()).toEqual([['02399999', 'tanker'], ['04899999', 'dbk'], ['06099999', 'rvb']]);
    expect((await get('/inland/ship-types').expect(200)).body).toContainEqual({ code: 'dbk', name: 'Push barge', note: expect.stringContaining('dbk.') });
    const certs = (await get('/sea/certificates').expect(200)).body.certificates as { number: string; expires: string }[];
    expect(certs.find((c) => c.number === '250001')).toMatchObject({ issued: '2025-06-01', expires: '2028-05-31', events: [{ kind: 'Issued', note: expect.stringContaining('calculated') }] });
    const waste = (await get('/sea/ship-waste').expect(200)).body;
    expect(waste.criteria).toHaveLength(2);
    expect(waste.ships).toEqual([expect.objectContaining({ imo: '9111111', company: 'Same Name', companyId: c1.id, met: [1] })]);
    await get('/inland/ship-waste').expect(404);
  });

  it('keeps what staff changed when it runs again', async () => {
    await a.t.prisma.vessel.update({ where: { scheme_ref: { scheme: 'sea', ref: '9111111' } }, data: { name: 'Renamed' } });
    const r = await importRegister(a.t.prisma, files, new Date('2026-12-16'));
    expect(Object.values(r.added).every((n) => n === 0)).toBe(true);
    expect(r.alreadyThere).toBe(8);
    expect((await a.t.prisma.vessel.findUniqueOrThrow({ where: { scheme_ref: { scheme: 'sea', ref: '9111111' } } })).name).toBe('Renamed');
  });

  it('fills an empty flag and year built, never replaces one, and a dry run changes nothing', async () => {
    const ship1 = () => a.t.prisma.vessel.findUniqueOrThrow({ where: { scheme_ref: { scheme: 'sea', ref: '9111111' } } });
    await a.t.prisma.vessel.update({ where: { scheme_ref: { scheme: 'sea', ref: '9222222' } }, data: { flag: 'Malta' } });
    const update: RegisterFiles = {
      sea: { companies: [], ships: [], facts: [{ id: 's1', ref: '9111111', flag: 'Greece', built: 2010 }, { id: 's2', ref: '9222222', flag: 'Panama', built: 2005 }, { id: 'gone', ref: '9333333', flag: 'Greece', built: 2000 }] },
      inland: { companies: [], ships: [ship('v9', 'i1', '2388888', 'mts.', { level: 'Gold', platinum: ['Propulsion'], certNo: '2026082', certDate: '2026-08-04', certExpiry: '2029-08-04', flag: 'Belgium', built: 2026 })], facts: [{ id: 'v1', ref: '2399999', flag: 'Netherlands', built: null }] },
    };
    const logged = await a.t.prisma.auditLog.count();
    const dry = await importRegister(a.t.prisma, update, new Date('2026-12-22'), { dryRun: true });
    expect(dry.added).toMatchObject({ ships: 1, certificates: 1, flagsFilled: 2, yearsBuiltFilled: 2 });
    expect(await ship1()).toMatchObject({ flag: null, built: null });
    expect(await a.t.prisma.vessel.count({ where: { ref: '02388888' } })).toBe(0);
    expect(await a.t.prisma.auditLog.count()).toBe(logged);

    const real = await importRegister(a.t.prisma, update, new Date('2026-12-22'));
    expect(real).toEqual(dry);
    expect(real.check).toEqual([{ what: expect.stringContaining('not in the database'), refs: ['9333333'] }]);
    expect(await ship1()).toMatchObject({ flag: 'Greece', built: 2010 });
    expect(await a.t.prisma.vessel.findUniqueOrThrow({ where: { scheme_ref: { scheme: 'sea', ref: '9222222' } } })).toMatchObject({ flag: 'Malta', built: 2005 });
    expect(await a.t.prisma.vessel.findUniqueOrThrow({ where: { scheme_ref: { scheme: 'inland', ref: '02388888' } }, include: { certificates: true, company: true } }))
      .toMatchObject({ flag: 'Belgium', built: 2026, company: { name: 'Barge BV' }, certificates: [{ number: '2026082', level: 'Gold', platinum: ['Propulsion'] }] });

    expect((await importRegister(a.t.prisma, update, new Date('2026-12-22'))).added).toMatchObject({ ships: 0, certificates: 0, flagsFilled: 0, yearsBuiltFilled: 0 });
  });

  it('imports the Access history once, links it by ship number, and links ships that are added later', async () => {
    const audit = (id: string, over: object) => ({
      id, scheme: 'sea' as const, scope: 'ship' as const, kind: 'Annual 1', kindNote: null, company: null, companyName: null, shipName: 'Ship', shipRef: null, startedOn: '2015-03-16', finishedOn: '2015-03-17',
      auditor: 'A', secondAuditor: null, port: 'Antwerp', country: 'Belgium', decision: null, points: null, completed: true, reportOn: null, reportSentOn: null, verifiedOn: null, verifiedBy: null, certificateSentOn: null, note: null, source: null, ...over,
    });
    const finding = (id: string, auditId: string | null) => ({ id, scheme: 'sea' as const, audit: auditId, kind: 'NC', itemNumber: null, item: null, text: 'Text', rootCause: null, correctiveAction: null, auditee: null, timeLimit: null, actionReceivedOn: null, actionApprovedOn: null, verifiedOn: null, closed: false, closedOn: null, remarks: null, source: { ca_received: '0208-11-21' } });
    const history: RegisterFiles['history'] = {
      audits: [audit('survey-1', { shipRef: '9111111' }), audit('survey-2', { shipRef: '9444444' }), audit('office-1', { scope: 'office', company: 'c1', companyName: 'Same Name', shipName: null })],
      findings: [finding('finding-1', 'survey-1'), finding('finding-2', null)],
      incidents: [{ id: 'incident-1', scheme: 'sea', shipName: 'Ship', shipRef: '9111111', happenedOn: '2010-01-02', summary: 'S', details: null, severity: 'low', rootCause: null, responsible: null, reportedBy: null, reportedOn: null, followUp: null, closed: true, closedOn: null, closedNote: null, source: null }],
    };
    const dry = await importRegister(a.t.prisma, { history }, new Date('2026-12-22'), { dryRun: true });
    expect(await a.t.prisma.pastAudit.count()).toBe(0);
    const real = await importRegister(a.t.prisma, { history }, new Date('2026-12-22'));
    expect(real).toEqual(dry);
    expect(real.added).toEqual({ pastSurveys: 2, pastOfficeAudits: 1, pastFindings: 2, incidents: 1, pastApplications: 0, auditsLinkedToShips: 1, incidentsLinkedToShips: 1, applicationsLinkedToShips: 0 });
    expect(real.check).toEqual([{ what: expect.stringContaining('without a link'), refs: ['finding-2'] }]);
    const one = () => a.t.prisma.pastAudit.findMany({ orderBy: { externalRef: 'asc' }, include: { vessel: true, company: true, findings: true } });
    expect((await one()).map((x) => [x.externalRef, x.vessel?.ref ?? null, x.company?.externalRef ?? null, x.findings.length])).toEqual([['office-1', null, 'c1', 0], ['survey-1', '9111111', null, 1], ['survey-2', null, null, 0]]);
    expect((await one())[1].finishedOn?.toISOString().slice(0, 10)).toBe('2015-03-17');

    const later = await importRegister(a.t.prisma, { sea: { companies: [], ships: [ship('s4', 'c1', '9444444', 'oil tanker')] }, history }, new Date('2026-12-22'));
    expect(later.added).toMatchObject({ ships: 1, pastSurveys: 0, pastFindings: 0, incidents: 0, auditsLinkedToShips: 1 });
    expect((await one())[2].vessel?.ref).toBe('9444444');
  });

  it('imports the old applications once, on their own, and links them by ship number', async () => {
    const application = (id: string, over: object) => ({
      id, scheme: 'sea' as const, kind: 'initial', gaCode: '2004001', company: 'c1', companyName: 'Same Name', shipName: 'Ship', shipRef: null, preliminaryOn: null, appliedOn: '2004-05-06', documentsReceivedOn: null,
      documentsCheckedOn: '2004-06-07', documentsCheckedBy: 'KZ', documentsChecked: true, invoiceOn: null, invoiceNumber: '04.001', certifiedOn: null, remark: 'Remark', source: { doc_received_date: '0202-09-17' }, ...over,
    });
    const history: RegisterFiles['history'] = { applications: [application('application-1-initial', { shipRef: '9111111' }), application('application-2-initial', { shipRef: '9999999', company: 'gone' })] };
    const counts = async () => [await a.t.prisma.pastAudit.count(), await a.t.prisma.application.count()];
    const before = await counts();
    const dry = await importRegister(a.t.prisma, { history }, new Date('2026-12-23'), { dryRun: true });
    expect(await a.t.prisma.pastApplication.count()).toBe(0);
    const real = await importRegister(a.t.prisma, { history }, new Date('2026-12-23'));
    expect(real).toEqual(dry);
    expect(real.added).toMatchObject({ pastApplications: 2, applicationsLinkedToShips: 1, pastSurveys: 0, pastFindings: 0, incidents: 0 });
    const rows = await a.t.prisma.pastApplication.findMany({ orderBy: { externalRef: 'asc' }, include: { vessel: true, company: true } });
    expect(rows.map((x) => [x.vessel?.ref ?? null, x.company?.externalRef ?? null, x.appliedOn?.toISOString().slice(0, 10)])).toEqual([['9111111', 'c1', '2004-05-06'], [null, null, '2004-05-06']]);
    const again = await importRegister(a.t.prisma, { history }, new Date('2026-12-23'));
    expect(again.added).toMatchObject({ pastApplications: 0, applicationsLinkedToShips: 0 });
    expect(again.alreadyThere).toBe(2);
    expect(await counts()).toEqual(before);
  });

  it('needs a sign-in to read', async () => { await request(a.app.getHttpServer()).get('/v1/sea/ship-waste').expect(401); });

  it('keeps one main contact', () => {
    expect(tidyContacts([person('A', 'a@x.org', true), person('B', 'b@x.org', true)], () => undefined).map((c) => c.main)).toEqual([true, false]);
  });
});

describe('AWS settings', () => {
  it('puts the database address together from separate settings', () => {
    expect(databaseUrl({ DB_HOST: 'db.internal', DB_USER: 'gaf', DB_PASSWORD: 'a/b@c' })).toBe('postgresql://gaf:a%2Fb%40c@db.internal:5432/gaf?sslmode=require');
    expect(databaseUrl({ DATABASE_URL: 'postgresql://x', DB_HOST: 'db.internal' })).toBe('postgresql://x');
    expect(() => databaseUrl({ DB_HOST: 'db.internal' })).toThrow('DB_PASSWORD');
  });
  it('treats a secret nobody filled in as missing, and needs a bucket for s3', () => {
    expect(validateEnv({ SUPABASE_SERVICE_ROLE_KEY: 'not-set' }).SUPABASE_SERVICE_ROLE_KEY).toBeUndefined();
    expect(() => validateEnv({ FILE_STORE: 's3' })).toThrow('FILES_BUCKET');
  });
  it('stores files in S3 without overwriting, and tells a missing file from an error', async () => {
    const key = 'documents/00000000-0000-4000-8000-000000000000';
    const sent: { input: Record<string, unknown> }[] = [];
    let fail: Error | undefined;
    const s3 = { send: async (c: { input: Record<string, unknown> }) => { sent.push(c); if (fail) throw fail; return { Body: { transformToByteArray: async () => new Uint8Array([1, 2]) } }; } };
    const store = new S3Store('bucket', s3 as never);
    await store.put(key, Buffer.from([1]));
    expect(sent[0].input).toMatchObject({ Bucket: 'bucket', Key: key, IfNoneMatch: '*' });
    expect(await store.get(key)).toEqual(Buffer.from([1, 2]));
    fail = new NoSuchKey({ message: 'x', $metadata: {} });
    expect(await store.get(key)).toBeNull();
    fail = new Error('AccessDenied');
    await expect(store.get(key)).rejects.toThrow('AccessDenied');
  });
});
