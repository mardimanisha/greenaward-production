import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from './support/app';

/** The only data that leaves the API without a sign-in (the role preview). A new field must be added here on purpose. */
describe('public register', { timeout: 120_000 }, () => {
  let a: TestApp;
  const get = (path: string) => request(a.app.getHttpServer()).get(`/v1/public/${path}`);

  beforeAll(async () => {
    a = await createTestApp();
    const p = a.t.prisma;
    const type = await p.shipType.findFirstOrThrow({ where: { scheme: 'inland' } });
    const details = { address: 'Kade 1', invoiceEmail: 'invoice@x.example', vat: 'NL000B01', phone: '+31 10 000', email: 'office@x.example' };
    const co = await p.company.create({ data: { scheme: 'inland', name: 'Public Test Barging B.V.', country: 'Netherlands', ...details } });
    const person = await p.company.create({ data: { scheme: 'inland', name: 'Jansen', country: 'Netherlands' } });
    await p.company.create({ data: { scheme: 'inland', name: 'SECRET Gone B.V.', state: 'withdrawn' } });
    await p.clientContact.create({ data: { scheme: 'inland', companyId: co.id, name: 'Petra Pieters', email: 'petra@x.example', phone: '+31 6 000' } });
    const ship = await p.vessel.create({ data: { scheme: 'inland', name: 'Public Ship', ref: '02399991', shipTypeId: type.id, companyId: co.id, owner: 'Owner Holding', homePort: 'Rotterdam', details: { note: 'SECRET detail' } } });
    await p.vessel.create({ data: { scheme: 'inland', name: 'Family Ship', ref: '02399992', shipTypeId: type.id, companyId: person.id } });
    await p.vessel.create({ data: { scheme: 'inland', name: 'SECRET Left', ref: '02399993', shipTypeId: type.id, companyId: co.id, active: false } });
    await p.vesselContact.create({ data: { scheme: 'inland', vesselId: ship.id, name: 'Kees Kapitein', email: 'master@x.example' } });
    const cert = { scheme: 'inland' as const, scope: 'ship' as const, companyId: co.id, vesselId: ship.id, level: 'Gold', issuedOn: new Date('2025-01-10'), expiresOn: new Date('2028-01-09') };
    await p.certificate.create({ data: { ...cert, number: 'PUB-1', extendedTo: new Date('2028-03-01') } });
    await p.certificate.create({ data: { ...cert, number: 'SECRET-2', withdrawnAt: new Date(), withdrawnNote: 'SECRET reason' } });
  }, 150_000);
  afterAll(() => a?.close());

  it('gives exactly the agreed fields, without signing in', async () => {
    const { body } = await get('inland/register').expect(200);
    expect(Object.keys(body).sort()).toEqual(['certificates', 'companies', 'ships']);
    for (const c of body.companies) expect(Object.keys(c).sort()).toEqual(['address', 'contacts', 'country', 'email', 'id', 'imoNumber', 'invoiceAddress', 'invoiceEmail', 'moreEmails', 'moreInvoiceEmails', 'name', 'phone', 'postalAddress', 'registration', 'ships', 'vat', 'website']);
    for (const s of body.ships) expect(Object.keys(s).sort()).toEqual(['built', 'company', 'companyId', 'contacts', 'flag', 'homePort', 'id', 'invoiceEmails', 'name', 'owner', 'ref', 'type']);
    for (const c of body.certificates) expect(Object.keys(c).sort()).toEqual(['company', 'expires', 'issued', 'kind', 'level', 'number', 'ship']);
    for (const p of [...body.companies, ...body.ships].flatMap((x: { contacts: object[] }) => x.contacts)) expect(Object.keys(p).sort()).toEqual(['email', 'id', 'main', 'name', 'phone', 'role']);
    expect(body.companies).toContainEqual(expect.objectContaining({
      name: 'Public Test Barging B.V.', country: 'Netherlands', ships: 1, address: 'Kade 1', email: 'office@x.example', phone: '+31 10 000',
      contacts: [expect.objectContaining({ name: 'Petra Pieters', email: 'petra@x.example', phone: '+31 6 000' })],
    }));
    expect(body.ships).toContainEqual(expect.objectContaining({ name: 'Public Ship', owner: 'Owner Holding', contacts: [expect.objectContaining({ name: 'Kees Kapitein', email: 'master@x.example' })] }));
    expect(body.ships).toContainEqual(expect.objectContaining({ name: 'Family Ship', company: 'Jansen' }));
    expect(body.certificates).toContainEqual({ number: 'PUB-1', kind: 'Ship', ship: 'Public Ship', company: 'Public Test Barging B.V.', level: 'Gold', issued: '2025-01-10', expires: '2028-03-01' });
  });

  it('never holds notes, ship details, withdrawn records or ships and companies that left', async () => {
    expect((await get('inland/register').expect(200)).text).not.toMatch(/secret/i);
  });

  it('knows only the two workspaces, and cannot be written to', async () => {
    await get('other/register').expect(404);
    await request(a.app.getHttpServer()).post('/v1/public/sea/register').send({}).expect(404);
    await request(a.app.getHttpServer()).get('/v1/sea/companies').expect(401);
  });
});
