import { describe, expect, it } from 'vitest';
import {
  formatQuote,
  formatTierCny
} from '../../../src/renderer/domain/pricing/format';

describe('pricing display formats', () => {
  it('formats tier CNY values as rounded integers', () => {
    expect(formatTierCny(1234.56)).toBe('¥1,235');
  });

  it.each([
    ['CNY', '¥1,234.50'],
    ['USD', 'US$1,234.50'],
    ['JPY', 'JP¥1,234.50'],
    ['KRW', '₩1,234.50']
  ])('formats %s platform quotes with exactly two decimals', (currency, expected) => {
    expect(formatQuote(1234.5, currency)).toBe(expected);
  });
});
