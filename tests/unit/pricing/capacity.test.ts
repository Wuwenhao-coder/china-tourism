import { describe, expect, it } from 'vitest';
import { resolveMaxSellable } from '../../../src/renderer/domain/pricing/capacity';
import { pricingBoundsSchema } from '../../../src/renderer/domain/pricing/validation';

const validPricingBounds = {
  capacity: 22,
  customMaxSellable: 20,
  benchmarkPax: 10,
  platformFeeRate: 0.1,
  exchangeRate: 7.2
};

describe('resolveMaxSellable', () => {
  it('defaults a 22-seat vehicle to 20 tourists', () => {
    expect(resolveMaxSellable(22)).toBe(20);
  });

  it('accepts a lower product limit', () => {
    expect(resolveMaxSellable(22, 16)).toBe(16);
  });

  it('rejects a value above capacity minus two', () => {
    expect(() => resolveMaxSellable(22, 21)).toThrow('最大可售人数不能超过20人');
  });

  it('rejects a vehicle capacity of two', () => {
    expect(() => resolveMaxSellable(2)).toThrow('车型核载人数必须大于2人');
  });

  it('rejects a custom maximum of zero', () => {
    expect(() => resolveMaxSellable(22, 0)).toThrow('最大可售人数必须是正整数');
  });

  it('accepts a schema maximum equal to capacity minus driver and guide', () => {
    expect(pricingBoundsSchema.safeParse(validPricingBounds).success).toBe(true);
  });

  it('rejects a schema maximum above capacity minus driver and guide', () => {
    const result = pricingBoundsSchema.safeParse({ ...validPricingBounds, customMaxSellable: 21 });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(['customMaxSellable']);
    }
  });
});
