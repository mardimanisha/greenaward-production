import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { publicCompanyName } from '../src/modules/register/public-register';
import { createTestApp, type TestApp } from './support/app';

/** The only data that leaves the API without a sign-in. A new field must be added here on purpose. */
describe('public register', { timeout: 120_000 }, () => {
  let a: TestApp;
  const get = (path: string) => request(a.app.getHttpServer()).get(`/v1/public/${path}`);

  beforeAll(async () => {
    a = await createTestApp();
    const p = a.t.prisma;
    const type = await p.shipType.findFirstOrThrow({ where: { scheme: 'inland' } });
    const secret = {
      address: 'SECRET street', postalAddress: 'SECRET post', invoiceAddress: 'SECRET invoice', invoiceEmail: 'secret-invoice@x.example', vat: 'SECRET-VAT',
      registration: 'SECRET-KVK', website: 'secret.example', phone: 'SECRET-PHONE', email: 'secret@x.example',
    };
    const co = await p.company.create({ data: { scheme: 'inland', name: 'Public Test Barging B.V.', country: 'Netherlands', ...secret } });
    const person = await p.company.create({ data: { scheme: 'inland', name: 'SECRET Jansen', country: 'Netherlands', ...secret } });
    await p.company.create({ data: { scheme: 'inland', name: 'SECRET Gone B.V.', state: 'withdrawn' } });
    await p.clientContact.create({ data: { scheme: 'inland', companyId: co.id, name: 'SECRET Person', email: 'secret-p@x.example', phone: 'SECRET' } });
    const ship = await p.vessel.create({ data: { scheme: 'inland', name: 'Public Ship', ref: '02399991', shipTypeId: type.id, companyId: co.id, owner: 'SECRET Owner', homePort: 'Rotterdam', details: { note: 'SECRET detail' } } });
    await p.vessel.create({ data: { scheme: 'inland', name: 'Family Ship', ref: '02399992', shipTypeId: type.id, companyId: person.id } });
    await p.vessel.create({ data: { scheme: 'inland', name: 'SECRET Left', ref: '02399993', shipTypeId: type.id, companyId: co.id, active: false } });
    await p.vesselContact.create({ data: { scheme: 'inland', vesselId: ship.id, name: 'SECRET Master', email: 'secret-m@x.example' } });
    const cert = { scheme: 'inland' as const, scope: 'ship' as const, companyId: co.id, vesselId: ship.id, level: 'Gold', issuedOn: new Date('2025-01-10'), expiresOn: new Date('2028-01-09') };
    await p.certificate.create({ data: { ...cert, number: 'PUB-1', extendedTo: new Date('2028-03-01') } });
    await p.certificate.create({ data: { ...cert, number: 'SECRET-2', withdrawnAt: new Date(), withdrawnNote: 'SECRET reason' } });
  }, 150_000);
  afterAll(() => a?.close());

  it('gives exactly the agreed fields, without signing in', async () => {
    const { body } = await get('inland/register').expect(200);
    expect(Object.keys(body).sort()).toEqual(['certificates', 'companies', 'ships']);
    for (const c of body.companies) expect(Object.keys(c).sort()).toEqual(['country', 'id', 'name', 'ships']);
    for (const s of body.ships) expect(Object.keys(s).sort()).toEqual(['built', 'company', 'companyId', 'flag', 'homePort', 'id', 'name', 'ref', 'type']);
    for (const c of body.certificates) expect(Object.keys(c).sort()).toEqual(['company', 'expires', 'issued', 'kind', 'level', 'number', 'ship']);
    expect(body.companies).toContainEqual(expect.objectContaining({ name: 'Public Test Barging B.V.', country: 'Netherlands', ships: 1 }));
    expect(body.ships).toContainEqual(expect.objectContaining({ name: 'Family Ship', company: 'Private owner' }));
    expect(body.certificates).toContainEqual({ number: 'PUB-1', kind: 'Ship', ship: 'Public Ship', company: 'Public Test Barging B.V.', level: 'Gold', issued: '2025-01-10', expires: '2028-03-01' });
  });

  it('never holds contacts, addresses, owners, people\'s names or withdrawn records', async () => {
    expect((await get('inland/register').expect(200)).text).not.toMatch(/secret|@/i);
  });

  it('knows only the two workspaces, and cannot be written to', async () => {
    await get('other/register').expect(404);
    await request(a.app.getHttpServer()).post('/v1/public/sea/register').send({}).expect(404);
    await request(a.app.getHttpServer()).get('/v1/sea/companies').expect(401);
  });

  it('shows an inland company name only when it is a limited company', () => {
    for (const n of ['Delta Barging B.V.', 'Rhein GmbH', 'Schiff S.à.r.l.', 'Vos NV', 'Mati A.G.', 'Cruises SA']) expect(publicCompanyName('inland', n)).toBe(n);
    for (const n of ['Jansen - de Vries', 'V.O.F. Jansen', 'Scheepvaartbedrijf J. Jansen', 'Jan Schmidt Binnenschifffahrt e.K.', 'Maatschap Dirk', 'C. van der Berg', 'Jansen C.V.']) expect(publicCompanyName('inland', n)).toBe('Private owner');
    expect(publicCompanyName('sea', 'Gearbulk Norway AS')).toBe('Gearbulk Norway AS');
  });
});
