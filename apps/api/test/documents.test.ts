import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, newUserId, type TestApp } from './support/app';

const CLIENT = newUserId();
const OTHER = newUserId();
const OFFICER = newUserId();
const INLAND_OFFICER = newUserId();

const PDF = Buffer.from('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n');

describe('uploaded documents', { timeout: 90_000 }, () => {
  let a: TestApp;
  const http = () => request(a.app.getHttpServer());
  const as = async (u: string, email?: string) => `Bearer ${await a.token(u, email ? { email } : {})}`;
  let docId: string;

  beforeAll(async () => {
    a = await createTestApp();
    const p = a.t.prisma;
    await a.addStaff({ userId: OFFICER, name: 'Daan Smit', roles: ['cert-officer'], schemes: ['sea'] });
    await a.addStaff({ userId: INLAND_OFFICER, name: 'Femke de Graaf', roles: ['cert-officer'], schemes: ['inland'] });
    const type = await p.shipType.findFirstOrThrow({ where: { scheme: 'sea' } });
    const company = await p.company.create({ data: { scheme: 'sea', name: 'Upload Test Lines' } });
    const other = await p.company.create({ data: { scheme: 'sea', name: 'Someone Else Shipping' } });
    await p.clientContact.create({ data: { scheme: 'sea', companyId: company.id, name: 'Pat', email: 'pat@upload.example', access: 'Active', userId: CLIENT, main: true } });
    await p.clientContact.create({ data: { scheme: 'sea', companyId: other.id, name: 'Olu', email: 'olu@else.example', access: 'Active', userId: OTHER, main: true } });
    const vessel = await p.vessel.create({ data: { scheme: 'sea', name: 'Upload One', ref: '9234563', shipTypeId: type.id, companyId: company.id } });
    const app = await p.application.create({
      data: { scheme: 'sea', ref: 'APP-S-9200', companyId: company.id, vesselId: vessel.id, programme: 'ship', stage: 1, officeNeeded: true, answers: {}, form: [], contactName: 'Pat' },
    });
    docId = (await p.document.create({ data: { scheme: 'sea', companyId: company.id, applicationId: app.id, name: 'IOPP certificaat é.pdf', size: PDF.length, uploadedBy: CLIENT } })).id;
  }, 120_000);
  afterAll(() => a?.close());

  const url = (id = docId) => `/v1/portal/sea/documents/${id}/content`;

  it('refuses files that are not documents or photos', async () => {
    const res = await http().put(url()).set('Authorization', await as(CLIENT, 'pat@upload.example'))
      .attach('file', Buffer.from('<html><script>alert(1)</script></html>'), { filename: 'x.pdf', contentType: 'application/pdf' });
    expect(res.status).toBe(400);
    const none = await http().put(url()).set('Authorization', await as(CLIENT, 'pat@upload.example'));
    expect(none.status).toBe(400);
  });

  it('refuses another company', async () => {
    const res = await http().put(url()).set('Authorization', await as(OTHER, 'olu@else.example')).attach('file', PDF, { filename: 'a.pdf', contentType: 'application/pdf' });
    expect(res.status).toBe(404);
  });

  it('stores the file once and lets the client and staff of the workspace download it', async () => {
    const auth = await as(CLIENT, 'pat@upload.example');
    const up = await http().put(url()).set('Authorization', auth).attach('file', PDF, { filename: 'a.pdf', contentType: 'application/pdf' });
    expect(up.status).toBe(200);
    expect(up.body).toMatchObject({ id: docId, uploaded: true, size: PDF.length });

    const again = await http().put(url()).set('Authorization', auth).attach('file', PDF, { filename: 'a.pdf', contentType: 'application/pdf' });
    expect(again.status).toBe(409);

    const mine = await http().get(url()).set('Authorization', auth).buffer(true).parse((res, cb) => { const c: Buffer[] = []; res.on('data', (d: Buffer) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); });
    expect(mine.status).toBe(200);
    expect(Buffer.compare(mine.body as Buffer, PDF)).toBe(0);
    expect(mine.headers['content-disposition']).toMatch(/^attachment; filename="IOPP certificaat _.pdf"; filename\*=UTF-8''IOPP%20certificaat%20%C3%A9\.pdf$/);
    expect(mine.headers['x-content-type-options']).toBe('nosniff');

    await http().get(`/v1/documents/${docId}/content`).set('Authorization', await as(OFFICER)).expect(200);
    await http().get(`/v1/documents/${docId}/content`).set('Authorization', await as(INLAND_OFFICER)).expect(404);
    await http().get(url()).set('Authorization', await as(OTHER, 'olu@else.example')).expect(404);
  });

  it('records the upload in the audit log', async () => {
    const row = await a.t.prisma.auditLog.findFirst({ where: { action: 'document.upload', entityId: docId } });
    expect(row).toBeTruthy();
  });
});
