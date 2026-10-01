import { asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auctions, bids } from '../src/db/schema.js';
import {
  bid,
  createAuction,
  createUsers,
  resetDatabase,
  startTestApp,
  type TestApp,
  type TestUser,
} from './helpers.js';

const BIDDERS = 40;

/**
 * The property that matters most in an auction: whatever order requests
 * arrive in and however they interleave, the stored history is a clean,
 * strictly increasing sequence, and nobody's accepted bid is lost.
 */
describe('bidding under concurrency', () => {
  let t: TestApp;
  let seller: TestUser;
  let bidders: TestUser[];

  beforeAll(async () => {
    t = await startTestApp();
  });
  afterAll(() => t.close());
  beforeEach(async () => {
    await resetDatabase(t.db);
    [seller, ...bidders] = (await createUsers(t, BIDDERS + 1)) as [TestUser, ...TestUser[]];
  });

  async function storedBids(auctionId: string) {
    return t.db
      .select({ seq: bids.seq, amountCents: bids.amountCents, bidderId: bids.bidderId })
      .from(bids)
      .where(eq(bids.auctionId, auctionId))
      .orderBy(asc(bids.seq));
  }

  async function storedAuction(auctionId: string) {
    const [row] = await t.db.select().from(auctions).where(eq(auctions.id, auctionId));
    return row!;
  }

  it('gives exactly one winner when everyone bids the same amount at once', async () => {
    const auction = await createAuction(t, seller, { startingPriceCents: 1_000 });

    const responses = await Promise.all(bidders.map((user) => bid(t, user, auction.id, 1_000)));

    const accepted = responses.filter((r) => r.status === 201);
    const rejected = responses.filter((r) => r.status === 409);
    expect(accepted).toHaveLength(1);
    expect(rejected).toHaveLength(BIDDERS - 1);
    for (const response of rejected) {
      expect(response.body).toMatchObject({ code: 'BID_TOO_LOW', details: { minBidCents: 1_100 } });
    }

    const row = await storedAuction(auction.id);
    expect(row.bidCount).toBe(1);
    expect(row.leadingBidderId).toBe(accepted[0]!.body.bid.bidder.id);
    expect(await storedBids(auction.id)).toHaveLength(1);
  });

  it('keeps a gap-free, strictly increasing history for racing distinct bids', async () => {
    const auction = await createAuction(t, seller, {
      startingPriceCents: 1_000,
      minIncrementCents: 100,
    });
    // Every amount clears the increment over every smaller one, then shuffle
    // so arrival order has nothing to do with amount order.
    const amounts = bidders.map((_, i) => 1_000 + i * 100);
    const shuffled = bidders
      .map((user, i) => ({ user, amount: amounts[i]!, order: Math.random() }))
      .sort((a, b) => a.order - b.order);

    const responses = await Promise.all(
      shuffled.map(({ user, amount }) => bid(t, user, auction.id, amount)),
    );
    const acceptedCount = responses.filter((r) => r.status === 201).length;
    expect(responses.every((r) => r.status === 201 || r.status === 409)).toBe(true);

    const history = await storedBids(auction.id);
    expect(history.map((b) => b.seq)).toEqual(history.map((_, i) => i + 1));
    for (let i = 1; i < history.length; i++) {
      expect(history[i]!.amountCents).toBeGreaterThanOrEqual(history[i - 1]!.amountCents + 100);
    }

    const row = await storedAuction(auction.id);
    const highest = Math.max(...amounts);
    // The highest bid can always clear the bar, so it must have been accepted,
    // and nothing can have been accepted after it.
    expect(row.currentPriceCents).toBe(highest);
    expect(history.at(-1)!.amountCents).toBe(highest);
    expect(row.bidCount).toBe(history.length);
    expect(acceptedCount).toBe(history.length);
  });
});
