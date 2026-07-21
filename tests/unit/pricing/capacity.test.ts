import { describe, expect, it } from 'vitest';
import { resolveMaxSellable } from '../../../src/renderer/domain/pricing/capacity';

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
});
