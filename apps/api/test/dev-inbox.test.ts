import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DevInboxController } from '../src/mail/dev-inbox.controller';
import { InboxTransport } from '../src/mail/inbox.transport';
import { LogTransport } from '../src/mail/log.transport';
import { MAIL_TRANSPORT } from '../src/mail/mail.types';
import { createTestApp, newUserId, type TestApp } from './support/app';

const ADMIN = newUserId();

/** MAIL_TRANSPORT=inbox: emails are saved on this machine and read at /v1/dev/mail, never sent. */
describe('local test inbox', { timeout: 90_000 }, () => {
  let a: TestApp;
  let dir: string;
  const http = () => request(a.app.getHttpServer());

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'gaf-inbox-'));
    a = await createTestApp({ overrides: [{ provide: MAIL_TRANSPORT, useValue: new InboxTransport(dir) }] });
    await a.addStaff({ userId: ADMIN, name: 'Manisha Admin', roles: ['admin'], schemes: ['sea', 'inland'] });
  }, 120_000);
  afterAll(async () => { await a?.close(); await rm(dir, { recursive: true, force: true }); });

  it('saves an email and lists it, without sign-in, on this machine', async () => {
    await http().get('/v1/dev/mail').expect(200).expect(/No emails yet/);
    await http().post('/v1/users').set('Authorization', `Bearer ${await a.token(ADMIN)}`)
      .send({ name: 'Noor <b>Hassan</b>', email: 'noor@example.org', roles: ['viewer'], schemes: ['sea'] }).expect(201);
    const list = await http().get('/v1/dev/mail').expect(200);
    expect(list.headers['content-security-policy']).toContain("default-src 'none'");
    expect(list.text).toContain('noor@example.org');
    expect(list.text).toContain('Your invitation to the Green Award staff console');
    const id = /href="mail\/([^"]+)"/.exec(list.text)![1]!;

    const one = await http().get(`/v1/dev/mail/${id}`).expect(200);
    expect(one.text).toContain('<iframe sandbox');
    expect(one.text).not.toContain('<b>Hassan</b>'); // what people typed is escaped, twice inside the frame
    expect(one.text).toContain('/invite/?token=');
  });

  it('serves attachments and refuses unknown or malformed ids', async () => {
    const inbox = a.app.get<InboxTransport>(MAIL_TRANSPORT);
    await inbox.send({ kind: 'test', from: 'x@example.org', to: ['pat@example.org'], subject: 'With file', text: 'Hi', attachments: [{ filename: 'report.csv', content: 'A,B\r\n1,2\r\n', contentType: 'text/csv' }] });
    const m = (await inbox.list()).find((x) => x.subject === 'With file');
    const file = await http().get(`/v1/dev/mail/${m!.id}/attachments/0`).expect(200);
    expect(file.headers['content-disposition']).toBe('attachment; filename="report.csv"');
    expect(file.text).toBe('A,B\r\n1,2\r\n');
    await http().get(`/v1/dev/mail/${m!.id}/attachments/5`).expect(404);
    await http().get('/v1/dev/mail/..%2F..%2Fpackage').expect(404);
    await http().get('/v1/dev/mail/20260101T000000-deadbeef').expect(404);
  });

  it('is off unless MAIL_TRANSPORT=inbox, and only answers this machine', async () => {
    const off = new DevInboxController(new LogTransport());
    await expect(off.list({ ip: '127.0.0.1' }, { set: () => undefined })).rejects.toThrow(/test inbox is off/);
    const on = new DevInboxController(new InboxTransport(dir));
    await expect(on.list({ ip: '192.168.1.20' }, { set: () => undefined })).rejects.toThrow(/only be opened on the machine/);
  });
});
