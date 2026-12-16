import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedDatabase } from '../src/database/seed';
import { createTestDatabase, loadChecklistData, type TestDatabase } from './support/database';

describe('client records: schema, seed and rules', () => {
  let t: TestDatabase;
  beforeAll(async () => {
    t = await createTestDatabase();
    await seedDatabase(t.prisma, await loadChecklistData());
  }, 60_000);
  afterAll(() => t?.close());

  const company = (scheme: 'sea' | 'inland', name: string) => t.prisma.company.findFirstOrThrow({ where: { scheme, name } });
  const vessel = (name: string) => t.prisma.vessel.findFirstOrThrow({ where: { name } });

  it('seeds one sample client per workspace', async () => {
    const sea = await t.prisma.company.findFirstOrThrow({
      where: { scheme: 'sea', name: 'Meridian Gas Carriers' },
      include: { contacts: true, applications: { include: { steps: true } }, certificates: true, invoices: true },
    });
    expect(sea.vat).toBe('EL099123456');
    expect(sea.contacts).toHaveLength(3);
    expect(sea.contacts.filter((c) => c.main).map((c) => c.name)).toEqual(['Sanne Visser']);
    expect(sea.applications.map((a) => a.ref).sort()).toEqual(['APP-S-0951', 'APP-S-1043']);
    expect(sea.applications.find((a) => a.ref === 'APP-S-1043')?.steps).toHaveLength(2);
    expect(sea.certificates.find((c) => c.scope === 'office')?.vesselId).toBeNull();
    expect(sea.invoices.find((i) => i.number === 'GA-2026-0811')?.status).toBe('Open');

    const inland = await t.prisma.company.findFirstOrThrow({ where: { scheme: 'inland', name: 'Van Dijk Binnenvaart' }, include: { contacts: true, certificates: true } });
    expect(inland.contacts).toHaveLength(2);
    expect(inland.certificates.map((c) => c.number)).toEqual(['GA-I-2024-0051']);
  });

  it('keeps a client record in its company’s workspace', async () => {
    const sea = await company('sea', 'Meridian Gas Carriers');
    const inlandVessel = await vessel('Rijnvaart 7');
    await expect(t.prisma.clientContact.create({ data: { scheme: 'inland', companyId: sea.id, name: 'Wrong Side', email: 'wrong@example.com' } }))
      .rejects.toThrow(/different workspaces/);
    await expect(t.prisma.application.create({
      data: { scheme: 'sea', ref: 'APP-S-9999', companyId: sea.id, vesselId: inlandVessel.id, programme: 'ship', answers: {}, form: [] },
    })).rejects.toThrow(/different workspaces/);
  });

  it('allows one main contact per company, with a lower-case email', async () => {
    const sea = await company('sea', 'Meridian Gas Carriers');
    await expect(t.prisma.clientContact.create({ data: { scheme: 'sea', companyId: sea.id, name: 'Second Main', email: 'second@example.com', main: true } })).rejects.toThrow();
    await expect(t.prisma.clientContact.create({ data: { scheme: 'sea', companyId: sea.id, name: 'Upper', email: 'Upper@Example.com' } })).rejects.toThrow();
    await expect(t.prisma.clientContact.create({ data: { scheme: 'sea', companyId: sea.id, name: 'No Sign-in', email: 'nosignin@example.com', access: 'Active' } })).rejects.toThrow();
  });

  it('lets one sign-in be a contact in both workspaces, but in one company per workspace', async () => {
    const userId = '6f1c2a5e-8d1b-4b7a-9c3e-2a1d5f7e9b01';
    const sea = await company('sea', 'Meridian Gas Carriers');
    const otherSea = await company('sea', 'Halvorsen Tankers AS');
    const inland = await company('inland', 'Van Dijk Binnenvaart');
    await t.prisma.clientContact.create({ data: { scheme: 'sea', companyId: sea.id, userId, name: 'Both Sides', email: 'both@example.com', access: 'Active' } });
    await t.prisma.clientContact.create({ data: { scheme: 'inland', companyId: inland.id, userId, name: 'Both Sides', email: 'both@example.com', access: 'Active' } });
    await expect(t.prisma.clientContact.create({ data: { scheme: 'sea', companyId: otherSea.id, userId, name: 'Both Sides', email: 'both@example.com' } })).rejects.toThrow();
  });

  it('checks certificates and invoices', async () => {
    const sea = await company('sea', 'Meridian Gas Carriers');
    const ship = await vessel('Pacific Lumen');
    const day = (s: string) => new Date(`${s}T00:00:00Z`);
    // office certificate with a vessel, ship certificate without one, expiry before issue
    await expect(t.prisma.certificate.create({ data: { scheme: 'sea', number: 'T-1', scope: 'office', companyId: sea.id, vesselId: ship.id, issuedOn: day('2026-01-01'), expiresOn: day('2029-01-01') } })).rejects.toThrow();
    await expect(t.prisma.certificate.create({ data: { scheme: 'sea', number: 'T-2', scope: 'ship', companyId: sea.id, issuedOn: day('2026-01-01'), expiresOn: day('2029-01-01') } })).rejects.toThrow();
    await expect(t.prisma.certificate.create({ data: { scheme: 'sea', number: 'T-3', scope: 'ship', companyId: sea.id, vesselId: ship.id, issuedOn: day('2026-01-01'), expiresOn: day('2025-01-01') } })).rejects.toThrow();
    // paid without a payment date, negative amount, due before issue
    const inv = { scheme: 'sea' as const, companyId: sea.id, description: 'Test', issuedOn: day('2026-01-01'), dueOn: day('2026-01-31') };
    await expect(t.prisma.invoice.create({ data: { ...inv, number: 'T-4', amount: 100, status: 'Paid' } })).rejects.toThrow();
    await expect(t.prisma.invoice.create({ data: { ...inv, number: 'T-5', amount: -1 } })).rejects.toThrow();
    await expect(t.prisma.invoice.create({ data: { ...inv, number: 'T-6', amount: 100, dueOn: day('2025-12-01') } })).rejects.toThrow();
    await expect(t.prisma.invoice.create({ data: { ...inv, number: 'T-7', amount: 100 } })).resolves.toMatchObject({ status: 'Open', currency: 'EUR' });
  });

  it('records a client’s finding response and audit date answer', async () => {
    const cols = await t.prisma.$queryRaw<{ column_name: string }[]>`
      SELECT column_name FROM information_schema.columns WHERE table_schema = 'gaf' AND table_name IN ('findings', 'audits')`;
    const names = cols.map((c) => c.column_name);
    for (const c of ['response', 'responded_at', 'closed_note', 'confirmation', 'requested_date', 'place', 'application_id']) expect(names).toContain(c);
  });
});
