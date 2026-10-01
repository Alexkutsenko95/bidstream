import type { PublicUserDto } from './auth.js';

// Plain types and constants only. Validation lives in schemas.ts, so code
// that just renders an auction does not pay for the validation library.

/** A bid inside this window before the end pushes the end back to now + window. */
export const ANTI_SNIPE_WINDOW_MS = 30_000;

export const MIN_STARTING_PRICE_CENTS = 100;
export const MAX_PRICE_CENTS = 100_000_000;
export const MAX_DURATION_MINUTES = 7 * 24 * 60;

export type AuctionStatus = 'open' | 'closed';

/**
 * The part of an auction that changes while people watch it. This is what
 * travels over the socket: small, and enough to redraw the price and the clock.
 */
export interface AuctionLiveState {
  id: string;
  status: AuctionStatus;
  currentPriceCents: number;
  /** Monotonic: every accepted bid adds one. Clients use it as a version. */
  bidCount: number;
  leadingBidder: PublicUserDto | null;
  winner: PublicUserDto | null;
  endsAt: string;
  closedAt: string | null;
  nextMinBidCents: number;
}

export interface AuctionDto extends AuctionLiveState {
  title: string;
  description: string;
  seller: PublicUserDto;
  startingPriceCents: number;
  minIncrementCents: number;
  createdAt: string;
}

export interface BidDto {
  id: string;
  auctionId: string;
  bidder: PublicUserDto;
  amountCents: number;
  /** Position of this bid in its auction, 1-based and gap-free. */
  seq: number;
  createdAt: string;
}

export interface AuctionDetailDto {
  auction: AuctionDto;
  /** Most recent first. */
  bids: BidDto[];
  /** Lets the client correct its countdown for clock skew. */
  serverNow: string;
}

export interface PlaceBidResultDto {
  bid: BidDto;
  auction: AuctionLiveState;
  /** True when the same Idempotency-Key was seen before and the original bid is returned. */
  replayed: boolean;
}

export function nextMinBidCents(auction: {
  bidCount: number;
  startingPriceCents: number;
  currentPriceCents: number;
  minIncrementCents: number;
}): number {
  return auction.bidCount === 0
    ? auction.startingPriceCents
    : auction.currentPriceCents + auction.minIncrementCents;
}
