import { describe, expect, it } from 'vitest';
import { formatRemaining } from '../src/lib/format';
import { IdempotencyKey } from '../src/lib/idempotency';

describe('formatRemaining', () => {
  it.each([
    [0, '0:00'],
    [-5_000, '0:00'],
    [400, '0:01'],
    [9_000, '0:09'],
    [247_000, '4:07'],
    [3 * 3_600_000 + 5 * 60_000, '3h 05m'],
    [2 * 86_400_000 + 4 * 3_600_000, '2d 4h'],
  ])('%i ms reads as %s', (ms, text) => {
    expect(formatRemaining(ms)).toBe(text);
  });
});

describe('IdempotencyKey', () => {
  it('reuses the key until the server gives a definite answer', () => {
    const key = new IdempotencyKey();
    const first = key.get();
    expect(key.get()).toBe(first);
    key.settle();
    expect(key.get()).not.toBe(first);
  });
});
