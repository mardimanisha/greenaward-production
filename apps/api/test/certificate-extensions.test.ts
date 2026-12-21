import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { LogTransport } from '../src/mail/log.transport';
import { MAIL_TRANSPORT } from '../src/mail/mail.types';
import { createTestApp, newUserId, type TestApp } from './support/app';

const MANAGER = newUserId(), OFFICER = newUserId(), FINANCE = newUserId(), RESEARCH = newUserId(), INLAND_FINANCE = newUserId();
const plus = (days: number) => new Date(Date.parse(new Date().toISOString().slice(0, 10)) + days * 864e5).toISOString().slice(0, 10);
const day = (s: string) => new Date(`${s}T00:00:00Z`);

describe('certificate extensions', { timeout: 90_000 }, () => {
  let a: TestApp;
  let certId: string, officeId: string, eventId: string;
  const post = async (who: string, path: string, body: object = {}) =>
    request(a.app.getHttpServer()).post(`/v1/${path}`).set('Authorization', `Bearer ${await a.token(who)}`).send(body);
  const get = async (who: string, path: string) => request(a.app.getHttpServer()).get(`/v1/${path}`).set('Authorization', `Bearer ${await a.token(who)}`);
  const mails = (kind: string) => a.app.get<LogTransport>(MAIL_TRANSPORT).sent.filter((m) => m.kind === kind);
  const extension = (until: string, note = 'Survey waits for the next port call') => ({ until, decidedOn: plus(-1), note });

  beforeAll(async () => {
    a = await createTestApp();
    await a.addStaff({ userId: MANAGER, name: 'Eva Jansen', roles: ['cert-manager'], schemes: ['sea'] });
    await a.addStaff({ userId: OFFICER, name: 'Daan Smit', roles: ['cert-officer'], schemes: ['sea'] });
    await a.addStaff({ userId: FINANCE, name: 'Fin Bakker', roles: ['finance'], schemes: ['sea'] });
    await a.addStaff({ userId: RESEARCH, name: 'Rik Boer', roles: ['research'], schemes: ['sea'] });
    await a.addStaff({ userId: INLAND_FINANCE, name: 'Ina Berg', roles: ['finance'], schemes: ['inland'] });
    const p = a.t.prisma;
    const type = await p.shipType.findFirstOrThrow({ where: { scheme: 'sea' } });
    const company = await p.company.create({ data: { scheme: 'sea', name: 'Extension Lines' } });
    const vessel = await p.vessel.create({ data: { scheme: 'sea', name: 'Later One', ref: '9234563', shipTypeId: type.id, companyId: company.id, flag: 'NL' } });
    await p.vesselContact.create({ data: { scheme: 'sea', vesselId: vessel.id, name: 'Master', email: 'master@later.example', main: true } });
    // Expired ten days ago: GAF also extends certificates after their expiry date.
    const base = { scheme: 'sea' as const, companyId: company.id, issuedOn: day(plus(-1100)), expiresOn: day(plus(-10)), reviewedOn: day(plus(-1100)), sentOn: day(plus(-1100)) };
    certId = (await p.certificate.create({ data: { ...base, number: 'GA-S-2023-9800', scope: 'ship', vesselId: vessel.id, level: 'Green Award' } })).id;
    officeId = (await p.certificate.create({ data: { ...base, number: 'GA-O-2023-9800', scope: 'office', level: 'Office certificate' } })).id;
  }, 120_000);
  afterAll(() => a?.close());

  it('needs the right to issue, a later date, a past decision and a reason', async () => {
    const path = `certificates/${certId}/extend`;
    expect((await post(RESEARCH, path, extension(plus(80)))).status).toBe(403);
    expect((await post(FINANCE, path, extension(plus(80)))).status).toBe(403);
    expect((await post(MANAGER, path, extension(plus(-10)))).status).toBe(400); // not later
    expect((await post(MANAGER, path, extension(plus(-2)))).status).toBe(400); // later, but past
    expect((await post(MANAGER, path, extension(plus(500)))).status).toBe(400); // more than a year
    expect((await post(MANAGER, path, { ...extension(plus(80)), decidedOn: plus(5) })).status).toBe(400);
    expect((await post(MANAGER, path, { ...extension(plus(80)), note: '' })).status).toBe(400);
  });

  it('makes a new version, keeps the original expiry date and emails Finance only', async () => {
    const res = await post(MANAGER, `certificates/${certId}/extend`, extension(plus(80)));
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ version: 2, expires: plus(-10), extendedTo: plus(80), reviewedOn: null, sentOn: null, emailedTo: ['fin.bakker@example.org'] });
    const e = res.body.events.at(-1);
    expect(e).toMatchObject({ kind: 'Extension', from: plus(-10), to: plus(80), decidedOn: plus(-1), date: plus(0), billing: { status: 'To check', invoice: null } });
    eventId = e.id;
    const mail = mails('certificate.extended').at(-1)!;
    expect(mail.subject).toContain('GA-S-2023-9800');
    for (const text of ['Later One', 'Extension Lines', plus(-10), plus(80), 'Survey waits for the next port call', '/sea/invoices/']) expect(mail.text).toContain(text);
    expect(await a.t.prisma.auditLog.count({ where: { entityId: certId, action: 'certificate.extend' } })).toBe(1);
  });

  it('sends the client the new version only after a review', async () => {
    expect((await post(MANAGER, `certificates/${certId}/send`)).status).toBe(409);
    await post(MANAGER, `certificates/${certId}/review`);
    expect((await post(MANAGER, `certificates/${certId}/send`)).body.emailedTo).toEqual(['master@later.example']);
    expect(mails('certificate.sent').at(-1)!.text).toContain(`Extended from | ${plus(-10)}`);
  });

  it('shows what Finance did only to people who may see invoices', async () => {
    const ext = async (who: string) => (await get(who, 'sea/certificates')).body.certificates.find((c: { id: string }) => c.id === certId).events.at(-1);
    expect((await ext(FINANCE)).billing).toMatchObject({ status: 'To check' });
    expect(await ext(RESEARCH)).not.toHaveProperty('billing');
  });

  it('is invoiced once, for the amount Finance gives, with VAT', async () => {
    const path = `certificate-extensions/${eventId}/invoice`;
    expect((await post(OFFICER, path, { net: 500 })).status).toBe(403);
    expect((await post(INLAND_FINANCE, path, { net: 500 })).status).toBe(404);
    expect((await post(FINANCE, path, { net: 0 })).status).toBe(400);
    const both = await Promise.all([post(FINANCE, path, { net: 500 }), post(FINANCE, path, { net: 500 })]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    const made = both.find((r) => r.status === 201)!.body;
    expect(made).toMatchObject({ status: 'Raised', net: 500, vat: 105, amount: 605, vessel: { name: 'Later One' }, description: `GA-S-2023-9800 · certificate extension from ${plus(-10)} to ${plus(80)}` });
    expect((await post(FINANCE, `certificate-extensions/${eventId}/no-charge`, { note: 'Too late' })).status).toBe(409);
    const list = (await get(FINANCE, 'sea/certificates')).body.certificates.find((c: { id: string }) => c.id === certId);
    expect(list.events.at(-1).billing).toMatchObject({ status: 'Invoiced', invoice: made.number });
    expect((await get(FINANCE, 'sea/invoices')).body.invoices.some((i: { id: string }) => i.id === made.id)).toBe(true);
  });

  it('can be marked as no charge with a reason, and invoiced after all', async () => {
    const res = await post(MANAGER, `certificates/${officeId}/extend`, extension(plus(60)));
    const id = res.body.events.at(-1).id;
    expect((await post(FINANCE, `certificate-extensions/${id}/no-charge`, {})).status).toBe(400);
    expect((await post(FINANCE, `certificate-extensions/${id}/no-charge`, { note: 'Agreed with management' })).status).toBe(201);
    expect((await post(FINANCE, `certificate-extensions/${id}/no-charge`, { note: 'Again' })).status).toBe(409);
    expect((await post(FINANCE, `certificate-extensions/${id}/invoice`, { net: 250.5 })).body).toMatchObject({ net: 250.5, vat: 0, vessel: null });
  });

  it('extends again from the extended date, but never a withdrawn or replaced certificate', async () => {
    const again = await post(MANAGER, `certificates/${certId}/extend`, extension(plus(120)));
    expect(again.body).toMatchObject({ version: 3, expires: plus(-10), extendedTo: plus(120) });
    expect(again.body.events.at(-1)).toMatchObject({ from: plus(80), to: plus(120), billing: { status: 'To check' } });
    await post(MANAGER, `certificates/${officeId}/revoke`, { date: plus(0), note: 'Office closed' });
    expect((await post(MANAGER, `certificates/${officeId}/extend`, extension(plus(90)))).status).toBe(409);
    const old = await a.t.prisma.certificate.findUniqueOrThrow({ where: { id: certId } });
    await a.t.prisma.certificate.create({ data: { scheme: 'sea', number: 'GA-S-2026-9801', scope: 'ship', companyId: old.companyId, vesselId: old.vesselId, issuedOn: day(plus(0)), expiresOn: day(plus(1000)) } });
    expect((await post(MANAGER, `certificates/${certId}/extend`, extension(plus(150)))).status).toBe(409);
  });
});
