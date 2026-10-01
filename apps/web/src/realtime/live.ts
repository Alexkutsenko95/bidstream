import type {
  AuctionDetailDto,
  AuctionDto,
  AuctionLiveState,
  AuctionUpdatedEvent,
} from '@bidstream/shared';

export const FEED_LIMIT = 20;

/**
 * Events can arrive late, twice, or out of order (a reconnect replays the
 * snapshot while an older event is still in flight). bidCount only ever
 * grows, so it works as a version: never let an older state overwrite a newer one.
 */
export function isNewer(incoming: AuctionLiveState, current: AuctionLiveState): boolean {
  if (incoming.bidCount !== current.bidCount) return incoming.bidCount > current.bidCount;
  return incoming.status === 'closed' && current.status === 'open';
}

export function mergeLive<T extends AuctionLiveState>(current: T, incoming: AuctionLiveState): T {
  return isNewer(incoming, current) ? { ...current, ...incoming } : current;
}

export interface DetailUpdate {
  next: AuctionDetailDto;
  /** The feed no longer lines up with the bid count: some event never reached us. */
  missedEvents: boolean;
}

export function applyToDetail(detail: AuctionDetailDto, event: AuctionUpdatedEvent): DetailUpdate {
  const auction = mergeLive(detail.auction, event.auction);
  let bids = detail.bids;
  if (event.bid && !bids.some((bid) => bid.id === event.bid!.id)) {
    bids = [event.bid, ...bids].sort((a, b) => b.seq - a.seq).slice(0, FEED_LIMIT);
  }
  // The newest bids we hold should be exactly bidCount, bidCount - 1, ...
  const expected = Math.min(auction.bidCount, FEED_LIMIT);
  const contiguous =
    bids.length >= expected &&
    bids.slice(0, expected).every((bid, i) => bid.seq === auction.bidCount - i);

  const changed = auction !== detail.auction || bids !== detail.bids;
  return {
    next: changed ? { ...detail, auction, bids } : detail,
    missedEvents: !contiguous,
  };
}

export function applyToList(items: AuctionDto[], event: AuctionUpdatedEvent): AuctionDto[] {
  let changed = false;
  const next = items.map((item) => {
    if (item.id !== event.auction.id) return item;
    const merged = mergeLive(item, event.auction);
    changed ||= merged !== item;
    return merged;
  });
  return changed ? next : items;
}
