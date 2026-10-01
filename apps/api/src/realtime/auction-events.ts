import { sql } from 'drizzle-orm';
import type { Executor } from '../db/executor.js';

/**
 * Postgres LISTEN/NOTIFY is the bus between API instances. A notification
 * sent inside a transaction is delivered only if that transaction commits,
 * so a rolled-back bid can never be announced.
 */
export const AUCTION_EVENTS_CHANNEL = 'auction_events';

export type AuctionNotification =
  | { type: 'created'; auctionId: string }
  | { type: 'bid'; auctionId: string; bidId: string }
  | { type: 'closed'; auctionId: string };

export async function notifyAuctionEvent(
  executor: Executor,
  notification: AuctionNotification,
): Promise<void> {
  await executor.execute(
    sql`SELECT pg_notify(${AUCTION_EVENTS_CHANNEL}, ${JSON.stringify(notification)})`,
  );
}

export function parseAuctionNotification(payload: string): AuctionNotification | null {
  try {
    const value = JSON.parse(payload) as Partial<AuctionNotification> & { bidId?: unknown };
    if (typeof value.auctionId !== 'string') return null;
    switch (value.type) {
      case 'created':
      case 'closed':
        return { type: value.type, auctionId: value.auctionId };
      case 'bid':
        return typeof value.bidId === 'string'
          ? { type: 'bid', auctionId: value.auctionId, bidId: value.bidId }
          : null;
      default:
        return null;
    }
  } catch {
    return null;
  }
}
