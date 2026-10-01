import { Inject, Injectable } from '@nestjs/common';
import type { AuctionDto, AuctionLiveState, AuctionStatus, BidDto } from '@bidstream/shared';
import { and, asc, desc, eq } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { DB, type Database } from '../db/db.module.js';
import type { Executor } from '../db/executor.js';
import { auctions, bids, users } from '../db/schema.js';
import { toAuctionDto, toBidDto, toLiveState } from './auction.mapper.js';

const seller = alias(users, 'seller');
const leader = alias(users, 'leader');
const winner = alias(users, 'winner');

const LOBBY_LIMIT = 50;

/** Read side of auctions: every query that turns rows into DTOs lives here. */
@Injectable()
export class AuctionQueries {
  constructor(@Inject(DB) private readonly db: Database) {}

  private auctionsWithNames(executor: Executor) {
    return executor
      .select({
        auction: auctions,
        sellerName: seller.displayName,
        leaderName: leader.displayName,
        winnerName: winner.displayName,
      })
      .from(auctions)
      .innerJoin(seller, eq(seller.id, auctions.sellerId))
      .leftJoin(leader, eq(leader.id, auctions.leadingBidderId))
      .leftJoin(winner, eq(winner.id, auctions.winnerId));
  }

  async getAuction(id: string, executor: Executor = this.db): Promise<AuctionDto | null> {
    const [row] = await this.auctionsWithNames(executor).where(eq(auctions.id, id)).limit(1);
    return row ? toAuctionDto(row) : null;
  }

  async getLiveState(id: string, executor: Executor = this.db): Promise<AuctionLiveState | null> {
    const [row] = await this.auctionsWithNames(executor).where(eq(auctions.id, id)).limit(1);
    return row ? toLiveState(row.auction, row.leaderName, row.winnerName) : null;
  }

  async listAuctions(status: AuctionStatus): Promise<AuctionDto[]> {
    const rows = await this.auctionsWithNames(this.db)
      .where(eq(auctions.status, status))
      // Open: ending soonest first. Closed: most recently finished first.
      .orderBy(status === 'open' ? asc(auctions.endsAt) : desc(auctions.closedAt))
      .limit(LOBBY_LIMIT);
    return rows.map(toAuctionDto);
  }

  async getRecentBids(auctionId: string, limit: number): Promise<BidDto[]> {
    const rows = await this.db
      .select({ bid: bids, bidderName: users.displayName })
      .from(bids)
      .innerJoin(users, eq(users.id, bids.bidderId))
      .where(eq(bids.auctionId, auctionId))
      .orderBy(desc(bids.seq))
      .limit(limit);
    return rows.map((row) => toBidDto(row.bid, row.bidderName));
  }

  async getBid(bidId: string, executor: Executor = this.db): Promise<BidDto | null> {
    const [row] = await executor
      .select({ bid: bids, bidderName: users.displayName })
      .from(bids)
      .innerJoin(users, eq(users.id, bids.bidderId))
      .where(eq(bids.id, bidId))
      .limit(1);
    return row ? toBidDto(row.bid, row.bidderName) : null;
  }

  async findBidByIdempotencyKey(
    bidderId: string,
    key: string,
    executor: Executor = this.db,
  ): Promise<BidDto | null> {
    const [row] = await executor
      .select({ bid: bids, bidderName: users.displayName })
      .from(bids)
      .innerJoin(users, eq(users.id, bids.bidderId))
      .where(and(eq(bids.bidderId, bidderId), eq(bids.idempotencyKey, key)))
      .limit(1);
    return row ? toBidDto(row.bid, row.bidderName) : null;
  }
}
