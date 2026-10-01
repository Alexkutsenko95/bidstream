import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // Normalised to lower case by the API schema, so a plain unique index is enough.
    email: text('email').notNull(),
    passwordHash: text('password_hash').notNull(),
    displayName: text('display_name').notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('users_email_key').on(t.email)],
);

export const auctionStatus = pgEnum('auction_status', ['open', 'closed']);

export const auctions = pgTable(
  'auctions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sellerId: uuid('seller_id')
      .notNull()
      .references(() => users.id),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    startingPriceCents: integer('starting_price_cents').notNull(),
    minIncrementCents: integer('min_increment_cents').notNull(),
    currentPriceCents: integer('current_price_cents').notNull(),
    // Doubles as a version number: it only ever grows, by exactly one per accepted bid.
    bidCount: integer('bid_count').notNull().default(0),
    leadingBidderId: uuid('leading_bidder_id').references(() => users.id),
    status: auctionStatus('status').notNull().default('open'),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    winnerId: uuid('winner_id').references(() => users.id),
  },
  (t) => [
    // Serves both the lobby ("open, ending soonest") and the closer ("open and past due").
    index('auctions_status_ends_at_idx').on(t.status, t.endsAt),
    check(
      'auctions_prices_valid',
      sql`${t.startingPriceCents} > 0 AND ${t.minIncrementCents} > 0 AND ${t.currentPriceCents} >= ${t.startingPriceCents}`,
    ),
    check('auctions_bid_count_valid', sql`${t.bidCount} >= 0`),
    check(
      'auctions_closed_consistent',
      sql`(${t.status} = 'closed') = (${t.closedAt} IS NOT NULL)`,
    ),
  ],
);

export const bids = pgTable(
  'bids',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    auctionId: uuid('auction_id')
      .notNull()
      .references(() => auctions.id, { onDelete: 'cascade' }),
    bidderId: uuid('bidder_id')
      .notNull()
      .references(() => users.id),
    amountCents: integer('amount_cents').notNull(),
    seq: integer('seq').notNull(),
    idempotencyKey: text('idempotency_key').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // Gap-free ordering inside an auction; also the index behind "latest bids".
    uniqueIndex('bids_auction_seq_key').on(t.auctionId, t.seq),
    // A retried request with the same key can never create a second bid.
    uniqueIndex('bids_bidder_idempotency_key').on(t.bidderId, t.idempotencyKey),
    check('bids_amount_positive', sql`${t.amountCents} > 0`),
  ],
);

export type UserRow = typeof users.$inferSelect;
export type AuctionRow = typeof auctions.$inferSelect;
export type BidRow = typeof bids.$inferSelect;
