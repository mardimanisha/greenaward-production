import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LogTransport } from '../src/mail/log.transport';
import { MAIL_TRANSPORT } from '../src/mail/mail.types';
import { applicationDecision } from '../src/mail/templates';
import { createTestApp, newUserId, type TestApp } from './support/app';

const ADMIN = newUserId();
const OFFICER = newUserId();
const ASKER = newUserId();
const ASKER2 = newUserId();

describe('emails', { timeout: 90_000 }, () => {
  let a: TestApp;
  let mail: LogTransport;
  const http = () => request(a.app.getHttpServer());
  const as = async (u: string) => `Bearer ${await a.token(u)}`;
  const last = () => mail.sent[mail.sent.length - 1];
  const ok = (r: { status: number; text: string }) => { if (r.status >= 300) throw new Error(`${r.status} ${r.text}`); };

  beforeAll(async () => {
    a = await createTestApp();
    mail = a.app.get(MAIL_TRANSPORT);
    await a.addStaff({ userId: ADMIN, name: 'Manisha Admin', roles: ['admin'], schemes: ['sea', 'inland'] });
    await a.addStaff({ userId: OFFICER, name: 'Daan Smit', roles: ['cert-officer'], schemes: ['sea'] });
    await a.addStaff({ userId: ASKER, name: 'Grace Okafor', roles: ['surveyor'], schemes: ['sea'], status: 'Requested' });
    await a.addStaff({ userId: ASKER2, name: 'Lukas Becker', roles: ['surveyor'], schemes: ['inland'], status: 'Requested' });
  }, 120_000);
  afterAll(() => a?.close());

  it('uses the log transport in tests, so nothing is sent', () => expect(mail).toBeInstanceOf(LogTransport));

  it('emails an invitation with its link', async () => {
    const res = await http().post('/v1/users').set('Authorization', await as(ADMIN))
      .send({ name: 'Noor Hassan', email: 'noor@example.org', roles: ['viewer'], schemes: ['sea'] }).expect(201);
    expect(last()).toMatchObject({ kind: 'staff.invite', to: ['noor@example.org'], subject: expect.stringContaining('invitation') });
    expect(last().text).toContain(`/invite/?token=${res.body.inviteToken}`);
    expect(last().text).toContain('Manisha Admin');
    expect(last().from).toContain('@');

    const again = await http().post(`/v1/users/${res.body.id}/reinvite`).set('Authorization', await as(ADMIN)).expect(ok);
    expect(last().text).toContain(`/invite/?token=${again.body.inviteToken}`);
  });

  it('emails the person when their request is approved or declined', async () => {
    const id = async (userId: string) => (await a.t.prisma.staff.findFirstOrThrow({ where: { userId } })).id;
    await http().post(`/v1/users/${await id(ASKER)}/approve`).set('Authorization', await as(ADMIN)).send({}).expect(ok);
    expect(last()).toMatchObject({ kind: 'staff.approve', subject: expect.stringContaining('approved') });
    expect(last().text).toContain('/sign-in/');

    await http().post(`/v1/users/${await id(ASKER2)}/decline`).set('Authorization', await as(ADMIN)).expect(ok);
    expect(last()).toMatchObject({ kind: 'staff.decline' });
  });

  it('emails the client main contact about application decisions, with the note', async () => {
    const p = a.t.prisma;
    const type = await p.shipType.findFirstOrThrow({ where: { scheme: 'sea' } });
    const company = await p.company.create({ data: { scheme: 'sea', name: 'Mail Test Lines' } });
    await p.clientContact.create({ data: { scheme: 'sea', companyId: company.id, name: 'Pat Applicant', email: 'pat@example.org', main: true } });
    const vessel = await p.vessel.create({ data: { scheme: 'sea', name: 'Mail One', ref: '9234563', shipTypeId: type.id, companyId: company.id } });
    const app = await p.application.create({
      data: { scheme: 'sea', ref: 'APP-S-9100', companyId: company.id, vesselId: vessel.id, programme: 'ship', stage: 1, officeNeeded: true, answers: {}, form: [], contactName: 'Pat Applicant' },
    });
    const dec = async (body: object) => http().post(`/v1/applications/${app.id}/decision`).set('Authorization', await as(OFFICER)).send(body).expect(ok);

    const before = mail.sent.length;
    await dec({ decision: 'review' });
    expect(mail.sent.length).toBe(before); // internal step: no email

    await dec({ decision: 'ask', note: 'Send the IMO certificate.' });
    expect(last()).toMatchObject({ kind: 'application.ask', to: ['pat@example.org'], subject: expect.stringContaining('APP-S-9100') });
    expect(last().text).toContain('Send the IMO certificate.');

    await dec({ decision: 'review' });
    await dec({ decision: 'accept' });
    expect(mail.sent.find((m) => m.kind === 'application.accept')).toMatchObject({ to: ['pat@example.org'] });
    expect(mail.sent.filter((m) => m.kind === 'staff.application-fee-invoice').every((m) => !m.to.includes('pat@example.org'))).toBe(true);
  });

  it('escapes what people typed in the HTML version', () => {
    const m = applicationDecision({ to: 'x@example.org', name: '<b>Pat</b>', ref: 'APP-S-1', decision: 'ask', note: '<script>alert(1)</script>' });
    expect(m.html).not.toContain('<script>');
    expect(m.html).toContain('&lt;script&gt;');
    expect(m.text).toContain('<script>alert(1)</script>'); // plain text is shown as text, not run
  });
});
