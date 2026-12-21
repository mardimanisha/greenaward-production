import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, newUserId, type TestApp } from './support/app';
import { withEnv } from './support/env';

const SANNE = newUserId(); // main contact, Meridian Gas Carriers (sea), invited by email
const JOOST = newUserId(); // Van Dijk Binnenvaart (inland), already Active
const OTHER = newUserId(); // Halvorsen Tankers AS (sea)
const STRANGER = newUserId(); // signed up, never invited
const STAFF = newUserId();
const NEWCO = newUserId(); // signed up on the portal for a new company, both workspaces
const COPYCAT = newUserId(); // signed up giving the name of a company already registered

/** What the portal's sign-up form saves with a Supabase account. */
const signUp = (org: string, schemes: string[]) => ({
  audience: 'client', name: 'Anna Berg', firstName: 'Anna', lastName: 'Berg', jobTitle: 'Technical superintendent', phone: '+46 31 555 0100',
  organisation: { name: org, type: 'manager', country: 'Sweden', website: 'www.example.com', schemes, fleetSize: '1-5' },
});
const plus = (n: number) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

describe('Client Portal routes', () => {
  let a: TestApp;
  let tok: Record<string, string>;
  const call = (method: 'get' | 'post' | 'patch' | 'delete', path: string, who: string, body?: object) => {
    const r = request(a.app.getHttpServer())[method](path).set('Authorization', `Bearer ${tok[who]}`);
    return body ? r.send(body) : r;
  };
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    a = await createTestApp();
    const db = a.t.prisma;
    await a.addStaff({ userId: STAFF, name: 'Rahul Menon', roles: ['surveyor'], schemes: ['sea'] });

    const meridian = await db.company.findFirstOrThrow({ where: { scheme: 'sea', name: 'Meridian Gas Carriers' } });
    const halvorsen = await db.company.findFirstOrThrow({ where: { scheme: 'sea', name: 'Halvorsen Tankers AS' } });
    const vanDijk = await db.company.findFirstOrThrow({ where: { scheme: 'inland', name: 'Van Dijk Binnenvaart' } });
    ids.meridian = meridian.id;
    await db.clientContact.update({ where: { companyId_email: { companyId: meridian.id, email: 'fleet@meridian-gas.example' } }, data: { access: 'Invited' } });
    await db.clientContact.update({ where: { companyId_email: { companyId: vanDijk.id, email: 'joost@vandijk-binnenvaart.example' } }, data: { access: 'Active', userId: JOOST } });
    await db.clientContact.create({ data: { scheme: 'sea', companyId: halvorsen.id, name: 'Other Client', email: 'ops@halvorsen.example', access: 'Active', userId: OTHER } });

    // A planned survey of Pacific Lumen (Meridian) with a finding, and one of Nordic Aurora (Halvorsen)
    const checklist = await db.checklist.findFirstOrThrow({ where: { key: 'CLS02' }, include: { items: { take: 1 } } });
    const initial = await db.auditType.findFirstOrThrow({ where: { scheme: 'sea', code: 'initial' } });
    const lumen = await db.vessel.findFirstOrThrow({ where: { name: 'Pacific Lumen' } });
    const aurora = await db.vessel.findFirstOrThrow({ where: { name: 'Nordic Aurora' } });
    ids.lumen = lumen.id;
    ids.aurora = aurora.id;
    const audit = await db.audit.create({ data: { scheme: 'sea', ref: 'AU-S-221', vesselId: lumen.id, auditTypeId: initial.id, checklistId: checklist.id, auditorUserId: STAFF, plannedDate: new Date(`${plus(12)}T00:00:00Z`), place: 'Rotterdam, Gate Terminal' } });
    ids.audit = audit.id;
    ids.finding = (await db.finding.create({ data: { scheme: 'sea', auditId: audit.id, severity: 'Major', text: 'Garbage record book entries not signed.', dueDate: new Date(`${plus(6)}T00:00:00Z`) } })).id;
    const otherAudit = await db.audit.create({ data: { scheme: 'sea', ref: 'AU-S-300', vesselId: aurora.id, auditTypeId: initial.id, checklistId: checklist.id, plannedDate: new Date(`${plus(20)}T00:00:00Z`) } });
    ids.otherAudit = otherAudit.id;
    ids.otherFinding = (await db.finding.create({ data: { scheme: 'sea', auditId: otherAudit.id, severity: 'Minor', text: 'Not yours.' } })).id;

    tok = {
      sanne: await a.token(SANNE, { email: 'fleet@meridian-gas.example' }),
      joost: await a.token(JOOST, { email: 'joost@vandijk-binnenvaart.example' }),
      other: await a.token(OTHER, { email: 'ops@halvorsen.example' }),
      stranger: await a.token(STRANGER, { email: 'someone@example.com' }),
      staff: await a.token(STAFF),
      sanneNoCode: await a.token(SANNE, { email: 'fleet@meridian-gas.example', aal: 'aal1' }),
      staffNoCode: await a.token(STAFF, { aal: 'aal1' }),
      newco: await a.token(NEWCO, { email: 'anna@baltic-bulk.example', aal: 'aal1', user_metadata: signUp('Baltic Bulk Shipping', ['sea', 'inland']) }),
      copycat: await a.token(COPYCAT, { email: 'x@example.com', aal: 'aal1', user_metadata: signUp('Meridian Gas Carriers', ['sea']) }),
      seaOnly: await a.token(newUserId(), { email: 'piet@rijnstroom.example', aal: 'aal1', user_metadata: signUp('Rijnstroom Tankvaart', []) }),
    };
  }, 90_000);
  afterAll(() => a?.close());

  describe('sign-in and access', () => {
    it('needs no authenticator step for clients, but staff routes still do', async () => {
      await call('post', '/v1/portal/sign-in', 'sanneNoCode').expect(200);
      process.env.STAFF_TWO_FACTOR = 'on'; // two-factor sign-in is off by default for now
      try { await call('get', '/v1/me', 'staffNoCode').expect(401); } finally { delete process.env.STAFF_TWO_FACTOR; }
    });

    it('links an invited contact at sign-in', async () => {
      const res = await call('post', '/v1/portal/sign-in', 'sanne').expect(200);
      expect(res.body.workspaces).toEqual([expect.objectContaining({ scheme: 'sea', company: expect.objectContaining({ name: 'Meridian Gas Carriers' }) })]);
      const row = await a.t.prisma.clientContact.findFirstOrThrow({ where: { userId: SANNE } });
      expect(row.access).toBe('Active');
      expect(await a.t.prisma.auditLog.count({ where: { action: 'portal.accept-invite', entityId: row.id } })).toBe(1);
    });

    it('registers a new company from the sign-up form at the first sign-in', async () => {
      const res = await call('post', '/v1/portal/sign-in', 'newco').expect(200);
      expect(res.body.workspaces.map((w: { scheme: string }) => w.scheme)).toEqual(['sea', 'inland']);
      expect(res.body.problems).toEqual([]);
      const contacts = await a.t.prisma.clientContact.findMany({ where: { userId: NEWCO }, include: { company: true } });
      expect(contacts).toHaveLength(2);
      for (const c of contacts) {
        expect(c).toMatchObject({ name: 'Anna Berg', role: 'Technical superintendent', email: 'anna@baltic-bulk.example', main: true, access: 'Active' });
        expect(c.company).toMatchObject({ name: 'Baltic Bulk Shipping', country: 'Sweden' });
      }
      // Signing in again changes nothing
      await call('post', '/v1/portal/sign-in', 'newco').expect(200);
      expect(await a.t.prisma.company.count({ where: { name: 'Baltic Bulk Shipping' } })).toBe(2);
      const ws = await call('get', '/v1/portal/sea', 'newco').expect(200);
      expect(ws.body.vessels).toEqual([]);
    });

    it('never attaches a sign-up to a company already registered', async () => {
      const res = await call('post', '/v1/portal/sign-in', 'copycat').expect(200);
      expect(res.body.workspaces).toEqual([]);
      expect(res.body.problems[0].message).toMatch(/already registered/);
      await call('get', '/v1/portal/sea', 'copycat').expect(403);
      const apply = await call('post', '/v1/portal/sea/applications', 'copycat', { vessel: { name: 'Fake', ref: '9234563', type: 'lng' }, programme: 'ship', answers: {}, form: [] }).expect(403);
      expect(apply.body.message).toMatch(/already registered/);
    });

    it('registers the company in a workspace when the first application there is sent', async () => {
      const res = await call('post', '/v1/portal/inland/applications', 'seaOnly', {
        vessel: { name: 'Rijnstroom 3', ref: '02331177', type: 'tanker' }, programme: 'cargo', answers: {}, form: [],
      }).expect(201);
      const app = await a.t.prisma.application.findUniqueOrThrow({ where: { id: res.body.id }, include: { company: { include: { contacts: true } } } });
      expect(app.company.name).toBe('Rijnstroom Tankvaart');
      expect(app.company.contacts.map((c) => c.access)).toEqual(['Active']);
    });

    it('gives a sign-in with no invitation no company', async () => {
      const res = await call('post', '/v1/portal/sign-in', 'stranger').expect(200);
      expect(res.body.workspaces).toEqual([]);
      await call('get', '/v1/portal/me', 'stranger').expect(403);
    });

    it('refuses a staff account on portal routes, and never registers a company for one', async () => {
      await call('get', '/v1/portal/sea', 'staff').expect(403);
      await call('post', '/v1/portal/sea/applications', 'staff', { vessel: { name: 'Staff Ship', ref: '9234563', type: 'lng' }, programme: 'ship', answers: {}, form: [] }).expect(403);
    });
    it('refuses a client on staff routes', () => call('get', '/v1/me', 'sanne').expect(403));
    it('refuses the workspace the client has no company in', () => call('get', '/v1/portal/inland', 'sanne').expect(403));
    it('answers 404 for a workspace that does not exist', () => call('get', '/v1/portal/air', 'sanne').expect(404));
  });

  describe('reading', () => {
    it('serves only the client’s own company', async () => {
      const res = await call('get', '/v1/portal/sea', 'sanne').expect(200);
      const b = res.body;
      expect(b.organisation.name).toBe('Meridian Gas Carriers');
      expect(b.organisation.contacts.map((c: { name: string }) => c.name)).toContain('Sanne Visser');
      expect(b.vessels.map((v: { name: string }) => v.name).sort()).toEqual(['Iberia Gas', 'Pacific Lumen']);
      expect(b.applications.map((x: { ref: string }) => x.ref).sort()).toEqual(['APP-S-0951', 'APP-S-1043']);
      expect(b.audits).toHaveLength(1);
      expect(b.audits[0]).toMatchObject({ ref: 'AU-S-221', person: 'Rahul Menon', confirmation: 'Proposed', canAnswer: true, score: null });
      expect(b.findings.map((f: { id: string }) => f.id)).toEqual([ids.finding]);
      expect(b.certificates.map((c: { number: string }) => c.number).sort()).toEqual(['GA-O-2024-0098', 'GA-S-2024-0412']);
      expect(b.invoices.find((i: { number: string }) => i.number === 'GA-2026-0811')).toMatchObject({ amount: 4650, status: 'Open' });
    });

    it('keeps the Inland client in Inland', async () => {
      const res = await call('get', '/v1/portal/inland', 'joost').expect(200);
      expect(res.body.organisation.name).toBe('Van Dijk Binnenvaart');
      expect(res.body.vessels.map((v: { name: string }) => v.name)).toEqual(['Rijnvaart 7']);
    });
  });

  describe('applying', () => {
    const form = [{ title: 'The ship', rows: [['Ship name', 'Gulf Meridian'], ['IMO number', '9234563']] }];
    const newShip = { vessel: { name: 'Gulf Meridian', ref: '9234563', type: 'lng', flag: 'Greece', built: 2018, details: { gt: 98000 } }, programme: 'ship', answers: { shipName: 'Gulf Meridian' }, form, contactName: 'Sanne Visser', files: [{ name: 'SMC.pdf', size: 1200, contentType: 'application/pdf' }] };

    it('refuses an IMO number with the wrong check digit when IMO_CHECK=on', async () => {
      await withEnv('IMO_CHECK', 'on', async () => {
        const res = await call('post', '/v1/portal/sea/applications', 'sanne', { ...newShip, vessel: { ...newShip.vessel, ref: '9234567' } }).expect(400);
        expect(res.body.message).toMatch(/check digit/);
      });
    });

    it('refuses an IMO number that is not 7 digits', async () => {
      const res = await call('post', '/v1/portal/sea/applications', 'sanne', { ...newShip, vessel: { ...newShip.vessel, ref: '923456' } }).expect(400);
      expect(res.body.message).toBe('The IMO number has 7 digits.');
    });

    it('refuses an unknown ship type, a wrong programme and unknown fields', async () => {
      await call('post', '/v1/portal/sea/applications', 'sanne', { ...newShip, vessel: { ...newShip.vessel, type: 'submarine' } }).expect(400);
      await call('post', '/v1/portal/sea/applications', 'sanne', { ...newShip, programme: 'cruise' }).expect(400);
      await call('post', '/v1/portal/sea/applications', 'sanne', { ...newShip, companyId: ids.meridian }).expect(400);
      await call('post', '/v1/portal/sea/applications', 'sanne', { ...newShip, form: [{ title: 'x', rows: [['only one']] }] }).expect(400);
    });

    it('adds a new ship to the account and opens an application', async () => {
      const res = await call('post', '/v1/portal/sea/applications', 'sanne', newShip).expect(201);
      expect(res.body).toMatchObject({ ref: 'APP-S-1044', officeNeeded: false });
      const app = await a.t.prisma.application.findUniqueOrThrow({ where: { id: res.body.id }, include: { vessel: true, steps: true, documents: true } });
      expect(app).toMatchObject({ status: 'Submitted', companyId: ids.meridian, submittedBy: SANNE });
      expect(app.vessel).toMatchObject({ name: 'Gulf Meridian', ref: '9234563', built: 2018 });
      expect(app.steps.map((s) => s.step)).toEqual([0]);
      expect(app.documents.map((d) => d.name)).toEqual(['SMC.pdf']);
    });

    it('refuses a second application while one is open, and a certified ship', async () => {
      await call('post', '/v1/portal/sea/applications', 'sanne', newShip).expect(409);
      const iberia = await a.t.prisma.vessel.findFirstOrThrow({ where: { name: 'Iberia Gas' } });
      const res = await call('post', '/v1/portal/sea/applications', 'sanne', { ...newShip, vessel: { id: iberia.id } }).expect(409);
      expect(res.body.message).toMatch(/already certified/);
    });

    it('takes a Ship Waste module application next to a certification application', async () => {
      const waste = { ...newShip, programme: 'ship-waste', files: [] };
      const ship = await a.t.prisma.vessel.findFirstOrThrow({ where: { scheme: 'sea', ref: '9234563' } });
      // The certification application of Gulf Meridian is still open.
      const res = await call('post', '/v1/portal/sea/applications', 'sanne', { ...waste, vessel: { id: ship.id } }).expect(201);
      expect(res.body.officeNeeded).toBe(false);
      const again = await call('post', '/v1/portal/sea/applications', 'sanne', { ...waste, vessel: { id: ship.id } }).expect(409);
      expect(again.body.message).toMatch(/Ship Waste module application in progress/);
      const mine = await call('get', '/v1/portal/sea', 'sanne').expect(200);
      expect(mine.body.applications.filter((x: { vesselId: string }) => x.vesselId === ship.id).map((x: { programme: string }) => x.programme).sort()).toEqual(['ship', 'ship-waste']);

      const iberia = await a.t.prisma.vessel.findFirstOrThrow({ where: { name: 'Iberia Gas' } });
      const certified = await call('post', '/v1/portal/sea/applications', 'sanne', { ...waste, vessel: { id: iberia.id } }).expect(409);
      expect(certified.body.message).toMatch(/does not need a Ship Waste module application/);
      await a.t.prisma.application.delete({ where: { id: res.body.id } });
    });

    it('takes a passenger ship for the Ship Waste module, and no ship waste in Inland', async () => {
      const res = await call('post', '/v1/portal/sea/applications', 'other', { vessel: { name: 'Fjord Princess', ref: '9345635', type: 'passenger' }, programme: 'ship-waste', answers: {}, form: [] }).expect(201);
      await call('post', '/v1/portal/inland/applications', 'joost', { vessel: { name: 'Maaskracht 2', ref: '02339989', type: 'tanker' }, programme: 'ship-waste', answers: {}, form: [] }).expect(400);
      // Applying for certification of the same ship is still possible.
      const cert = await call('post', '/v1/portal/sea/applications', 'other', { vessel: { id: res.body.vesselId }, programme: 'ship', answers: {}, form: [] }).expect(201);
      await a.t.prisma.application.deleteMany({ where: { id: { in: [res.body.id, cert.body.id] } } });
    });

    it('refuses a ship of another company, by number or by id', async () => {
      const aurora = await a.t.prisma.vessel.findUniqueOrThrow({ where: { id: ids.aurora } });
      const byNumber = await call('post', '/v1/portal/sea/applications', 'sanne', { ...newShip, vessel: { ...newShip.vessel, ref: aurora.ref } }).expect(409);
      expect(byNumber.body.message).toMatch(/registered to another company/);
      await call('post', '/v1/portal/sea/applications', 'sanne', { ...newShip, vessel: { id: ids.aurora } }).expect(404);
    });

    it('takes an inland application with an ENI number', async () => {
      const res = await call('post', '/v1/portal/inland/applications', 'joost', {
        vessel: { name: 'Maaskracht', ref: '02339988', type: 'tanker', flag: 'Netherlands', homePort: 'Rotterdam' }, programme: 'cargo', answers: {}, form: [],
      }).expect(201);
      expect(res.body.ref).toBe('APP-I-0290');
      await call('post', '/v1/portal/inland/applications', 'joost', { vessel: { name: 'Short', ref: '0233', type: 'tanker' }, programme: 'cargo', answers: {}, form: [] }).expect(400);
    });

    it('takes a new inland application once the 3-year certificate has expired, for the same vessel', async () => {
      const db = a.t.prisma;
      const company = await db.company.findFirstOrThrow({ where: { scheme: 'inland', name: 'Van Dijk Binnenvaart' } });
      const type = await db.shipType.findFirstOrThrow({ where: { scheme: 'inland', code: 'tanker' } });
      const vessel = await db.vessel.create({ data: { scheme: 'inland', name: 'Renewal One', ref: '02339977', shipTypeId: type.id, companyId: company.id } });
      const cert = await db.certificate.create({ data: { scheme: 'inland', scope: 'ship', number: 'GA-I-TEST-1', companyId: company.id, vesselId: vessel.id, level: 'Gold', issuedOn: new Date(`${plus(-1000)}T00:00:00Z`), expiresOn: new Date(`${plus(90)}T00:00:00Z`) } });
      const again = { vessel: { name: 'Renewal One', ref: '02339977', type: 'tanker' }, programme: 'cargo', answers: {}, form: [] };
      const early = await call('post', '/v1/portal/inland/applications', 'joost', again).expect(409);
      expect(early.body.message).toContain('apply again every 3 years');
      await db.certificate.update({ where: { id: cert.id }, data: { expiresOn: new Date(`${plus(-1)}T00:00:00Z`) } });
      const res = await call('post', '/v1/portal/inland/applications', 'joost', again).expect(201);
      expect((await db.application.findUniqueOrThrow({ where: { id: res.body.id } })).vesselId).toBe(vessel.id);
      expect(await db.vessel.count({ where: { scheme: 'inland', ref: '02339977' } })).toBe(1);
    });

    it('adds files to an open application of the company only', async () => {
      const app = await a.t.prisma.application.findFirstOrThrow({ where: { ref: 'APP-S-1043' } });
      await call('post', `/v1/portal/sea/applications/${app.id}/files`, 'sanne', { files: [{ name: 'crew-list.pdf' }] }).expect(201);
      await call('post', `/v1/portal/sea/applications/${app.id}/files`, 'other', { files: [{ name: 'x.pdf' }] }).expect(404);
      const done = await a.t.prisma.application.findFirstOrThrow({ where: { ref: 'APP-S-0951' } });
      await call('post', `/v1/portal/sea/applications/${done.id}/files`, 'sanne', { files: [{ name: 'late.pdf' }] }).expect(409);
    });
  });

  describe('audits and findings', () => {
    it('does not let another company see or answer an audit', async () => {
      await call('post', `/v1/portal/sea/audits/${ids.audit}/confirm`, 'other').expect(404);
      await call('post', `/v1/portal/sea/audits/${ids.otherAudit}/confirm`, 'sanne').expect(404);
      await call('post', `/v1/portal/sea/findings/${ids.otherFinding}/respond`, 'sanne', { text: 'This is not our finding at all.' }).expect(404);
    });

    it('asks for another date, then confirms the new one', async () => {
      await call('post', `/v1/portal/sea/audits/${ids.audit}/request-change`, 'sanne', { date: plus(-1), note: 'Ship is at sea.' }).expect(400);
      await call('post', `/v1/portal/sea/audits/${ids.audit}/request-change`, 'sanne', { date: plus(19), note: 'Ship arrives a week later.' }).expect(200);
      const changed = await a.t.prisma.audit.findUniqueOrThrow({ where: { id: ids.audit } });
      expect(changed.confirmation).toBe('ChangeRequested');
      expect(changed.requestedDate?.toISOString().slice(0, 10)).toBe(plus(19));
      await call('post', `/v1/portal/sea/audits/${ids.audit}/confirm`, 'sanne').expect(409);
      // Green Award proposes the new date
      await a.t.prisma.audit.update({ where: { id: ids.audit }, data: { plannedDate: changed.requestedDate!, confirmation: 'Proposed', requestedDate: null, requestNote: null } });
      await call('post', `/v1/portal/sea/audits/${ids.audit}/confirm`, 'sanne').expect(200);
      expect((await a.t.prisma.audit.findUniqueOrThrow({ where: { id: ids.audit } })).confirmation).toBe('Confirmed');
    });

    it('records a response to a finding', async () => {
      await call('post', `/v1/portal/sea/findings/${ids.finding}/respond`, 'sanne', { text: 'Too short' }).expect(400);
      await call('post', `/v1/portal/sea/findings/${ids.finding}/respond`, 'sanne', { text: 'Master now signs weekly; entries checked by the DPA.', files: [{ name: 'record-book.pdf' }] }).expect(200);
      const f = await a.t.prisma.finding.findUniqueOrThrow({ where: { id: ids.finding }, include: { documents: true } });
      expect(f).toMatchObject({ status: 'Responded', respondedBy: SANNE });
      expect(f.documents.map((d) => d.name)).toEqual(['record-book.pdf']);
    });
  });

  describe('CO2 and organisation', () => {
    it('takes one CO2 report per vessel and period', async () => {
      const body = { vesselId: ids.lumen, period: '2025', fuel: 'LNG', fuelTonnes: 21000.5, distance: 84000, co2Tonnes: 57750.2 };
      await call('post', '/v1/portal/sea/co2', 'sanne', body).expect(201);
      await call('post', '/v1/portal/sea/co2', 'sanne', body).expect(409);
      await call('post', '/v1/portal/sea/co2', 'sanne', { ...body, period: '25' }).expect(400);
      await call('post', '/v1/portal/sea/co2', 'sanne', { ...body, vesselId: ids.aurora, period: '2024' }).expect(404);
    });

    it('updates company details but not the name', async () => {
      const res = await call('patch', '/v1/portal/sea/organisation', 'sanne', { phone: '+30 210 555 0199', invoiceEmail: 'AP@Meridian-Gas.example' }).expect(200);
      expect(res.body).toMatchObject({ phone: '+30 210 555 0199', invoiceEmail: 'ap@meridian-gas.example', name: 'Meridian Gas Carriers' });
      await call('patch', '/v1/portal/sea/organisation', 'sanne', { name: 'Taken Over Ltd' }).expect(400);
      await call('patch', '/v1/portal/sea/organisation', 'sanne', { vat: '123' }).expect(400);
    });

    it('manages contacts within limits', async () => {
      const added = await call('post', '/v1/portal/sea/contacts', 'sanne', { name: 'Eva Lind', role: 'Superintendent', email: 'Eva@Meridian-Gas.example' }).expect(201);
      await call('post', '/v1/portal/sea/contacts', 'sanne', { name: 'Eva Again', email: 'eva@meridian-gas.example' }).expect(409);
      const me = await a.t.prisma.clientContact.findFirstOrThrow({ where: { userId: SANNE } });
      await call('delete', `/v1/portal/sea/contacts/${me.id}`, 'sanne').expect(403);
      await call('patch', `/v1/portal/sea/contacts/${added.body.id}`, 'sanne', { main: true }).expect(200);
      expect((await a.t.prisma.clientContact.findFirstOrThrow({ where: { id: me.id } })).main).toBe(false);
      await call('delete', `/v1/portal/sea/contacts/${added.body.id}`, 'sanne').expect(409); // main contact
      await call('patch', `/v1/portal/sea/contacts/${me.id}`, 'sanne', { main: true }).expect(200);
      await call('delete', `/v1/portal/sea/contacts/${added.body.id}`, 'other').expect(404);
      await call('delete', `/v1/portal/sea/contacts/${added.body.id}`, 'sanne').expect(200);
    });

    it('writes every client change to the audit log', async () => {
      const actions = (await a.t.prisma.auditLog.findMany({ where: { actorUserId: SANNE }, select: { action: true } })).map((r) => r.action);
      for (const x of ['portal.apply', 'portal.add-files', 'portal.request-audit-change', 'portal.confirm-audit', 'portal.respond-finding', 'portal.co2-report', 'portal.update-organisation', 'portal.add-contact', 'portal.remove-contact']) {
        expect(actions).toContain(x);
      }
    });
  });
});
