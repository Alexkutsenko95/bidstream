import { ANTI_SNIPE_WINDOW_MS } from '@bidstream/shared';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AuctionCloser } from '../src/auctions/auction-closer.service.js';
import {
  bid,
  createAuction,
  createUsers,
  expireAuction,
  resetDatabase,
  startTestApp,
  type TestApp,
  type TestUser,
} from './helpers.js';

describe('auctions and bidding', () => {
  let t: TestApp;
  let seller: TestUser;
  let alice: TestUser;
  let bob: TestUser;

  beforeAll(async () => {
    t = await startTestApp();
  });
  afterAll(() => t.close());
  beforeEach(async () => {
    await resetDatabase(t.db);
    [seller, alice, bob] = (await createUsers(t, 3)) as [TestUser, TestUser, TestUser];
  });

  it('creates an auction whose end is set by the server', async () => {
    const before = Date.now();
    const auction = await createAuction(t, seller, { durationMinutes: 5 });
    const endsAt = Date.parse(auction.endsAt);
    expect(endsAt).toBeGreaterThanOrEqual(before + 5 * 60_000 - 2_000);
    expect(endsAt).toBeLessThanOrEqual(Date.now() + 5 * 60_000 + 2_000);
    expect(auction).toMatchObject({
      status: 'open',
      bidCount: 0,
      currentPriceCents: 1_000,
      nextMinBidCents: 1_000,
      seller: { id: seller.id },
    });
  });

  it('requires a session to create an auction', async () => {
    await t.http
      .post('/api/auctions')
      .send({ title: 'x', startingPriceCents: 100, minIncrementCents: 1, durationMinutes: 1 })
      .expect(401);
  });

  it('accepts the opening bid at the starting price, then requires the increment', async () => {
    const auction = await createAuction(t, seller);

    const first = await bid(t, alice, auction.id, 1_000).expect(201);
    expect(first.body).toMatchObject({
      replayed: false,
      bid: { seq: 1, amountCents: 1_000, bidder: { id: alice.id } },
      auction: { bidCount: 1, currentPriceCents: 1_000, nextMinBidCents: 1_100 },
    });

    const tooLow = await bid(t, bob, auction.id, 1_050).expect(409);
    expect(tooLow.body).toMatchObject({ code: 'BID_TOO_LOW', details: { minBidCents: 1_100 } });

    const second = await bid(t, bob, auction.id, 1_100).expect(201);
    expect(second.body.bid.seq).toBe(2);
  });

  it('does not let sellers bid on their own auction', async () => {
    const auction = await createAuction(t, seller);
    const response = await bid(t, seller, auction.id, 1_000).expect(403);
    expect(response.body.code).toBe('OWN_AUCTION');
  });

  it('insists on an Idempotency-Key', async () => {
    const auction = await createAuction(t, seller);
    const response = await t.http
      .post(`/api/auctions/${auction.id}/bids`)
      .set('Cookie', alice.cookie)
      .send({ amountCents: 1_000 })
      .expect(400);
    expect(response.body.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
  });

  it('replays a retried bid instead of placing it twice', async () => {
    const auction = await createAuction(t, seller);
    const key = 'retry-after-timeout-1';

    const original = await bid(t, alice, auction.id, 1_000, key).expect(201);
    const retry = await bid(t, alice, auction.id, 1_000, key).expect(200);

    expect(retry.body.replayed).toBe(true);
    expect(retry.body.bid.id).toBe(original.body.bid.id);
    const detail = await t.http.get(`/api/auctions/${auction.id}`).expect(200);
    expect(detail.body.auction.bidCount).toBe(1);
  });

  it('refuses to reuse a key for a different bid', async () => {
    const auction = await createAuction(t, seller);
    await bid(t, alice, auction.id, 1_000, 'same-key-twice').expect(201);
    const response = await bid(t, alice, auction.id, 2_000, 'same-key-twice').expect(422);
    expect(response.body.code).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('settles concurrent retries of the same request to one bid', async () => {
    const auction = await createAuction(t, seller);
    const responses = await Promise.all(
      Array.from({ length: 8 }, () => bid(t, alice, auction.id, 1_000, 'flaky-network-retry')),
    );
    const ids = new Set(responses.map((r) => r.body.bid?.id));
    expect(responses.map((r) => r.status).sort()).toEqual([200, 200, 200, 200, 200, 200, 200, 201]);
    expect(ids.size).toBe(1);
  });

  it('extends the end when a bid lands in the last seconds', async () => {
    const auction = await createAuction(t, seller);
    // Ten seconds left: inside the anti-sniping window.
    await t.db.execute(
      sql`UPDATE auctions SET ends_at = now() + interval '10 seconds' WHERE id = ${auction.id}`,
    );

    const response = await bid(t, alice, auction.id, 1_000).expect(201);
    const remaining = Date.parse(response.body.auction.endsAt) - Date.now();
    expect(remaining).toBeGreaterThan(ANTI_SNIPE_WINDOW_MS - 3_000);
    expect(remaining).toBeLessThanOrEqual(ANTI_SNIPE_WINDOW_MS + 1_000);
  });

  it('leaves a distant end alone', async () => {
    const auction = await createAuction(t, seller, { durationMinutes: 10 });
    const response = await bid(t, alice, auction.id, 1_000).expect(201);
    expect(response.body.auction.endsAt).toBe(auction.endsAt);
  });

  it('rejects bids after the end even before the closer has run', async () => {
    const auction = await createAuction(t, seller);
    await expireAuction(t.db, auction.id);
    const response = await bid(t, alice, auction.id, 1_000).expect(409);
    expect(response.body.code).toBe('AUCTION_CLOSED');
  });

  it('closes due auctions once, with the leading bidder as the winner', async () => {
    const auction = await createAuction(t, seller);
    await bid(t, alice, auction.id, 1_000).expect(201);
    await bid(t, bob, auction.id, 1_100).expect(201);
    await expireAuction(t.db, auction.id);

    const closer = t.app.get(AuctionCloser);
    expect(await closer.closeDueAuctions()).toEqual([auction.id]);
    expect(await closer.closeDueAuctions()).toEqual([]);

    const detail = await t.http.get(`/api/auctions/${auction.id}`).expect(200);
    expect(detail.body.auction).toMatchObject({
      status: 'closed',
      winner: { id: bob.id },
      currentPriceCents: 1_100,
    });
    expect(detail.body.bids.map((b: { seq: number }) => b.seq)).toEqual([2, 1]);
  });

  it('lists open auctions ending soonest first', async () => {
    const later = await createAuction(t, seller, { durationMinutes: 30 });
    const sooner = await createAuction(t, seller, { durationMinutes: 2 });
    const response = await t.http.get('/api/auctions').expect(200);
    expect(response.body.items.map((a: { id: string }) => a.id)).toEqual([sooner.id, later.id]);
    expect(typeof response.body.serverNow).toBe('string');
  });

  it('answers 404 for unknown and malformed ids alike', async () => {
    await t.http.get('/api/auctions/00000000-0000-4000-8000-000000000000').expect(404);
    await t.http.get('/api/auctions/not-a-uuid').expect(404);
  });
});
