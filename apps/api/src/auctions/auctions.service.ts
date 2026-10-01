import {
  ConflictException,
  ForbiddenException,
  HttpException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  ANTI_SNIPE_WINDOW_MS,
  ErrorCode,
  nextMinBidCents,
  type AuctionDto,
  type BidDto,
  type CreateAuctionInput,
  type PlaceBidResultDto,
} from '@bidstream/shared';
import { and, eq, ne, sql } from 'drizzle-orm';
import type { AuthUser } from '../auth/session.js';
import { DB, type Database } from '../db/db.module.js';
import type { Executor } from '../db/executor.js';
import { isUniqueViolation } from '../db/pg-errors.js';
import { auctions, bids } from '../db/schema.js';
import { notifyAuctionEvent } from '../realtime/auction-events.js';
import { toBidDto, toLiveState } from './auction.mapper.js';
import { AuctionQueries } from './auction.queries.js';

const notFound = () =>
  new NotFoundException({ code: ErrorCode.NotFound, message: 'Auction not found' });

@Injectable()
export class AuctionsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly queries: AuctionQueries,
  ) {}

  async create(seller: AuthUser, input: CreateAuctionInput): Promise<AuctionDto> {
    const id = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(auctions)
        .values({
          sellerId: seller.id,
          title: input.title,
          description: input.description,
          startingPriceCents: input.startingPriceCents,
          minIncrementCents: input.minIncrementCents,
          currentPriceCents: input.startingPriceCents,
          // Database time, not this process's clock: every instance agrees on it.
          endsAt: sql`now() + make_interval(mins => ${input.durationMinutes})`,
        })
        .returning({ id: auctions.id });
      await notifyAuctionEvent(tx, { type: 'created', auctionId: row!.id });
      return row!.id;
    });
    return (await this.queries.getAuction(id))!;
  }

  /**
   * Places a bid with a single conditional UPDATE: the row lock serialises
   * competing bidders, and Postgres re-checks the WHERE clause against the
   * latest committed row before applying it. Two people bidding the same
   * amount at the same millisecond get exactly one winner, with no
   * read-modify-write window in application code.
   */
  async placeBid(
    auctionId: string,
    bidder: AuthUser,
    amountCents: number,
    idempotencyKey: string,
  ): Promise<PlaceBidResultDto> {
    try {
      return await this.db.transaction(async (tx) => {
        // Retries of one request queue up here, behind the attempt that got
        // there first, and then see its committed bid. Without this, a retry
        // waiting on the auction's row lock would wake up to a price its own
        // first attempt had just raised, and be told it bid too low.
        await tx.execute(
          sql`SELECT pg_advisory_xact_lock(hashtextextended(${`bid:${bidder.id}:${idempotencyKey}`}, 0))`,
        );
        const earlier = await this.queries.findBidByIdempotencyKey(bidder.id, idempotencyKey, tx);
        if (earlier) return this.replay(earlier, auctionId, amountCents, tx);

        const [updated] = await tx
          .update(auctions)
          .set({
            currentPriceCents: amountCents,
            leadingBidderId: bidder.id,
            bidCount: sql`${auctions.bidCount} + 1`,
            // Anti-sniping: a late bid buys everyone else time to answer it.
            endsAt: sql`GREATEST(${auctions.endsAt}, now() + make_interval(secs => ${ANTI_SNIPE_WINDOW_MS / 1000}))`,
          })
          .where(
            and(
              eq(auctions.id, auctionId),
              eq(auctions.status, 'open'),
              sql`${auctions.endsAt} > now()`,
              ne(auctions.sellerId, bidder.id),
              sql`${amountCents} >= CASE WHEN ${auctions.bidCount} = 0
                    THEN ${auctions.startingPriceCents}
                    ELSE ${auctions.currentPriceCents} + ${auctions.minIncrementCents} END`,
            ),
          )
          .returning();

        if (!updated) throw await this.explainRejection(tx, auctionId, bidder.id);

        const [bid] = await tx
          .insert(bids)
          .values({
            auctionId,
            bidderId: bidder.id,
            amountCents,
            seq: updated.bidCount,
            idempotencyKey,
          })
          .returning();

        await notifyAuctionEvent(tx, { type: 'bid', auctionId, bidId: bid!.id });

        return {
          bid: toBidDto(bid!, bidder.displayName),
          auction: toLiveState(updated, bidder.displayName, null),
          replayed: false,
        };
      });
    } catch (error) {
      // The advisory lock should make this unreachable; the unique index is
      // what actually guarantees one bid per key, and if it ever fires we
      // still answer with the bid that won.
      if (isUniqueViolation(error, 'bids_bidder_idempotency_key')) {
        const winner = await this.queries.findBidByIdempotencyKey(bidder.id, idempotencyKey);
        if (winner) return this.replay(winner, auctionId, amountCents);
      }
      throw error;
    }
  }

  private async replay(
    earlier: BidDto,
    auctionId: string,
    amountCents: number,
    executor: Executor = this.db,
  ): Promise<PlaceBidResultDto> {
    if (earlier.auctionId !== auctionId || earlier.amountCents !== amountCents) {
      throw new UnprocessableEntityException({
        code: ErrorCode.IdempotencyKeyReused,
        message: 'This Idempotency-Key was already used for a different bid',
      });
    }
    const auction = await this.queries.getLiveState(auctionId, executor);
    return { bid: earlier, auction: auction!, replayed: true };
  }

  /** The UPDATE matched nothing; find out which rule the bid broke. */
  private async explainRejection(
    executor: Executor,
    auctionId: string,
    bidderId: string,
  ): Promise<HttpException> {
    const [auction] = await executor
      .select({
        sellerId: auctions.sellerId,
        status: auctions.status,
        isPastEnd: sql<boolean>`${auctions.endsAt} <= now()`,
        bidCount: auctions.bidCount,
        startingPriceCents: auctions.startingPriceCents,
        currentPriceCents: auctions.currentPriceCents,
        minIncrementCents: auctions.minIncrementCents,
      })
      .from(auctions)
      .where(eq(auctions.id, auctionId))
      .limit(1);

    if (!auction) return notFound();
    if (auction.sellerId === bidderId) {
      return new ForbiddenException({
        code: ErrorCode.OwnAuction,
        message: 'You cannot bid on your own auction',
      });
    }
    if (auction.status === 'closed' || auction.isPastEnd) {
      return new ConflictException({
        code: ErrorCode.AuctionClosed,
        message: 'This auction has already ended',
      });
    }
    // Either the bid was below the minimum all along, or another bid landed
    // first and raised it. The client learns the new minimum either way.
    return new ConflictException({
      code: ErrorCode.BidTooLow,
      message: 'Your bid is below the current minimum',
      details: { minBidCents: nextMinBidCents(auction) },
    });
  }
}
