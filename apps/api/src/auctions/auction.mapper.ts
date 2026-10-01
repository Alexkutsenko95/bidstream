import {
  nextMinBidCents,
  type AuctionDto,
  type AuctionLiveState,
  type BidDto,
  type PublicUserDto,
} from '@bidstream/shared';
import type { AuctionRow, BidRow } from '../db/schema.js';

const user = (id: string | null, displayName: string | null): PublicUserDto | null =>
  id && displayName ? { id, displayName } : null;

export interface AuctionWithNames {
  auction: AuctionRow;
  sellerName: string;
  leaderName: string | null;
  winnerName: string | null;
}

export function toLiveState(
  auction: AuctionRow,
  leaderName: string | null,
  winnerName: string | null,
): AuctionLiveState {
  return {
    id: auction.id,
    status: auction.status,
    currentPriceCents: auction.currentPriceCents,
    bidCount: auction.bidCount,
    leadingBidder: user(auction.leadingBidderId, leaderName),
    winner: user(auction.winnerId, winnerName),
    endsAt: auction.endsAt.toISOString(),
    closedAt: auction.closedAt?.toISOString() ?? null,
    nextMinBidCents: nextMinBidCents(auction),
  };
}

export function toAuctionDto({
  auction,
  sellerName,
  leaderName,
  winnerName,
}: AuctionWithNames): AuctionDto {
  return {
    ...toLiveState(auction, leaderName, winnerName),
    title: auction.title,
    description: auction.description,
    seller: { id: auction.sellerId, displayName: sellerName },
    startingPriceCents: auction.startingPriceCents,
    minIncrementCents: auction.minIncrementCents,
    createdAt: auction.createdAt.toISOString(),
  };
}

export function toBidDto(bid: BidRow, bidderName: string): BidDto {
  return {
    id: bid.id,
    auctionId: bid.auctionId,
    bidder: { id: bid.bidderId, displayName: bidderName },
    amountCents: bid.amountCents,
    seq: bid.seq,
    createdAt: bid.createdAt.toISOString(),
  };
}
