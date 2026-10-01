import { describe, expect, it } from 'vitest';
import { centsToInput, formatMoney, parseMoneyToCents } from '../src/money.js';

describe('parseMoneyToCents', () => {
  it.each([
    ['12', 1200],
    ['12.5', 1250],
    ['12.50', 1250],
    ['12,05', 1205],
    ['  7.99 ', 799],
    ['0.01', 1],
  ])('parses %j as %i cents', (input, cents) => {
    expect(parseMoneyToCents(input)).toBe(cents);
  });

  it('never goes through floating point', () => {
    // 1.15 * 100 is 114.99999999999999 in IEEE 754.
    expect(parseMoneyToCents('1.15')).toBe(115);
  });

  it.each(['', 'abc', '-5', '1.234', '1,000.00', '1e3', '12.'])('rejects %j', (input) => {
    expect(parseMoneyToCents(input)).toBeNull();
  });
});

describe('centsToInput', () => {
  it('round-trips with parseMoneyToCents', () => {
    for (const cents of [0, 1, 99, 100, 1205, 123456]) {
      expect(parseMoneyToCents(centsToInput(cents))).toBe(cents);
    }
  });
});

describe('formatMoney', () => {
  it('formats cents as currency', () => {
    expect(formatMoney(123456)).toBe('$1,234.56');
  });
});
