import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { hashPassword } from '../auth/password.js';
import * as schema from './schema.js';

/**
 * Demo data for trying the app locally. Every account shares one password,
 * printed when the script finishes. Refuses to run against a database that
 * already has users, so it can never touch real data.
 */
const DEMO_PASSWORD = process.env.SEED_PASSWORD ?? 'bidstream-demo';

const DEMO_USERS = [
  { email: 'sam@example.com', displayName: 'Sam Seller' },
  { email: 'bob@example.com', displayName: 'Bob Bidder' },
  { email: 'ann@example.com', displayName: 'Ann Collector' },
] as const;

const DEMO_AUCTIONS = [
  {
    title: 'Zenit-E film camera, 1978',
    description: 'Fully working, original Helios-44 lens, leather case. Ships from Kyiv.',
    startingPriceCents: 5_000,
    minIncrementCents: 500,
    minutes: 3,
  },
  {
    title: 'Mechanical keyboard, 65%, brass plate',
    description: 'Lubed linear switches, hot-swap PCB, PBT keycaps.',
    startingPriceCents: 12_000,
    minIncrementCents: 500,
    minutes: 20,
  },
  {
    title: 'Road bike, 54 cm aluminium frame',
    description: 'Shimano 105 groupset, serviced last month, new tyres.',
    startingPriceCents: 40_000,
    minIncrementCents: 1_000,
    minutes: 24 * 60,
  },
] as const;

export async function seed(databaseUrl: string): Promise<void> {
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 1 });
  const db = drizzle(pool, { schema });
  try {
    const [{ count }] = (
      await db.execute<{ count: number }>(sql`SELECT count(*)::int AS count FROM users`)
    ).rows as [{ count: number }];
    if (count > 0) {
      console.log('The database already has users; seeding skipped.');
      return;
    }

    const passwordHash = await hashPassword(DEMO_PASSWORD);
    const users = await db
      .insert(schema.users)
      .values(DEMO_USERS.map((user) => ({ ...user, passwordHash })))
      .returning();
    const [seller, bob, ann] = users as [schema.UserRow, schema.UserRow, schema.UserRow];

    const lots = await db
      .insert(schema.auctions)
      .values(
        DEMO_AUCTIONS.map((lot) => ({
          sellerId: seller.id,
          title: lot.title,
          description: lot.description,
          startingPriceCents: lot.startingPriceCents,
          minIncrementCents: lot.minIncrementCents,
          currentPriceCents: lot.startingPriceCents,
          endsAt: sql`now() + make_interval(mins => ${lot.minutes})`,
        })),
      )
      .returning({ id: schema.auctions.id });

    // A little history on the first lot, written the way the API writes it.
    const camera = lots[0];
    const opening = [
      { bidder: bob, amountCents: 5_000 },
      { bidder: ann, amountCents: 6_000 },
      { bidder: bob, amountCents: 7_250 },
    ];
    for (const [index, { bidder, amountCents }] of opening.entries()) {
      await db.insert(schema.bids).values({
        auctionId: camera!.id,
        bidderId: bidder.id,
        amountCents,
        seq: index + 1,
        idempotencyKey: `seed-${index + 1}`,
      });
    }
    await db
      .update(schema.auctions)
      .set({ currentPriceCents: 7_250, bidCount: opening.length, leadingBidderId: bob.id })
      .where(sql`${schema.auctions.id} = ${camera!.id}`);

    console.log(`Seeded ${users.length} users and ${DEMO_AUCTIONS.length} auctions.`);
    console.log(`Sign in as any of: ${DEMO_USERS.map((u) => u.email).join(', ')}`);
    console.log(`Password for all of them: ${DEMO_PASSWORD}`);
  } finally {
    await pool.end();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL is not set');
    process.exit(1);
  }
  await seed(url);
}
