import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LogTransport } from '../src/mail/log.transport';
import { MAIL_TRANSPORT } from '../src/mail/mail.types';
import { createTestApp, newUserId, type TestApp } from './support/app';

const MANAGER = newUserId();
const OFFICER = newUserId(); // cert-officer: views certificates, no results.view
const SUPER = newUserId(); // client: superintendent of Access One only
const MAIN = newUserId(); // client: the company's main contact, all vessels

const plus = (n: number) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + n); return new Date(`${d.toISOString().slice(0, 10)}T00:00:00Z`); };

/** Company-to-vessel access, and the certification record of a vessel. */
describe('company-to-vessel access and certification records', { timeout: 120_000 }, () => {
  let a: TestApp;
  let mail: LogTransport;
  const http = () => request(a.app.getHttpServer());
  const tok: Record<string, string> = {};
  const ids: Record<string, string> = {};
  const auth = (who: string) => `Bearer ${tok[who]}`;

  beforeAll(async () => {
    a = await createTestApp();
    mail = a.app.get(MAIL_TRANSPORT);
    const p = a.t.prisma;
    await a.addStaff({ userId: MANAGER, name: 'Eva Jansen', roles: ['cert-manager'], schemes: ['sea'] });
    await a.addStaff({ userId: OFFICER, name: 'Lars Holm', roles: ['cert-officer'], schemes: ['sea'] });
    const cell = await p.assignment.findFirstOrThrow({ where: { scheme: 'sea', checklistId: { not: null }, auditType: { scope: 'ship' } }, include: { auditType: true } });
    ids.auditType = cell.auditType.code;
    const company = await p.company.create({ data: { scheme: 'sea', name: 'Access Test Shipping' } });
    const other = await p.company.create({ data: { scheme: 'sea', name: 'Someone Else Shipping' } });
    const one = await p.vessel.create({ data: { scheme: 'sea', name: 'Access One', ref: '9300014', shipTypeId: cell.shipTypeId, companyId: company.id } });
    const two = await p.vessel.create({ data: { scheme: 'sea', name: 'Access Two', ref: '9300026', shipTypeId: cell.shipTypeId, companyId: company.id } });
    const foreign = await p.vessel.create({ data: { scheme: 'sea', name: 'Not Theirs', ref: '9300038', shipTypeId: cell.shipTypeId, companyId: other.id } });
    Object.assign(ids, { company: company.id, one: one.id, two: two.id, foreign: foreign.id });
    ids.main = (await p.clientContact.create({ data: { scheme: 'sea', companyId: company.id, name: 'Mia Main', email: 'mia@access.example', main: true, access: 'Active', userId: MAIN } })).id;
    ids.super = (await p.clientContact.create({ data: { scheme: 'sea', companyId: company.id, name: 'Sam Super', email: 'sam@access.example', access: 'Active', userId: SUPER } })).id;

    const base = { scheme: 'sea' as const, auditTypeId: cell.auditTypeId, checklistId: cell.checklistId! };
    ids.auditTwo = (await p.audit.create({ data: { ...base, vesselId: two.id, ref: 'AUD-S-9400', status: 'Planned', plannedDate: plus(30) } })).id;
    // Access One: an old certificate, withdrawn, and the current one, extended and due for renewal soon.
    const old = await p.certificate.create({ data: { scheme: 'sea', number: 'GA-S-2020-9401', scope: 'ship', companyId: company.id, vesselId: one.id, issuedOn: new Date('2020-01-10T00:00:00Z'), expiresOn: new Date('2023-01-10T00:00:00Z'), level: 'Green Award', withdrawnAt: new Date('2022-03-01T00:00:00Z'), withdrawnNote: 'Detention' } });
    await p.certificateEvent.create({ data: { certificateId: old.id, kind: 'Revoked', happenedOn: new Date('2022-03-01T00:00:00Z'), note: 'Detention' } });
    const cur = await p.certificate.create({ data: { scheme: 'sea', number: 'GA-S-2023-9402', scope: 'ship', companyId: company.id, vesselId: one.id, issuedOn: plus(-1000), expiresOn: plus(20), extendedTo: plus(60), nextSurveyOn: plus(10), level: 'Green Award', version: 2 } });
    await p.certificateEvent.create({ data: { certificateId: cur.id, kind: 'Extension', happenedOn: plus(-5), fromOn: plus(20), toOn: plus(60), note: 'Dry dock' } });
    ids.cert = cur.id;

    tok.manager = await a.token(MANAGER);
    tok.officer = await a.token(OFFICER);
    tok.super = await a.token(SUPER, { email: 'sam@access.example' });
    tok.main = await a.token(MAIN, { email: 'mia@access.example' });
  }, 150_000);
  afterAll(() => a?.close());

  describe('company-to-vessel access', () => {
    it('limits a company contact to some vessels, only from the company\'s own fleet', async () => {
      const url = `/v1/company-contacts/${ids.super}/vessels`;
      await http().put(url).set('Authorization', auth('officer')).send({ allVessels: false, vesselIds: [ids.two] }).expect(200); // cert officers manage the register too
      await http().put(url).set('Authorization', auth('manager')).send({ allVessels: false, vesselIds: [] }).expect(400);
      await http().put(url).set('Authorization', auth('manager')).send({ allVessels: false, vesselIds: [ids.foreign] }).expect(400);
      await http().put(`/v1/company-contacts/${ids.main}/vessels`).set('Authorization', auth('manager')).send({ allVessels: false, vesselIds: [ids.one] }).expect(400);
      const res = await http().put(url).set('Authorization', auth('manager')).send({ allVessels: false, vesselIds: [ids.one] }).expect(200);
      expect(res.body).toMatchObject({ allVessels: false, vesselIds: [ids.one] });
      const companies = await http().get('/v1/sea/companies').set('Authorization', auth('manager')).expect(200);
      const co = companies.body.find((c: { id: string }) => c.id === ids.company);
      expect(co.contacts.find((c: { id: string }) => c.id === ids.super)).toMatchObject({ allVessels: false, vesselIds: [ids.one] });
      expect(await a.t.prisma.auditLog.count({ where: { action: 'company.contact.vessels', entityId: ids.super } })).toBe(2);
    });

    it('shows a limited contact only its vessels in the portal, and the main contact all of them', async () => {
      const limited = await http().get('/v1/portal/sea').set('Authorization', auth('super')).expect(200);
      expect(limited.body.vessels.map((v: { name: string }) => v.name)).toEqual(['Access One']);
      expect(limited.body.audits).toEqual([]);
      expect(limited.body.certificates.map((c: { number: string }) => c.number).sort()).toEqual(['GA-S-2020-9401', 'GA-S-2023-9402']);
      const all = await http().get('/v1/portal/sea').set('Authorization', auth('main')).expect(200);
      expect(all.body.vessels.map((v: { name: string }) => v.name)).toEqual(['Access One', 'Access Two']);
      expect(all.body.audits.map((x: { ref: string }) => x.ref)).toEqual(['AUD-S-9400']);
    });

    it('refuses a limited contact actions on other vessels and on company details', async () => {
      await http().post(`/v1/portal/sea/audits/${ids.auditTwo}/confirm`).set('Authorization', auth('super')).expect(404);
      await http().post('/v1/portal/sea/contacts').set('Authorization', auth('super')).send({ name: 'New Person', email: 'new@access.example' }).expect(403);
      await http().patch('/v1/portal/sea/organisation').set('Authorization', auth('super')).send({ phone: '+31 10 000 0000' }).expect(403);
      await http().post(`/v1/portal/sea/audits/${ids.auditTwo}/confirm`).set('Authorization', auth('main')).expect((r) => expect(r.status).toBeLessThan(300));
    });

    it('emails a limited contact only about its own vessels', async () => {
      const r1 = await http().get(`/v1/vessels/${ids.two}/recipients`).set('Authorization', auth('manager')).expect(200);
      expect(r1.body.map((r: { email: string }) => r.email)).toEqual(['mia@access.example']);
      const r2 = await http().get(`/v1/vessels/${ids.one}/recipients`).set('Authorization', auth('manager')).expect(200);
      expect(r2.body.map((r: { email: string }) => r.email)).toEqual(['mia@access.example', 'sam@access.example']);
      const planned = await http().post('/v1/sea/audits').set('Authorization', auth('manager')).send({ vesselId: ids.two, auditType: ids.auditType, plannedDate: '2027-06-01' }).expect(201);
      expect(planned.body.emailedTo).toEqual(['mia@access.example']);
    });

    it('gives back all vessels, and the main contact always covers all', async () => {
      const res = await http().put(`/v1/company-contacts/${ids.super}/vessels`).set('Authorization', auth('manager')).send({ allVessels: true }).expect(200);
      expect(res.body).toMatchObject({ allVessels: true, vesselIds: [] });
      const all = await http().get('/v1/portal/sea').set('Authorization', auth('super')).expect(200);
      expect(all.body.vessels).toHaveLength(2);
    });
  });

  describe('certification records', () => {
    it('shows the current status, every certificate and its changes', async () => {
      const res = await http().get(`/v1/vessels/${ids.one}/certification`).set('Authorization', auth('officer')).expect(200);
      expect(res.body.status).toMatchObject({ label: 'Certified, renewal due', tone: 'warn' });
      expect(res.body.status.detail).toContain('GA-S-2023-9402');
      expect(res.body.current).toBe(ids.cert);
      expect(res.body.certificates.map((c: { number: string; status: string }) => [c.number, c.status])).toEqual([['GA-S-2023-9402', 'Expiring'], ['GA-S-2020-9401', 'Withdrawn']]);
      expect(res.body.certificates[0]).toMatchObject({ version: 2, validUntil: plus(60).toISOString().slice(0, 10), events: [expect.objectContaining({ kind: 'Extension', note: 'Dry dock' })] });
      const none = await http().get(`/v1/vessels/${ids.two}/certification`).set('Authorization', auth('officer')).expect(200);
      expect(none.body).toMatchObject({ status: { label: 'Not certified', tone: 'muted' }, current: null, certificates: [] });
    });

    it('exports the record and emails it to the vessel\'s contacts', async () => {
      const file = await http().get(`/v1/vessels/${ids.one}/certification/export`).set('Authorization', auth('officer')).expect(200);
      expect(file.headers['content-disposition']).toContain('certification-9300014-');
      expect(file.text).toContain('Detention');
      expect(file.text).toContain('Extension');
      const res = await http().post(`/v1/vessels/${ids.one}/certification/share`).set('Authorization', auth('officer')).send({ to: ['sam@access.example'] }).expect(200);
      expect(res.body.sentTo).toEqual(['sam@access.example']);
      const m = mail.sent[mail.sent.length - 1]!;
      expect(m).toMatchObject({ kind: 'report.record', subject: 'Green Award certification record: Access One' });
      expect(m.text).toContain('Certified, renewal due');
      expect(m.attachments?.[0]?.filename).toMatch(/^certification-9300014-.*\.csv$/);
    });
  });
});
