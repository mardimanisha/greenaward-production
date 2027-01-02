import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, newUserId, type TestApp } from './support/app';

const MANAGER = newUserId();
const SURVEYOR = newUserId();
const OTHER = newUserId();
const INLAND = newUserId();

describe('audits', { timeout: 90_000 }, () => {
  let a: TestApp;
  const http = () => request(a.app.getHttpServer());
  const as = async (u: string) => `Bearer ${await a.token(u)}`;
  let vesselId: string;
  let auditId: string;
  let keys: string[] = [];

  beforeAll(async () => {
    a = await createTestApp();
    await a.addStaff({ userId: MANAGER, name: 'Sofia Marino', roles: ['cert-manager'], schemes: ['sea', 'inland'] });
    await a.addStaff({ userId: SURVEYOR, name: 'Rahul Menon', roles: ['surveyor'], schemes: ['sea'] });
    await a.addStaff({ userId: OTHER, name: 'Grace Okafor', roles: ['surveyor'], schemes: ['sea'] });
    await a.addStaff({ userId: INLAND, name: 'Lukas Becker', roles: ['surveyor'], schemes: ['inland'] });
    // A sea ship whose ship type has a published checklist for the "ship" audit type.
    const cell = await a.t.prisma.assignment.findFirstOrThrow({ where: { scheme: 'sea', checklistId: { not: null }, auditType: { scope: 'ship' } }, include: { shipType: true, auditType: true } });
    const v = await a.t.prisma.vessel.findFirstOrThrow({ where: { scheme: 'sea', shipTypeId: cell.shipTypeId } });
    vesselId = v.id;
    (a as unknown as { auditType: string }).auditType = cell.auditType.code;
  }, 120_000);
  afterAll(() => a?.close());

  const auditType = () => (a as unknown as { auditType: string }).auditType;

  it('serves the question bank, checklists and matrix', async () => {
    const bank = await http().get('/v1/sea/bank').set('Authorization', await as(SURVEYOR)).expect(200);
    expect(bank.body.questions.length).toBeGreaterThan(50);
    expect(bank.body.questions[0]).toHaveProperty('ship');
    const lists = await http().get('/v1/sea/checklists').set('Authorization', await as(SURVEYOR)).expect(200);
    expect(lists.body.some((c: { status: string }) => c.status === 'Published')).toBe(true);
    await http().get('/v1/sea/matrix').set('Authorization', await as(MANAGER)).expect(200);
    await http().get('/v1/inland/bank').set('Authorization', await as(SURVEYOR)).expect(403); // other workspace
  });

  it('lets a manager plan an audit and pins the checklist from the matrix', async () => {
    // A surveyor plans only for themselves: naming somebody else is refused.
    await http().post('/v1/sea/audits').set('Authorization', await as(SURVEYOR)).send({ vesselId, auditType: auditType(), plannedDate: '2027-01-20', auditorUserId: OTHER }).expect(403);
    const res = await http().post('/v1/sea/audits').set('Authorization', await as(MANAGER)).send({ vesselId, auditType: auditType(), plannedDate: '2027-01-20', auditorUserId: SURVEYOR }).expect(201);
    expect(res.body).toMatchObject({ status: 'Planned', date: '2027-01-20', auditorUserId: SURVEYOR, person: 'Rahul Menon' });
    const people = await http().get('/v1/sea/auditors').set('Authorization', await as(MANAGER)).expect(200);
    expect(people.body.map((p: { name: string }) => p.name)).toEqual(['Grace Okafor', 'Rahul Menon']);
    expect(res.body.ref).toMatch(/^AUD-S-\d+$/);
    auditId = res.body.id;
    expect(await a.t.prisma.auditLog.count({ where: { action: 'audit.plan', entityId: auditId } })).toBe(1);
  });

  it('shows an audit only to its auditor and to people who see all audits', async () => {
    await http().get(`/v1/audits/${auditId}`).set('Authorization', await as(OTHER)).expect(404);
    await http().get(`/v1/audits/${auditId}`).set('Authorization', await as(INLAND)).expect(404);
    const mine = await http().get('/v1/sea/audits').set('Authorization', await as(SURVEYOR)).expect(200);
    expect(mine.body.map((x: { id: string }) => x.id)).toEqual([auditId]);
    expect((await http().get('/v1/sea/audits').set('Authorization', await as(OTHER)).expect(200)).body).toEqual([]);
    expect((await http().get('/v1/sea/audits').set('Authorization', await as(MANAGER)).expect(200)).body).toHaveLength(1);
  });

  it('shows every surveyor who attends which ship in the shared calendar, and nothing more', async () => {
    const cal = async (u: string, q = 'from=2027-01-01&to=2027-01-31', scheme = 'sea') => http().get(`/v1/${scheme}/calendar?${q}`).set('Authorization', await as(u));
    await a.t.prisma.shipWasteVerification.create({ data: { imo: '9000001', name: 'Waste Visitor', met: [], startedOn: new Date('2027-01-02'), visitOn: new Date('2027-01-12'), port: 'Rotterdam', verifierId: SURVEYOR } });
    const seen = await cal(OTHER);
    expect(seen.status).toBe(200);
    const { name, ref } = await a.t.prisma.vessel.findUniqueOrThrow({ where: { id: vesselId } });
    const visit = seen.body.find((x: { id: string }) => x.id === auditId);
    expect(visit).toEqual({ id: auditId, kind: 'audit', ref: expect.any(String), vessel: name, vesselRef: ref, auditType: auditType(), person: 'Rahul Menon', date: '2027-01-20', days: 1, place: null, status: 'Planned' });
    expect(seen.body).toContainEqual(expect.objectContaining({ kind: 'ship-waste', vessel: 'Waste Visitor', person: 'Rahul Menon', date: '2027-01-12', place: 'Rotterdam' }));
    // The audit itself stays closed to a colleague.
    await http().get(`/v1/audits/${auditId}`).set('Authorization', await as(OTHER)).expect(404);
    // An audit of three days is still there on its last day, and gone the day after.
    await a.t.prisma.audit.update({ where: { id: auditId }, data: { days: 3 } });
    const has = async (d: string) => (await cal(OTHER, `from=${d}&to=${d}`)).body.some((x: { id: string }) => x.id === auditId);
    expect([await has('2027-01-19'), await has('2027-01-22'), await has('2027-01-23')]).toEqual([false, true, false]);
    await a.t.prisma.audit.update({ where: { id: auditId }, data: { days: 1 } });
    expect((await cal(INLAND)).status).toBe(403); // other workspace
    expect((await cal(INLAND, undefined, 'inland')).body).toEqual([]);
    expect((await cal(OTHER, 'from=2027-01-01')).status).toBe(400);
    expect((await cal(OTHER, 'from=2020-01-01&to=2027-01-31')).status).toBe(400);
  });

  it('keeps the documents and notes of an audit', async () => {
    const put = async (u: string, body: object) => http().put(`/v1/audits/${auditId}/documents`).set('Authorization', await as(u)).send(body);
    expect((await put(OTHER, { notes: 'x' })).status).toBe(404);
    const r = await put(SURVEYOR, { done: 'agenda', notes: 'Ask for the waste log' });
    expect(r.status).toBe(200);
    expect(r.body.documents).toMatchObject({ agenda: new Date().toISOString().slice(0, 10), note: null, notes: 'Ask for the waste log' });
    expect((await put(MANAGER, { done: 'report' })).status).toBe(403); // the person doing the audit marks it
    expect((await put(SURVEYOR, { done: 'report' })).status).toBe(409); // only once approved
    expect((await put(SURVEYOR, { done: 'letter' })).status).toBe(403);
    expect((await put(SURVEYOR, {})).status).toBe(400);
    const seen = await http().get(`/v1/audits/${auditId}`).set('Authorization', await as(MANAGER)).expect(200);
    expect(seen.body.documents.notes).toBe('Ask for the waste log');
  });

  it('saves answers, refuses stale and unknown ones, and refuses early submit', async () => {
    const cl = await a.t.prisma.checklistItem.findMany({ where: { checklist: { audits: { some: { id: auditId } } } }, include: { question: true }, orderBy: { position: 'asc' } });
    keys = cl.map((i) => i.question.key);
    const first = cl[0];
    const ok = await http().put(`/v1/audits/${auditId}/answers`).set('Authorization', await as(SURVEYOR)).send({ answers: [{ question: first.question.key, value: first.type === 'visual' ? 'ok' : 'yes', remark: 'Checked', asked: ['Master', 'Chief Officer'] }] }).expect(200);
    expect(ok.body.answers[first.question.key].asked).toEqual(['Master', 'Chief Officer']);
    const note = (severity: string | null) => as(SURVEYOR).then((t) => http().put(`/v1/audits/${auditId}/findings/${encodeURIComponent(first.question.key)}`).set('Authorization', t).send({ severity }).expect(200));
    expect((await note('ImprovementNote')).body.finding.severity).toBe('ImprovementNote');
    await note(null);
    expect(ok.body.status).toBe('In progress');
    expect(ok.body.answers[first.question.key]).toMatchObject({ remark: 'Checked', version: 1 });
    await http().put(`/v1/audits/${auditId}/answers`).set('Authorization', await as(SURVEYOR)).send({ answers: [{ question: first.question.key, value: first.type === 'visual' ? 'nok' : 'no', version: 5 }] }).expect(409);
    await http().put(`/v1/audits/${auditId}/answers`).set('Authorization', await as(SURVEYOR)).send({ answers: [{ question: 'NOPE-1', value: 'yes' }] }).expect(400);
    await http().put(`/v1/audits/${auditId}/answers`).set('Authorization', await as(OTHER)).send({ answers: [] }).expect(404);
    await http().post(`/v1/audits/${auditId}/submit`).set('Authorization', await as(SURVEYOR)).expect(409);
  });

  it('submits when every question is answered, scores it on the server, then approves', async () => {
    const items = await a.t.prisma.checklistItem.findMany({ where: { checklist: { audits: { some: { id: auditId } } } }, include: { question: true } });
    await http().put(`/v1/audits/${auditId}/answers`).set('Authorization', await as(SURVEYOR))
      .send({ answers: items.map((i) => ({ question: i.question.key, value: i.type === 'visual' ? 'ok' : 'yes' })) }).expect(200);
    const sub = await http().post(`/v1/audits/${auditId}/submit`).set('Authorization', await as(SURVEYOR)).expect(200);
    expect(sub.body.status).toBe('Submitted');
    expect(typeof sub.body.score).toBe('number');
    await http().put(`/v1/audits/${auditId}/answers`).set('Authorization', await as(SURVEYOR)).send({ answers: [] }).expect(409);
    await http().post(`/v1/audits/${auditId}/approve`).set('Authorization', await as(SURVEYOR)).expect(403);
    const ok = await http().post(`/v1/audits/${auditId}/approve`).set('Authorization', await as(MANAGER)).expect(200);
    expect(ok.body.status).toBe('Approved');
    await http().post(`/v1/audits/${auditId}/approve`).set('Authorization', await as(MANAGER)).expect(409);
  });

  it('raises and closes findings', async () => {
    await http().post(`/v1/audits/${auditId}/findings`).set('Authorization', await as(SURVEYOR)).send({ severity: 'Minor', text: 'Late' }).expect(409); // approved
    const second = await http().post('/v1/sea/audits').set('Authorization', await as(MANAGER)).send({ vesselId, auditType: auditType(), plannedDate: '2027-02-01', auditorUserId: SURVEYOR }).expect(201);
    const f = await http().post(`/v1/audits/${second.body.id}/findings`).set('Authorization', await as(SURVEYOR)).send({ severity: 'Major', text: 'Fire door held open', question: keys[0] }).expect(201);
    expect(f.body).toMatchObject({ severity: 'Major', status: 'Open' });
    expect((await http().get('/v1/sea/findings').set('Authorization', await as(SURVEYOR)).expect(200)).body).toHaveLength(1);
    await http().post(`/v1/findings/${f.body.id}/close`).set('Authorization', await as(SURVEYOR)).send({ note: 'Fixed' }).expect(403);
    const closed = await http().post(`/v1/findings/${f.body.id}/close`).set('Authorization', await as(MANAGER)).send({ note: 'Fixed and checked on board' }).expect(200);
    expect(closed.body.status).toBe('Closed');
  });

  it('sets and withdraws the finding on a question, and shows it on the audit', async () => {
    const third = await http().post('/v1/sea/audits').set('Authorization', await as(MANAGER)).send({ vesselId, auditType: auditType(), plannedDate: '2027-03-01', auditorUserId: SURVEYOR }).expect(201);
    const url = `/v1/audits/${third.body.id}/findings/${encodeURIComponent(keys[0])}`;
    await http().put(url).set('Authorization', await as(OTHER)).send({ severity: 'Major' }).expect(404);
    const raised = await http().put(url).set('Authorization', await as(SURVEYOR)).send({ severity: 'Major' }).expect(200);
    expect(raised.body.finding).toMatchObject({ severity: 'Major', question: keys[0], status: 'Open' });
    await http().put(url).set('Authorization', await as(SURVEYOR)).send({ severity: 'Minor' }).expect(200);
    const audit = await http().get(`/v1/audits/${third.body.id}`).set('Authorization', await as(SURVEYOR)).expect(200);
    expect(audit.body.findings).toEqual([expect.objectContaining({ question: keys[0], severity: 'Minor' })]);
    await http().put(url).set('Authorization', await as(SURVEYOR)).send({ severity: 'Bad' }).expect(400);
    await http().put(url).set('Authorization', await as(SURVEYOR)).send({}).expect(400);
    await http().put(url).set('Authorization', await as(SURVEYOR)).send({ severity: null }).expect(200);
    expect((await http().get(`/v1/audits/${third.body.id}`).set('Authorization', await as(SURVEYOR)).expect(200)).body.findings).toEqual([]);
    await http().put(`/v1/audits/${third.body.id}/findings/NOPE-1`).set('Authorization', await as(SURVEYOR)).send({ severity: 'Minor' }).expect(400);
    expect(await a.t.prisma.auditLog.count({ where: { action: { in: ['finding.raise', 'finding.severity', 'finding.withdraw'] } } })).toBeGreaterThanOrEqual(3);
  });

  it('shows the client response and the closing note on the audit, and closes a responded finding', async () => {
    const audit = await a.t.prisma.audit.findFirstOrThrow({ where: { findings: { some: { status: 'Closed' } } } });
    const mk = await a.t.prisma.finding.create({ data: { scheme: 'sea', auditId: audit.id, severity: 'Minor', text: 'Logbook gap', status: 'Responded', response: 'Logbook completed and signed.', respondedAt: new Date() } });
    const before = await http().get(`/v1/audits/${audit.id}`).set('Authorization', await as(MANAGER)).expect(200);
    expect(before.body.findings.find((f: { id: string }) => f.id === mk.id)).toMatchObject({ status: 'Responded', response: 'Logbook completed and signed.' });
    await http().post(`/v1/findings/${mk.id}/close`).set('Authorization', await as(MANAGER)).send({ note: 'x' }).expect(400);
    await http().post(`/v1/findings/${mk.id}/close`).set('Authorization', await as(MANAGER)).send({ note: 'Evidence accepted' }).expect(200);
    const after = await http().get(`/v1/audits/${audit.id}`).set('Authorization', await as(MANAGER)).expect(200);
    expect(after.body.findings.find((f: { id: string }) => f.id === mk.id)).toMatchObject({ status: 'Closed', closedNote: 'Evidence accepted', response: 'Logbook completed and signed.' });
    await http().post(`/v1/findings/${mk.id}/close`).set('Authorization', await as(MANAGER)).send({ note: 'Again' }).expect(409);
  });

  it('lets a surveyor plan an audit for themselves', async () => {
    const res = await http().post('/v1/sea/audits').set('Authorization', await as(SURVEYOR)).send({ vesselId, auditType: auditType(), plannedDate: '2027-03-02' }).expect(201);
    expect(res.body).toMatchObject({ status: 'Planned', auditorUserId: SURVEYOR, person: 'Rahul Menon' });
  });

  it('replaces a checklist with its new version on the start date, not when it is published', async () => {
    const ADMIN = newUserId();
    await a.addStaff({ userId: ADMIN, name: 'Ada Beheer', roles: ['admin'], schemes: ['sea', 'inland'] });
    // More than 100 days ahead where audits are planned: the tests above plan this ship on fixed dates, and a second audit on the same date is refused.
    const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
    const call = async (method: 'get' | 'post' | 'put', url: string, body?: object) => http()[method](url).set('Authorization', await as(ADMIN)).send(body);
    const { shipType } = await a.t.prisma.vessel.findUniqueOrThrow({ where: { id: vesselId }, include: { shipType: true } });
    const matrix = async () => (await call('get', '/v1/sea/matrix')).body as { cells: { shipType: string; auditType: string; checklistId: string }[]; scheduled: { checklistId: string; from: string }[] };
    const inUse = async () => (await matrix()).cells.find((c) => c.shipType === shipType.code && c.auditType === auditType())!.checklistId;
    // The administrator looks after the checklists; planning is done by the certification team.
    const plan = async (plannedDate: string) => (await http().post('/v1/sea/audits').set('Authorization', await as(MANAGER)).send({ vesselId, auditType: auditType(), plannedDate, notifyClient: false })).body.checklistId;
    const old = await inUse();
    const items = (await call('get', '/v1/sea/bank')).body.questions.filter((q: { scope: string }) => q.scope === 'ship').slice(0, 5).map((q: { id: string }) => q.id);
    const body = { name: 'Ship survey', from: old, items, auditTypes: [auditType()], shipTypes: [shipType.code] };

    expect((await call('post', '/v1/sea/checklists', { ...body, startsOn: day(-1) })).status).toBe(400);
    const made = await call('post', '/v1/sea/checklists', { ...body, startsOn: day(130) });
    expect(made.status).toBe(201);
    expect(made.body.auditTypes).toEqual([auditType()]);
    const next = made.body.id;
    // Until the date the old version stays; the planned date of an audit decides which one it gets.
    expect(await inUse()).toBe(old);
    expect((await matrix()).scheduled).toMatchObject([{ checklistId: next, from: day(130) }]);
    expect(await plan(day(129))).toBe(old);
    expect(await plan(day(130))).toBe(next);

    // The date can be moved, or called off.
    expect((await call('put', `/v1/sea/checklists/${next}/start`, { startsOn: day(-1) })).status).toBe(400);
    expect((await call('put', `/v1/sea/checklists/${next}/start`, {})).status).toBe(400);
    expect((await call('put', `/v1/sea/checklists/${next}/start`, { startsOn: day(160) })).status).toBe(200);
    expect(await plan(day(131))).toBe(old);
    expect((await call('put', `/v1/sea/checklists/${next}/start`, { startsOn: null })).status).toBe(200);
    expect((await matrix()).scheduled).toEqual([]);
    expect(await plan(day(161))).toBe(old);
    expect((await call('put', `/v1/sea/checklists/${next}/start`, { startsOn: day(5) })).status).toBe(404);

    // Once its date has come it is the version in use, until somebody assigns another by hand.
    const later = (await call('post', '/v1/sea/checklists', { ...body, startsOn: day(10) })).body.id;
    await a.t.prisma.assignmentChange.updateMany({ where: { checklistId: later }, data: { startsOn: new Date(`${day(-1)}T00:00:00Z`) } });
    expect(await inUse()).toBe(later);
    expect((await call('put', '/v1/sea/matrix', { shipType: shipType.code, auditType: auditType(), checklistId: old })).status).toBe(200);
    expect(await inUse()).toBe(old);
    // Without a date, or with today, it replaces the old version at once.
    const now = (await call('post', '/v1/sea/checklists', { ...body, startsOn: day(0) })).body.id;
    expect(await inUse()).toBe(now);

    // The versions share a key and say who published them. Deleting one deletes the checklist: it leaves the matrix, audits keep it.
    const mine = async () => (await call('get', '/v1/sea/checklists')).body.filter((c: { key: string }) => c.key === made.body.key) as { id: string; by: string | null; startsOn: string | null; removed: { on: string; by: string } | null }[];
    expect((await mine()).find((c) => c.id === now)).toMatchObject({ by: 'Ada Beheer', from: old, startsOn: day(0), removed: null });
    await call('post', '/v1/sea/checklists', { ...body, startsOn: day(20) });
    expect((await http().delete(`/v1/sea/checklists/${now}`).set('Authorization', await as(SURVEYOR))).status).toBe(403);
    expect((await http().delete(`/v1/sea/checklists/${now}`).set('Authorization', await as(ADMIN))).status).toBe(200);
    expect(await inUse()).toBeNull();
    expect((await matrix()).scheduled).toEqual([]);
    expect((await mine()).every((c) => c.removed?.by === 'Ada Beheer')).toBe(true);
    expect((await call('put', '/v1/sea/matrix', { shipType: shipType.code, auditType: auditType(), checklistId: now })).status).toBe(409);
    expect((await http().delete(`/v1/sea/checklists/${now}`).set('Authorization', await as(ADMIN))).status).toBe(409);
    expect((await call('get', `/v1/audits/${auditId}`)).body.checklistId).toBeTruthy();
  });
});
