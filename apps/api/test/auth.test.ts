import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SESSION_COOKIE } from '../src/auth/session.js';
import { resetDatabase, startTestApp, type TestApp } from './helpers.js';

const credentials = {
  email: 'Ann@Example.com',
  password: 'correct horse battery',
  displayName: 'Ann',
};

function sessionCookie(setCookie: string | string[] | undefined): string {
  const cookies = Array.isArray(setCookie) ? setCookie : [setCookie ?? ''];
  const session = cookies.find((cookie) => cookie.startsWith(`${SESSION_COOKIE}=`));
  if (!session) throw new Error('No session cookie was set');
  return session.split(';')[0]!;
}

describe('auth', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await startTestApp();
  });
  afterAll(() => t.close());
  beforeEach(() => resetDatabase(t.db));

  it('registers, sets an httpOnly session cookie and knows who you are', async () => {
    const registered = await t.http.post('/api/auth/register').send(credentials).expect(201);
    expect(registered.body).toMatchObject({ email: 'ann@example.com', displayName: 'Ann' });
    expect(registered.body).not.toHaveProperty('passwordHash');

    const setCookie = registered.headers['set-cookie'] as unknown as string[];
    expect(setCookie.join(';')).toMatch(/HttpOnly/i);
    expect(setCookie.join(';')).toMatch(/SameSite=Lax/i);

    const me = await t.http.get('/api/auth/me').set('Cookie', sessionCookie(setCookie)).expect(200);
    expect(me.body.id).toBe(registered.body.id);
  });

  it('refuses a second account with the same email, whatever the case', async () => {
    await t.http.post('/api/auth/register').send(credentials).expect(201);
    const duplicate = await t.http
      .post('/api/auth/register')
      .send({ ...credentials, email: 'ANN@example.COM' })
      .expect(409);
    expect(duplicate.body.code).toBe('EMAIL_TAKEN');
  });

  it('logs in with the right password and not with a wrong one', async () => {
    await t.http.post('/api/auth/register').send(credentials).expect(201);

    await t.http
      .post('/api/auth/login')
      .send({ email: credentials.email, password: credentials.password })
      .expect(200);

    const wrong = await t.http
      .post('/api/auth/login')
      .send({ email: credentials.email, password: 'not the password' })
      .expect(401);
    expect(wrong.body.code).toBe('INVALID_CREDENTIALS');
  });

  it('answers an unknown email exactly like a wrong password', async () => {
    const unknown = await t.http
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: 'whatever123' })
      .expect(401);
    expect(unknown.body.code).toBe('INVALID_CREDENTIALS');
  });

  it('rejects a tampered session', async () => {
    const response = await t.http
      .get('/api/auth/me')
      .set('Cookie', `${SESSION_COOKIE}=not.a.jwt`)
      .expect(401);
    expect(response.body.code).toBe('UNAUTHORIZED');
  });

  it('validates input with the shared schema', async () => {
    const response = await t.http
      .post('/api/auth/register')
      .send({ email: 'not-an-email', password: 'short', displayName: 'A' })
      .expect(400);
    expect(response.body.code).toBe('VALIDATION_FAILED');
    const paths = (response.body.details as { path: string }[]).map((d) => d.path).sort();
    expect(paths).toEqual(['displayName', 'email', 'password']);
  });
});
