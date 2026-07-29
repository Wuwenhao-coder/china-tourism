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
    ['CNY', '1,234.50'],
    ['USD', '1,234.50'],
    ['JPY', '1,234.50'],
    ['KRW', '1,234.50']
  ])('formats %s platform quotes without a currency symbol', (_currency, expected) => {
    expect(formatQuote(1234.5)).toBe(expected);
  });
});
