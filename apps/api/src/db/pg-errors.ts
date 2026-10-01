const UNIQUE_VIOLATION = '23505';

/**
 * Drizzle wraps driver errors, so the Postgres error may sit on `cause`.
 * Matching on the constraint name keeps us from mistaking one conflict for another.
 */
export function isUniqueViolation(error: unknown, constraint: string): boolean {
  for (let current: unknown = error; current; current = (current as { cause?: unknown }).cause) {
    const candidate = current as { code?: unknown; constraint?: unknown };
    if (candidate.code === UNIQUE_VIOLATION && candidate.constraint === constraint) return true;
  }
  return false;
}
