import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, newUserId, type TestApp } from './support/app';

const RESEARCH = newUserId(), MANAGER = newUserId(), BUSINESS = newUserId(), INLAND = newUserId();
const YEAR = Number(new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Amsterdam' }).slice(0, 4));
const on = `${YEAR - 1}-06-10`;

describe('yearly GHG labels', { timeout: 90_000 }, () => {
  let a: TestApp, vesselId: string, inlandId: string, certId: string;
  const as = async (u: string) => `Bearer ${await a.token(u)}`;
  const act = async (body: object, who = RESEARCH, year = YEAR, id = vesselId) => request(a.app.getHttpServer()).post(`/v1/vessels/${id}/ghg/${year}`).set('Authorization', await as(who)).send(body);
  const list = async (who = RESEARCH) => request(a.app.getHttpServer()).get('/v1/sea/ghg').set('Authorization', await as(who));
  const onCert = async () => (await a.t.prisma.certificate.findUniqueOrThrow({ where: { id: certId } })).ghgLabel;

  beforeAll(async () => {
    a = await createTestApp();
    await a.addStaff({ userId: RESEARCH, name: 'Iris de Wit', roles: ['research'], schemes: ['sea'] });
    await a.addStaff({ userId: MANAGER, name: 'Eva Jansen', roles: ['cert-manager'], schemes: ['sea'] });
    await a.addStaff({ userId: BUSINESS, name: 'Bo Vos', roles: ['business'], schemes: ['sea'] });
    await a.addStaff({ userId: INLAND, name: 'Femke de Graaf', roles: ['cert-manager'], schemes: ['inland'] });
    const p = a.t.prisma;
    const make = async (scheme: 'sea' | 'inland', ref: string) => {
      const type = await p.shipType.findFirstOrThrow({ where: { scheme } });
      const company = await p.company.create({ data: { scheme, name: `GHG Lines ${scheme}` } });
      return p.vessel.create({ data: { scheme, name: `GHG ${scheme}`, ref, shipTypeId: type.id, companyId: company.id } });
    };
    const v = await make('sea', '9434563');
    vesselId = v.id; inlandId = (await make('inland', '02399993')).id;
    certId = (await p.certificate.create({ data: { scheme: 'sea', number: 'GA-S-TEST-1', scope: 'ship', companyId: v.companyId, vesselId, issuedOn: new Date(`${YEAR}-01-01`), expiresOn: new Date(`${YEAR + 3}-01-01`) } })).id;
  }, 120_000);
  afterAll(() => a?.close());

  it('is only for the staff who follow up the label, on Seagoing ships', async () => {
    expect((await list(BUSINESS)).status).toBe(403);
    expect((await act({ kind: 'request', on, version: 0 }, BUSINESS)).status).toBe(403);
    expect((await act({ kind: 'request', on, version: 0 }, INLAND)).status).toBe(404);
    expect((await act({ kind: 'request', on, version: 0 }, INLAND, YEAR, inlandId)).status).toBe(400);
    expect((await act({ kind: 'request', on, version: 0 }, RESEARCH, YEAR + 1)).status).toBe(400);
    expect((await list()).body).toEqual({ level2From: 50, records: [] });
  });

  it('stores data and steps, and puts the decided label on the certificate', async () => {
    expect((await act({ kind: 'request', on, version: 0 })).status).toBe(201);
    expect((await act({ kind: 'request', on, version: 0 })).status).toBe(409); // made on an old version
    const data = { engine: 'Dual fuel LNG', methane: 'Yes', fuels: { dogo: 2000.125, lpgPropane: 300, lng: 5000 }, method: 'Flow meters', from: `${YEAR - 1}-01-01`, to: `${YEAR - 1}-12-31`, cii: 3.125 };
    expect((await act({ kind: 'data', version: 1, data: { ...data, fuels: { lng: -1 } } })).status).toBe(400);
    expect((await act({ kind: 'data', version: 1, data: { ...data, surprise: 1 } })).status).toBe(400);
    expect((await act({ kind: 'data', version: 1, data })).body.record).toMatchObject({ ...data, version: 2, updatedBy: 'Iris de Wit' });
    expect((await act({ kind: 'assess', version: 2, label: 'CO2 Level 1' })).status).toBe(400); // differs without a reason
    const res = await act({ kind: 'assess', version: 2, label: 'CO2 Level 2; CH4' });
    expect(res.body).toMatchObject({ record: { label: 'CO2 Level 2; CH4', suggested: 'CO2 Level 2; CH4' }, certificate: { id: certId, ghgLabel: 'CO2 Level 2; CH4' } });
    expect(await onCert()).toBe('CO2 Level 2; CH4');
    expect((await act({ kind: 'publish', on, version: 3 })).status).toBe(400);
    await act({ kind: 'inform', on, version: 3 });
    await act({ kind: 'consent', answer: 'Yes', on, version: 4 });
    expect((await act({ kind: 'publish', on, version: 5 }, MANAGER)).status).toBe(201);
    expect((await list()).body.records).toEqual([expect.objectContaining({ vesselId, year: YEAR, ...data, consent: 'Yes', publishedOn: on, version: 6, updatedBy: 'Eva Jansen' })]);
    expect(await a.t.prisma.auditLog.count({ where: { entityId: vesselId, action: { startsWith: 'ghg.' } } })).toBe(6);
  });

  it('leaves the certificate alone when an earlier year is filled in', async () => {
    const res = await act({ kind: 'assess', version: 0, label: 'CH4', reason: 'From the Excel list' }, RESEARCH, YEAR - 1);
    expect(res.body).toMatchObject({ record: { label: 'CH4' }, certificate: null });
    expect(await onCert()).toBe('CO2 Level 2; CH4');
  });

  it('uses the Level 2 limit that is set', async () => {
    const set = async (who: string, level2From: number) => request(a.app.getHttpServer()).put('/v1/sea/ghg/settings').set('Authorization', await as(who)).send({ level2From });
    expect((await set(BUSINESS, 60)).status).toBe(403);
    expect((await set(RESEARCH, 0)).status).toBe(400);
    expect((await set(RESEARCH, 80)).body).toEqual({ level2From: 80 });
    await act({ kind: 'reopen', version: 6 });
    expect((await act({ kind: 'assess', version: 7, label: 'CO2 Level 1; CH4' })).body.record).toMatchObject({ level2From: 80 });
    expect(await onCert()).toBe('CO2 Level 1; CH4');
  });

  it('gives a renewed certificate the label the ship has', async () => {
    const p = a.t.prisma;
    await p.certificate.update({ where: { id: certId }, data: { withdrawnAt: new Date() } });
    const at = await p.auditType.findFirstOrThrow({ where: { scheme: 'sea', scope: 'ship' } }), cl = await p.checklist.findFirstOrThrow({ where: { scheme: 'sea' } });
    const audit = await p.audit.create({ data: { scheme: 'sea', vesselId, auditTypeId: at.id, checklistId: cl.id, plannedDate: new Date(), ref: 'AUD-S-9200', status: 'Approved' } });
    const res = await request(a.app.getHttpServer()).post('/v1/sea/certificates').set('Authorization', await as(MANAGER)).send({ scope: 'ship', vesselId, auditId: audit.id });
    expect(res.body.ghgLabel).toBe('CO2 Level 1; CH4');
  });
});
