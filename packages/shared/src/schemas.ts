import { z } from 'zod';
import {
  MAX_DURATION_MINUTES,
  MAX_PRICE_CENTS,
  MIN_STARTING_PRICE_CENTS,
  type AuctionStatus,
} from './auction.js';

/**
 * Every input the API accepts, validated by the same schemas on both sides.
 * Kept in its own module: with "sideEffects": false, a client bundle that
 * never validates anything leaves zod out entirely.
 */

// Normalise first, then validate: z.email() checks the format before any
// .trim() chained after it would run, so " ann@example.com" would be rejected.
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email('Enter a valid email address').max(254));

export const passwordSchema = z
  .string()
  .min(8, 'Use at least 8 characters')
  .max(128, 'Use at most 128 characters');

export const displayNameSchema = z
  .string()
  .trim()
  .min(2, 'Use at least 2 characters')
  .max(40, 'Use at most 40 characters');

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  displayName: displayNameSchema,
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const createAuctionSchema = z.object({
  title: z.string().trim().min(3, 'Use at least 3 characters').max(120),
  description: z.string().trim().max(2000).default(''),
  startingPriceCents: z.int().min(MIN_STARTING_PRICE_CENTS).max(MAX_PRICE_CENTS),
  minIncrementCents: z.int().min(1).max(MAX_PRICE_CENTS),
  // The server decides when the auction ends. Taking a duration instead of a
  // timestamp keeps the seller's clock out of it.
  durationMinutes: z.int().min(1).max(MAX_DURATION_MINUTES),
});
export type CreateAuctionInput = z.infer<typeof createAuctionSchema>;

export const placeBidSchema = z.object({
  amountCents: z.int().min(1).max(MAX_PRICE_CENTS),
});
export type PlaceBidInput = z.infer<typeof placeBidSchema>;

export const auctionStatusSchema = z.enum(['open', 'closed']) satisfies z.ZodType<AuctionStatus>;

export const listAuctionsQuerySchema = z.object({
  status: auctionStatusSchema.default('open'),
});
