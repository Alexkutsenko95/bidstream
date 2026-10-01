import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { ENV, type Env } from '../config/env.js';
import { DB, type Database } from '../db/db.module.js';
import { auctions } from '../db/schema.js';
import { AUCTION_EVENTS_CHANNEL } from '../realtime/auction-events.js';

/**
 * Closes auctions whose time is up. Safe to run on every instance at once:
 * the UPDATE only matches rows that are still open, so each auction is
 * closed, and announced, exactly once no matter who gets there first.
 *
 * Bids never depend on this timer being punctual: placing a bid checks
 * ends_at itself, so a late sweep cannot let a late bid in.
 */
@Injectable()
export class AuctionCloser implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AuctionCloser.name);
  private timer: NodeJS.Timeout | undefined;
  private running = false;

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onModuleInit(): void {
    const interval = this.env.AUCTION_CLOSE_INTERVAL_MS;
    if (interval > 0) this.timer = setInterval(() => void this.tick(), interval);
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  async closeDueAuctions(): Promise<string[]> {
    const result = await this.db.execute<{ id: string }>(sql`
      WITH closed AS (
        UPDATE ${auctions}
        SET status = 'closed', closed_at = now(), winner_id = leading_bidder_id
        WHERE status = 'open' AND ends_at <= now()
        RETURNING id
      )
      SELECT id, pg_notify(
        ${AUCTION_EVENTS_CHANNEL},
        json_build_object('type', 'closed', 'auctionId', id)::text
      )
      FROM closed
    `);
    return result.rows.map((row) => row.id);
  }

  private async tick(): Promise<void> {
    // A slow sweep must not overlap the next one.
    if (this.running) return;
    this.running = true;
    try {
      const closed = await this.closeDueAuctions();
      if (closed.length > 0) this.logger.log(`Closed ${closed.length} auction(s)`);
    } catch (error) {
      this.logger.error(
        'Closing due auctions failed',
        error instanceof Error ? error.stack : error,
      );
    } finally {
      this.running = false;
    }
  }
}
