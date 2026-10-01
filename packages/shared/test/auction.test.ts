import { describe, expect, it } from 'vitest';
import { nextMinBidCents } from '../src/auction.js';
import { createAuctionSchema, registerSchema } from '../src/schemas.js';

describe('nextMinBidCents', () => {
  const base = { startingPriceCents: 1000, currentPriceCents: 1000, minIncrementCents: 50 };

  it('is the starting price before the first bid', () => {
    expect(nextMinBidCents({ ...base, bidCount: 0 })).toBe(1000);
  });

  it('is the current price plus the increment after that', () => {
    expect(nextMinBidCents({ ...base, bidCount: 3, currentPriceCents: 1500 })).toBe(1550);
  });
});

describe('createAuctionSchema', () => {
  it('rejects fractional cents', () => {
    const result = createAuctionSchema.safeParse({
      title: 'Lamp',
      startingPriceCents: 100.5,
      minIncrementCents: 10,
      durationMinutes: 5,
    });
    expect(result.success).toBe(false);
  });

  it('defaults the description and trims the title', () => {
    const parsed = createAuctionSchema.parse({
      title: '  Vintage lamp  ',
      startingPriceCents: 500,
      minIncrementCents: 50,
      durationMinutes: 5,
    });
    expect(parsed).toMatchObject({ title: 'Vintage lamp', description: '' });
  });
});

describe('registerSchema', () => {
  it('normalises the email so the unique index means what it says', () => {
    const parsed = registerSchema.parse({
      email: '  Ann@Example.COM ',
      password: 'correct horse',
      displayName: 'Ann',
    });
    expect(parsed.email).toBe('ann@example.com');
  });
});
