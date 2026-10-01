/**
 * Money is always carried as an integer number of minor units (cents).
 * Floats never touch a price: 0.1 + 0.2 is not a bid anyone should accept.
 */

const formatters = new Map<string, Intl.NumberFormat>();

export function formatMoney(cents: number, currency = 'USD', locale = 'en-US'): string {
  const key = `${locale}:${currency}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, { style: 'currency', currency });
    formatters.set(key, formatter);
  }
  return formatter.format(cents / 100);
}

const AMOUNT_PATTERN = /^(\d{1,9})(?:[.,](\d{1,2}))?$/;

/**
 * Parses what a person types into a price field ("12", "12.5", "12,50")
 * into cents without going through floating point. Returns null for
 * anything that is not a plain non-negative amount with at most two decimals.
 */
export function parseMoneyToCents(input: string): number | null {
  const match = AMOUNT_PATTERN.exec(input.trim());
  if (!match) return null;
  const whole = Number(match[1]);
  const fraction = (match[2] ?? '').padEnd(2, '0');
  return whole * 100 + Number(fraction);
}

/** Formats cents for an editable input: 1250 -> "12.50". */
export function centsToInput(cents: number): string {
  const whole = Math.floor(cents / 100);
  const fraction = String(cents % 100).padStart(2, '0');
  return `${whole}.${fraction}`;
}
