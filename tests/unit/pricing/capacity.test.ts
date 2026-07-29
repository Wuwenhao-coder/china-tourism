import { describe, expect, it } from 'vitest';
import { resolveMaxSellable } from '../../../src/renderer/domain/pricing/capacity';
import { pricingBoundsSchema } from '../../../src/renderer/domain/pricing/validation';

const validPricingBounds = {
  capacity: 22,
  staffingMode: 'driverGuide' as const,
  customMaxSellable: 20,
  benchmarkPax: 10,
  platformFeeRate: 0.1,
  exchangeRate: 7.2
};

describe('resolveMaxSellable', () => {
  it('defaults a 22-seat vehicle to 20 tourists', () => {
    expect(resolveMaxSellable(22, 'driverGuide')).toBe(20);
  });

  it('accepts a lower product limit', () => {
    expect(resolveMaxSellable(22, 'driverGuide', 16)).toBe(16);
  });

  it('rejects a value above capacity minus two', () => {
    expect(() => resolveMaxSellable(22, 'driverGuide', 21)).toThrow('最大可售人数不能超过20人');
  });

  it('rejects a vehicle capacity of two', () => {
    expect(() => resolveMaxSellable(2, 'driverGuide')).toThrow('车型核载人数必须大于2人');
  });

  it('rejects a custom maximum of zero', () => {
    expect(() => resolveMaxSellable(22, 'driverGuide', 0)).toThrow('最大可售人数必须是正整数');
  });

  it('reserves only the driver seat in driver-only mode', () => {
    expect(resolveMaxSellable(14, 'driverOnly')).toBe(13);
    expect(resolveMaxSellable(14, 'driverOnly', 10)).toBe(10);
  });

  it('still reserves driver and guide seats in driver-guide mode', () => {
    expect(resolveMaxSellable(14, 'driverGuide')).toBe(12);
    expect(() => resolveMaxSellable(14, 'driverGuide', 13))
      .toThrow('最大可售人数不能超过12人');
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

  it('accepts capacity minus one in driver-only schema mode', () => {
    const result = pricingBoundsSchema.safeParse({
      ...validPricingBounds,
      capacity: 14,
      staffingMode: 'driverOnly',
      customMaxSellable: 13
    });

    expect(result.success).toBe(true);
  });
});
