import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from './support/app';

/** The register holds contact details, so it is only for people who signed in. It was open for the role preview until 24 December 2026. */
describe('the register without signing in', { timeout: 60_000 }, () => {
  let a: TestApp;
  const get = (path: string) => request(a.app.getHttpServer()).get(path);

  beforeAll(async () => { a = await createTestApp(); }, 150_000);
  afterAll(() => a?.close());

  it('has no open address', async () => {
    for (const scheme of ['sea', 'inland']) await get(`/v1/public/${scheme}/register`).expect(404);
  });

  it('asks for a sign-in on the staff addresses', async () => {
    for (const scheme of ['sea', 'inland']) for (const list of ['companies', 'vessels']) await get(`/v1/${scheme}/${list}`).expect(401);
  });
});
