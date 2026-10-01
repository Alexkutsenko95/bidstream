import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { AuctionDto } from '@bidstream/shared';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import { createApp } from '../src/app.factory.js';
import { AuthService } from '../src/auth/auth.service.js';
import { SESSION_COOKIE } from '../src/auth/session.js';
import { loadEnv, type Env } from '../src/config/env.js';
import { DB, type Database } from '../src/db/db.module.js';
import { users } from '../src/db/schema.js';

export interface TestApp {
  app: NestExpressApplication;
  url: string;
  db: Database;
  http: ReturnType<typeof request>;
  close: () => Promise<void>;
}

export async function startTestApp(overrides: Partial<Record<keyof Env, string>> = {}) {
  const env = loadEnv({
    NODE_ENV: 'test',
    DATABASE_URL: process.env.DATABASE_URL,
    JWT_SECRET: 'test-secret-that-is-long-enough-for-hs256',
    THROTTLE_ENABLED: 'false',
    // Tests close auctions explicitly; a background sweep would race them.
    AUCTION_CLOSE_INTERVAL_MS: '0',
    ...overrides,
  });
  const app = await createApp(env);
  await app.listen(0, '127.0.0.1');
  const { port } = app.getHttpServer().address() as AddressInfo;
  const url = `http://127.0.0.1:${port}`;
  return {
    app,
    url,
    db: app.get<Database>(DB),
    http: request(url),
    close: () => app.close(),
  } satisfies TestApp;
}

export async function resetDatabase(db: Database): Promise<void> {
  await db.execute(sql`TRUNCATE bids, auctions, users RESTART IDENTITY CASCADE`);
}

export interface TestUser {
  id: string;
  displayName: string;
  cookie: string;
}

/**
 * Inserts users directly and mints their session cookies, skipping the
 * deliberately slow password hash: the auth flow has its own tests.
 */
export async function createUsers(testApp: TestApp, count: number): Promise<TestUser[]> {
  const rows = await testApp.db
    .insert(users)
    .values(
      Array.from({ length: count }, (_, i) => ({
        email: `user-${i}-${randomUUID()}@example.com`,
        displayName: `User ${i}`,
        passwordHash: 'not-used-in-these-tests',
      })),
    )
    .returning();
  const auth = testApp.app.get(AuthService);
  return Promise.all(
    rows.map(async (row) => ({
      id: row.id,
      displayName: row.displayName,
      cookie: `${SESSION_COOKIE}=${await auth.issueToken(row)}`,
    })),
  );
}

export async function createAuction(
  testApp: TestApp,
  seller: TestUser,
  overrides: Partial<{
    startingPriceCents: number;
    minIncrementCents: number;
    durationMinutes: number;
  }> = {},
): Promise<AuctionDto> {
  const response = await testApp.http
    .post('/api/auctions')
    .set('Cookie', seller.cookie)
    .send({
      title: 'Test lot',
      description: 'For tests',
      startingPriceCents: 1_000,
      minIncrementCents: 100,
      durationMinutes: 10,
      ...overrides,
    })
    .expect(201);
  return response.body as AuctionDto;
}

export function bid(
  testApp: TestApp,
  user: TestUser,
  auctionId: string,
  amountCents: number,
  idempotencyKey: string = randomUUID(),
) {
  return testApp.http
    .post(`/api/auctions/${auctionId}/bids`)
    .set('Cookie', user.cookie)
    .set('Idempotency-Key', idempotencyKey)
    .send({ amountCents });
}

/** Moves an auction's end into the past, as if its time ran out. */
export async function expireAuction(db: Database, auctionId: string): Promise<void> {
  await db.execute(
    sql`UPDATE auctions SET ends_at = now() - interval '1 second' WHERE id = ${auctionId}`,
  );
}
