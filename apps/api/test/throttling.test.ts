import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resetDatabase, startTestApp, type TestApp } from './helpers.js';

describe('rate limiting', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await startTestApp({ THROTTLE_ENABLED: 'true' });
    await resetDatabase(t.db);
  });
  afterAll(() => t.close());

  it('slows down password guessing with the API error shape', async () => {
    const attempt = () =>
      t.http.post('/api/auth/login').send({ email: 'victim@example.com', password: 'guess-123' });

    // The auth routes allow 10 attempts a minute per client.
    for (let i = 0; i < 10; i++) await attempt().expect(401);
    const blocked = await attempt().expect(429);
    expect(blocked.body.code).toBe('RATE_LIMITED');
  });

  it('never limits the health check', async () => {
    for (let i = 0; i < 15; i++) await t.http.get('/api/health').expect(200);
  });
});
