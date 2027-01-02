import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { importIncentiveProviders, type SourceProvider } from '../src/database/import-incentive-providers';
import { createTestApp, newUserId, type TestApp } from './support/app';

const OFFICER = newUserId(), FINANCE = newUserId(), RESEARCH = newUserId(), SURVEYOR = newUserId(), INLAND = newUserId();
const port = { name: 'Test Harbour', kind: 'Port', incentive: '5% off\nport dues', shipTypes: ['Oil tankers'], amendments: true, email: 'dues@example.org', active: true };
const source: SourceProvider = { scheme: 'sea', kind: 'Port', name: 'Listed Port', incentive: '3% off', shipTypes: ['Bulk carriers'], country: 'Japan', address: null };

describe('incentive providers', { timeout: 90_000 }, () => {
  let a: TestApp;
  let id: string;
  const call = async (who: string, method: 'get' | 'post' | 'put', path: string, body?: object) => {
    const r = request(a.app.getHttpServer())[method](`/v1/${path}`).set('Authorization', `Bearer ${await a.token(who)}`);
    return body ? r.send(body) : r;
  };
  beforeAll(async () => {
    a = await createTestApp();
    await a.addStaff({ userId: OFFICER, name: 'Daan Smit', roles: ['cert-officer'], schemes: ['sea'] });
    await a.addStaff({ userId: FINANCE, name: 'Fenna Bos', roles: ['finance'], schemes: ['sea', 'inland'] });
    await a.addStaff({ userId: RESEARCH, name: 'Iris Kok', roles: ['research'], schemes: ['sea'] });
    await a.addStaff({ userId: SURVEYOR, name: 'Rahul Menon', roles: ['surveyor'], schemes: ['sea'] });
    await a.addStaff({ userId: INLAND, name: 'Femke Graaf', roles: ['cert-officer'], schemes: ['inland'] });
  }, 120_000);
  afterAll(() => a?.close());

  it('lets certificate staff and finance keep the list, and logs who changed it', async () => {
    const res = await call(OFFICER, 'post', 'sea/incentive-providers', { ...port, country: '  ', name: ' Test Harbour ' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ ...port, scheme: 'sea', version: 1, updatedBy: 'Daan Smit' });
    expect(res.body).not.toHaveProperty('country');
    id = res.body.id;
    const changed = await call(FINANCE, 'put', `incentive-providers/${id}`, { ...port, email: undefined, active: false, version: 1 });
    expect(changed.body).toMatchObject({ active: false, version: 2, updatedBy: 'Fenna Bos' });
    expect(changed.body).not.toHaveProperty('email');
    expect(await a.t.prisma.auditLog.count({ where: { entity: 'incentive-provider', entityId: id } })).toBe(2);
  });

  it('shows the list by role and workspace', async () => {
    expect((await call(RESEARCH, 'get', 'sea/incentive-providers')).body).toHaveLength(1);
    expect((await call(FINANCE, 'get', 'inland/incentive-providers')).body).toEqual([]);
    expect((await call(SURVEYOR, 'get', 'sea/incentive-providers')).status).toBe(403);
    expect((await call(RESEARCH, 'post', 'sea/incentive-providers', { ...port, name: 'Other' })).status).toBe(403);
    expect((await call(INLAND, 'get', 'sea/incentive-providers')).status).toBeGreaterThanOrEqual(403);
    expect((await call(INLAND, 'put', `incentive-providers/${id}`, { ...port, version: 2 })).status).toBe(404);
  });

  it('refuses a double name, an old version and wrong values', async () => {
    expect((await call(OFFICER, 'post', 'sea/incentive-providers', port)).status).toBe(409);
    expect((await call(OFFICER, 'put', `incentive-providers/${id}`, { ...port, version: 1 })).status).toBe(409);
    for (const wrong of [{ name: ' ' }, { kind: 'Bank' }, { email: 'no' }, { shipTypes: ['Yachts'] }]) expect((await call(OFFICER, 'post', 'sea/incentive-providers', { ...port, name: 'New', ...wrong })).status).toBe(400);
  });

  it('imports the website list, and leaves what is there alone', async () => {
    const on = new Date('2027-01-02T00:00:00Z'), p = a.t.prisma;
    expect(await importIncentiveProviders(p, [source], on, { dryRun: true })).toEqual({ added: 1, alreadyThere: 0 });
    expect(await importIncentiveProviders(p, [source, { ...source, scheme: 'inland', shipTypes: [] }], on)).toEqual({ added: 2, alreadyThere: 0 });
    expect(await importIncentiveProviders(p, [{ ...source, incentive: 'changed' }], on)).toEqual({ added: 0, alreadyThere: 1 });
    expect((await call(RESEARCH, 'get', 'sea/incentive-providers')).body.find((x: { name: string }) => x.name === 'Listed Port')).toMatchObject({ incentive: '3% off', country: 'Japan', amendments: false, active: true });
    await expect(importIncentiveProviders(p, [{ ...source, name: '' }], on)).rejects.toThrow('Nothing was added');
  });
});
