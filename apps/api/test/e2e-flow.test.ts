import { ConflictException } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LogTransport } from '../src/mail/log.transport';
import { MAIL_TRANSPORT, type OutgoingMail } from '../src/mail/mail.types';
import { ClientAccounts, type ClientSignUpData } from '../src/modules/portal/client-accounts';
import { createTestApp, newUserId, type TestApp } from './support/app';

/**
 * The whole Seagoing flow through the API, in the order of docs/e2e-test-steps.md, checking every email on the way:
 * a client registers a ship, staff review and accept it, plan the survey, the surveyor fills and submits it, it is
 * approved, the finding is closed, the certificate is issued and sent, an invoice reminder goes out, and the
 * certificate is withdrawn. Each step checks who got which email, and that nobody else did.
 */

class FakeAccounts {
  made = new Map<string, { userId: string; data: ClientSignUpData }>();
  async create(email: string, _password: string, data: ClientSignUpData) {
    if (this.made.has(email)) throw new ConflictException('An account with this email already exists.');
    const userId = newUserId();
    this.made.set(email, { userId, data });
    return { userId };
  }
}

const MANAGER = newUserId(); // Eva Jansen, certification manager: decides, plans, reviews, issues, invoices
const OFFICER = newUserId(); // Daan Smit, certification officer: decides applications, does not review audits
const SURVEYOR = newUserId(); // Rahul Menon, surveyor: fills in the audit
const INLAND = newUserId(); // Femke de Graaf, inland manager: must hear nothing about Seagoing
const EVA = 'eva.jansen@example.org';
const DAAN = 'daan.smit@example.org';
const RAHUL = 'rahul.menon@example.org';
const FEMKE = 'femke.de.graaf@example.org';

const CLIENT = 'captain@northsea-test.example';
const INVOICES = 'accounts@northsea-test.example';

describe('end-to-end: Seagoing application to certificate, with every email', { timeout: 120_000 }, () => {
  let a: TestApp;
  let mail: LogTransport;
  const accounts = new FakeAccounts();
  const http = () => request(a.app.getHttpServer());
  const as = async (u: string) => `Bearer ${await a.token(u)}`;
  const ok = (r: { status: number; text: string }) => { if (r.status >= 300) throw new Error(`${r.status} ${r.text}`); };
  /** Emails sent since the mark. */
  let mark = 0;
  const since = () => { const out = mail.sent.slice(mark); mark = mail.sent.length; return out; };
  const one = (list: OutgoingMail[], kind: string) => {
    const found = list.filter((m) => m.kind === kind);
    expect(found, `exactly one ${kind} email`).toHaveLength(1);
    return found[0]!;
  };

  let shipType: string, auditType: string;
  let appId: string, ref: string, vesselId: string, auditId: string, findingId: string, certId: string, invoiceId: string;

  beforeAll(async () => {
    a = await createTestApp({ overrides: [{ provide: ClientAccounts, useValue: accounts }] });
    mail = a.app.get(MAIL_TRANSPORT);
    await a.addStaff({ userId: MANAGER, name: 'Eva Jansen', roles: ['cert-manager'], schemes: ['sea'] });
    await a.addStaff({ userId: OFFICER, name: 'Daan Smit', roles: ['cert-officer'], schemes: ['sea'] });
    await a.addStaff({ userId: SURVEYOR, name: 'Rahul Menon', roles: ['surveyor'], schemes: ['sea'] });
    await a.addStaff({ userId: INLAND, name: 'Femke de Graaf', roles: ['cert-manager'], schemes: ['inland'] });
    // A ship type whose ship survey has a published checklist, so the survey can be planned.
    const cell = await a.t.prisma.assignment.findFirstOrThrow({ where: { scheme: 'sea', checklist: { status: 'Published' }, auditType: { scope: 'ship' } }, include: { shipType: true, auditType: true } });
    shipType = cell.shipType.code;
    auditType = cell.auditType.code;
    mark = mail.sent.length;
  }, 120_000);
  afterAll(() => a?.close());

  it('1. the client registers company and ship: they get a confirmation, the deciders get an alert', async () => {
    const res = await http().post('/v1/portal/register/sea').send({
      account: { firstName: 'Ingrid', lastName: 'Holm', email: CLIENT, password: 'North-Sea-Harbour-2026', jobTitle: 'Technical superintendent', phone: '+47 55 00 00 00' },
      company: { name: 'North Sea Test Shipping AS', country: 'Norway', address: 'Bryggen 1\n5003 Bergen', vat: 'NO123456789MVA', invoiceEmail: INVOICES },
      application: {
        vessel: { name: 'Nordic Test', ref: '9234563', type: shipType, flag: 'Norway', built: 2018 },
        programme: 'ship', answers: {}, form: [{ title: 'The ship', rows: [['Ship name', 'Nordic Test']] }], contactName: 'Ingrid Holm',
        files: [{ name: 'DOC.pdf', size: 1000 }, { name: 'SMC.pdf', size: 1000 }],
      },
    }).expect(201);
    // The public answer names only the applicant, never the staff who were alerted.
    expect(res.body).toEqual({ email: CLIENT, ref: expect.stringMatching(/^APP-S-\d+$/), company: 'North Sea Test Shipping AS', access: 'Active' });
    ref = res.body.ref;
    const app = await a.t.prisma.application.findFirstOrThrow({ where: { ref } });
    appId = app.id;
    vesselId = app.vesselId;

    const sent = since();
    const received = one(sent, 'application.received');
    expect(received).toMatchObject({ to: [CLIENT], replyTo: 'info@greenaward.org', subject: `Application ${ref} received: Nordic Test` });
    expect(received.text).toContain('Dear Ingrid Holm,');
    expect(received.text).toContain('9234563');
    expect(received.text).toContain('2 attached');
    expect(received.text).toContain('Office audit'); // a new company needs the office audit first
    expect(received.text).toContain('confirm your email address');
    expect(received.html).toContain('Seagoing');

    const alert = one(sent, 'staff.application-new');
    expect(alert.to.sort()).toEqual([DAAN, EVA]); // the deciders in Seagoing; not the surveyor, not Inland
    expect(alert.replyTo).toBeUndefined();
    expect(alert.text).toContain('/sea/applications/');
    expect(alert.text).toContain('(new to Green Award)');
    expect(sent).toHaveLength(2);
  });

  it('2. staff review, ask for information and accept: the client hears about each decision except the internal review', async () => {
    const dec = async (body: object) => { const r = await http().post(`/v1/applications/${appId}/decision`).set('Authorization', await as(OFFICER)).send(body); ok(r); return r.body; };

    expect((await dec({ decision: 'review' })).emailedTo).toEqual([]);
    expect(since()).toHaveLength(0);

    const asked = await dec({ decision: 'ask', note: 'Please send the latest IOPP certificate.' });
    expect(asked.emailedTo).toEqual([CLIENT]);
    const ask = one(since(), 'application.ask');
    expect(ask).toMatchObject({ to: [CLIENT], replyTo: 'info@greenaward.org' });
    expect(ask.text).toContain('Please send the latest IOPP certificate.');

    await dec({ decision: 'review' });
    expect(since()).toHaveLength(0);
    const accepted = await dec({ decision: 'accept' });
    expect(accepted).toMatchObject({ status: 'InProgress', stage: 2, emailedTo: [CLIENT] });
    const mails = since();
    const acc = one(mails, 'application.accept');
    const fee = one(mails, 'staff.application-fee-invoice');
    expect(fee.text).toContain('Nordic Test');
    expect(fee.to).not.toContain(CLIENT);
    expect(accepted.feeInvoice).toMatchObject({ financeNotified: true });
    expect(acc.text).toContain('The next step is the office audit.');
  });

  it('3. the ship survey is planned with a surveyor: the client gets the date, the surveyor the assignment', async () => {
    const res = await http().post('/v1/sea/audits').set('Authorization', await as(MANAGER))
      .send({ vesselId, auditType, plannedDate: '2027-03-15', auditorUserId: SURVEYOR, place: 'Bergen' }).expect(201);
    auditId = res.body.id;
    expect(res.body.emailedTo).toEqual([CLIENT]);
    // The survey is a step of the client's application.
    expect((await a.t.prisma.audit.findUniqueOrThrow({ where: { id: auditId } })).applicationId).toBe(appId);
    const sent = since();
    const planned = one(sent, 'audit.planned');
    expect(planned).toMatchObject({ to: [CLIENT], replyTo: 'info@greenaward.org' });
    expect(planned.text).toContain('2027-03-15');
    expect(planned.text).toContain('Rahul Menon');
    const assigned = one(sent, 'staff.audit-assigned');
    expect(assigned.to).toEqual([RAHUL]);
    expect(assigned.text).toContain('Eva Jansen has assigned');
    expect(assigned.text).toContain(`/sea/audits/sheet/?id=${auditId}`);

    // Moving the date tells both again.
    const moved = await http().patch(`/v1/audits/${auditId}`).set('Authorization', await as(MANAGER)).send({ plannedDate: '2027-03-16' }).expect(200);
    expect(moved.body.emailedTo).toEqual([CLIENT]);
    const again = since();
    expect(one(again, 'audit.changed').text).toContain('2027-03-16');
    expect(one(again, 'staff.audit-assigned').to).toEqual([RAHUL]);
  });

  it('4. the surveyor fills in the sheet with a finding and submits: the reviewers are told', async () => {
    const items = await a.t.prisma.checklistItem.findMany({ where: { checklist: { audits: { some: { id: auditId } } } }, include: { question: true } });
    await http().put(`/v1/audits/${auditId}/answers`).set('Authorization', await as(SURVEYOR))
      .send({ answers: items.map((i) => ({ question: i.question.key, value: i.type === 'visual' ? 'ok' : 'yes' })) }).expect(200);
    const f = await http().post(`/v1/audits/${auditId}/findings`).set('Authorization', await as(SURVEYOR))
      .send({ severity: 'Minor', text: 'Garbage record book not signed by the master', dueDate: '2027-04-30' }).expect(201);
    findingId = f.body.id;
    expect(since()).toHaveLength(0); // filling in tells nobody

    await http().post(`/v1/audits/${auditId}/submit`).set('Authorization', await as(SURVEYOR)).expect(200);
    const sent = since();
    const submitted = one(sent, 'staff.audit-submitted');
    expect(submitted.to).toEqual([EVA]); // audits.review: the manager, not the officer or the surveyor
    expect(submitted.text).toContain('Rahul Menon has submitted');
    expect(sent).toHaveLength(1); // the client hears nothing until it is approved
  });

  it('5. the audit is approved: the client gets the result with the open finding', async () => {
    const res = await http().post(`/v1/audits/${auditId}/approve`).set('Authorization', await as(MANAGER)).expect(200);
    expect(res.body.emailedTo).toEqual([CLIENT]);
    const result = one(since(), 'audit.result');
    expect(result.text).toContain('Garbage record book not signed by the master');
    expect(result.text).toContain('2027-04-30');
    expect(result.text).toMatch(/Score \| \d+%/);
    // Survey and its assessment are done on the application's tracker.
    const app = await a.t.prisma.application.findUniqueOrThrow({ where: { id: appId }, include: { steps: { orderBy: { step: 'asc' } } } });
    expect(app).toMatchObject({ status: 'InProgress', stage: 6 });
    expect(app.steps.map((x) => x.step)).toEqual([0, 1, 4, 5]);
  });

  it('6. the finding is closed after the client replied with evidence: the client is told', async () => {
    const res = await http().post(`/v1/findings/${findingId}/close`).set('Authorization', await as(MANAGER)).send({ note: 'Signed page received by email and checked.' }).expect(200);
    expect(res.body).toMatchObject({ status: 'Closed', emailedTo: [CLIENT] });
    const closed = one(since(), 'finding.closed');
    expect(closed.text).toContain('Signed page received by email and checked.');
    expect(closed.text).toContain('There are no open findings left for Nordic Test.');
  });

  it('7. the certificate is issued, reviewed and sent: the client gets it', async () => {
    const issued = await http().post('/v1/sea/certificates').set('Authorization', await as(MANAGER)).send({ scope: 'ship', vesselId, auditId }).expect(201);
    certId = issued.body.id;
    await http().post(`/v1/certificates/${certId}/review`).set('Authorization', await as(MANAGER)).send({}).expect(ok);
    expect(since()).toHaveLength(0); // issuing and reviewing are internal
    const sent = await http().post(`/v1/certificates/${certId}/send`).set('Authorization', await as(MANAGER)).send({}).expect(ok);
    expect(sent.body.emailedTo).toEqual([CLIENT]);
    const cert = one(since(), 'certificate.sent');
    const app = await a.t.prisma.application.findUniqueOrThrow({ where: { id: appId }, include: { steps: { orderBy: { step: 'asc' } } } });
    expect(app).toMatchObject({ status: 'Certified', stage: 7 });
    expect(app.steps.map((x) => x.step)).toEqual([0, 1, 4, 5, 6]);
    expect(cert.text).toContain(issued.body.number);
    expect(cert.replyTo).toBe('info@greenaward.org');
    // The certificate itself is attached as a PDF, and staff can download the same file from the console.
    const file = `${issued.body.number}-v1.pdf`;
    expect(cert.attachments).toEqual([expect.objectContaining({ filename: file, contentType: 'application/pdf' })]);
    const attached = Buffer.from(cert.attachments![0]!.content);
    expect(attached.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(cert.text).toContain(`The certificate is attached as a PDF (${file})`);
    const download = await http().get(`/v1/certificates/${certId}/pdf`).set('Authorization', await as(MANAGER)).buffer(true)
      .parse((res, done) => { const chunks: Buffer[] = []; res.on('data', (c: Buffer) => chunks.push(c)); res.on('end', () => done(null, Buffer.concat(chunks))); }).expect(200);
    expect(download.headers['content-disposition']).toContain(`filename="${file}"`);
    expect((download.body as Buffer).subarray(0, 5).toString('latin1')).toBe('%PDF-');
  });

  it('8. the invoice is raised and a reminder sent: it goes to the invoice address', async () => {
    const raised = await http().post('/v1/sea/invoices').set('Authorization', await as(MANAGER)).send({ auditId }).expect(201);
    invoiceId = raised.body.id;
    expect(since()).toHaveLength(0); // finance sends the invoice itself after the export
    const reminded = await http().post(`/v1/invoices/${invoiceId}/remind`).set('Authorization', await as(MANAGER)).send({}).expect(ok);
    expect(reminded.body.emailedTo).toEqual([INVOICES]);
    expect(one(since(), 'invoice.reminder').text).toContain(raised.body.number);
  });

  it('9. the certificate is withdrawn: the client hears from when and why', async () => {
    const res = await http().post(`/v1/certificates/${certId}/revoke`).set('Authorization', await as(MANAGER)).send({ date: '2027-06-01', note: 'Ship sold to a company outside the programme.' }).expect(ok);
    expect(res.body.emailedTo).toEqual([CLIENT]);
    const w = one(since(), 'certificate.withdrawn');
    expect(w.text).toContain('2027-06-01');
    expect(w.text).toContain('Ship sold to a company outside the programme.');
  });

  it('10. the client applies for a second ship after signing in: a confirmation without the sign-up note, and an alert', async () => {
    const { userId, data } = accounts.made.get(CLIENT)!;
    const token = `Bearer ${await a.token(userId, { email: CLIENT, aal: 'aal1', user_metadata: data })}`;
    await http().post('/v1/portal/sign-in').set('Authorization', token).expect(200);
    since();
    const res = await http().post('/v1/portal/sea/applications').set('Authorization', token)
      .send({ vessel: { name: 'Nordic Second', ref: '9074729', type: shipType }, programme: 'ship', answers: {}, form: [], contactName: 'Ingrid Holm' }).expect(201);
    const sent = since();
    const received = one(sent, 'application.received');
    expect(received.to).toEqual([CLIENT]);
    expect(received.subject).toBe(`Application ${res.body.ref} received: Nordic Second`);
    expect(received.text).not.toContain('confirm your email address');
    expect(one(sent, 'staff.application-new').to.sort()).toEqual([DAAN, EVA]);
  });

  it('never emailed the Inland team, and every client email has a reply address and the Green Award layout', () => {
    expect(mail.sent.some((m) => m.to.includes(FEMKE))).toBe(false);
    for (const m of mail.sent.filter((x) => !x.kind.startsWith('staff.'))) {
      expect(m.replyTo, m.kind).toBe('info@greenaward.org');
      expect(m.html, m.kind).toContain('Westerkade 7b');
      expect(m.text, m.kind).toContain('GREEN AWARD · SEAGOING');
    }
  });
});
