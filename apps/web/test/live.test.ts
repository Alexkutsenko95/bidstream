import type { AuctionDetailDto, AuctionDto, AuctionLiveState, BidDto } from '@bidstream/shared';
import { describe, expect, it } from 'vitest';
import { applyToDetail, applyToList, isNewer } from '../src/realtime/live';

const bidder = { id: 'u-bob', displayName: 'Bob' };

function live(overrides: Partial<AuctionLiveState> = {}): AuctionLiveState {
  return {
    id: 'a-1',
    status: 'open',
    currentPriceCents: 1_000,
    bidCount: 0,
    leadingBidder: null,
    winner: null,
    endsAt: '2026-10-01T12:00:00.000Z',
    closedAt: null,
    nextMinBidCents: 1_000,
    ...overrides,
  };
}

function auction(overrides: Partial<AuctionDto> = {}): AuctionDto {
  return {
    ...live(),
    title: 'Lamp',
    description: '',
    seller: { id: 'u-sam', displayName: 'Sam' },
    startingPriceCents: 1_000,
    minIncrementCents: 100,
    createdAt: '2026-10-01T11:00:00.000Z',
    ...overrides,
  };
}

function bid(seq: number): BidDto {
  return {
    id: `b-${seq}`,
    auctionId: 'a-1',
    bidder,
    amountCents: 1_000 + (seq - 1) * 100,
    seq,
    createdAt: '2026-10-01T11:30:00.000Z',
  };
}

function detail(bidCount: number): AuctionDetailDto {
  const bids = Array.from({ length: bidCount }, (_, i) => bid(bidCount - i));
  return {
    auction: auction({ bidCount, currentPriceCents: bids[0]?.amountCents ?? 1_000 }),
    bids,
    serverNow: '2026-10-01T11:30:00.000Z',
  };
}

describe('isNewer', () => {
  it('orders states by bid count', () => {
    expect(isNewer(live({ bidCount: 3 }), live({ bidCount: 2 }))).toBe(true);
    expect(isNewer(live({ bidCount: 2 }), live({ bidCount: 3 }))).toBe(false);
  });

  it('treats closing as newer than the same count still open', () => {
    expect(isNewer(live({ bidCount: 2, status: 'closed' }), live({ bidCount: 2 }))).toBe(true);
    expect(isNewer(live({ bidCount: 2 }), live({ bidCount: 2, status: 'closed' }))).toBe(false);
  });
});

describe('applyToDetail', () => {
  it('applies the next bid and prepends it to the feed', () => {
    const update = applyToDetail(detail(2), {
      reason: 'bid',
      auction: live({ bidCount: 3, currentPriceCents: 1_200, leadingBidder: bidder }),
      bid: bid(3),
    });
    expect(update.missedEvents).toBe(false);
    expect(update.next.auction.currentPriceCents).toBe(1_200);
    expect(update.next.bids.map((b) => b.seq)).toEqual([3, 2, 1]);
  });

  it('ignores a stale event that arrives after a newer snapshot', () => {
    const current = detail(5);
    const update = applyToDetail(current, {
      reason: 'bid',
      auction: live({ bidCount: 4, currentPriceCents: 1_300 }),
      bid: bid(4),
    });
    expect(update.next).toBe(current);
    expect(update.missedEvents).toBe(false);
  });

  it('ignores a duplicate delivery of the same bid', () => {
    const current = detail(3);
    const update = applyToDetail(current, {
      reason: 'bid',
      auction: current.auction,
      bid: bid(3),
    });
    expect(update.next).toBe(current);
  });

  it('notices a gap when an event was lost on the way', () => {
    const update = applyToDetail(detail(2), {
      reason: 'bid',
      auction: live({ bidCount: 4, currentPriceCents: 1_300 }),
      bid: bid(4),
    });
    // Bid 3 never arrived: the feed reads 4, 2, 1.
    expect(update.missedEvents).toBe(true);
  });

  it('applies a close without a bid', () => {
    const update = applyToDetail(detail(2), {
      reason: 'closed',
      auction: live({ bidCount: 2, status: 'closed', winner: bidder, currentPriceCents: 1_100 }),
    });
    expect(update.next.auction.status).toBe('closed');
    expect(update.next.auction.winner).toEqual(bidder);
    expect(update.missedEvents).toBe(false);
  });
});

describe('applyToList', () => {
  it('updates only the auction the event is about and keeps static fields', () => {
    const items = [auction({ id: 'a-1', title: 'Lamp' }), auction({ id: 'a-2', title: 'Chair' })];
    const next = applyToList(items, {
      reason: 'bid',
      auction: live({ id: 'a-1', bidCount: 1, currentPriceCents: 1_000 }),
    });
    expect(next[0]).toMatchObject({ title: 'Lamp', bidCount: 1 });
    expect(next[1]).toBe(items[1]);
  });

  it('returns the same array when nothing changed, so React can skip work', () => {
    const items = [auction({ bidCount: 2 })];
    expect(applyToList(items, { reason: 'bid', auction: live({ bidCount: 1 }) })).toBe(items);
  });
});
