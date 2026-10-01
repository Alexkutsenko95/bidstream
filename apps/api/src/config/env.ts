import { z } from 'zod';

const booleanFromString = z
  .enum(['true', 'false', '1', '0'])
  .transform((value) => value === 'true' || value === '1');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(0).max(65535).default(3000),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  SESSION_TTL_HOURS: z.coerce
    .number()
    .int()
    .min(1)
    .max(24 * 30)
    .default(12),
  TRUST_PROXY: booleanFromString.default(false),
  /** Defaults to on in production. Off lets a local Docker run work over plain http. */
  COOKIE_SECURE: booleanFromString.optional(),
  THROTTLE_ENABLED: booleanFromString.default(true),
  /** 0 disables the background closer; tests drive it by hand. */
  AUCTION_CLOSE_INTERVAL_MS: z.coerce.number().int().min(0).default(1000),
});

export type Env = z.infer<typeof envSchema>;

export const ENV = Symbol('ENV');

/** Fails fast and names every broken variable, instead of crashing later on first use. */
export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment:\n${problems}`);
  }
  return result.data;
}
