import { describe, expect, it } from 'vitest';
import {
  calculatePricing,
  type PricingInput
} from '../../../src/renderer/domain/pricing/calculator';

const baseInput: PricingInput = {
  capacity: 22,
  staffingMode: 'driverGuide',
  season: 'peak',
  benchmarkPax: 10,
  pricingMode: { kind: 'markup', rate: 0.2 },
  costs: [
    {
      id: 'fixed',
      name: 'Fixed cost',
      billingRule: 'fixed',
      quantity: 1,
      prices: { low: 3000, peak: 3000, superPeak: 3000 }
    },
    {
      id: 'variable',
      name: 'Per-traveler cost',
      billingRule: 'perTraveler',
      quantity: 1,
      prices: { low: 255, peak: 255, superPeak: 255 }
    }
  ],
  platforms: [{ id: 'klook', name: 'Klook', feeRate: 0.18 }],
  currencies: [{ code: 'USD', symbol: '$', cnyPerUnit: 7.3 }]
};

it('prices the approved example and finds eight-person break-even', () => {
  const result = calculatePricing(baseInput);

  expect(result.benchmarkUnitCost).toBe(555);
  expect(result.netUnitQuote).toBe(666);
  expect(result.platforms[0]?.cnyPrice).toBeCloseTo(812.19512195);
  expect(result.breakEvenPax).toBe(8);
  expect(result.tiers.find((tier) => tier.pax === 7)?.profit).toBe(-123);
  expect(result.tiers.find((tier) => tier.pax === 8)?.profit).toBe(288);
});

describe('pricing modes and effective sellable range', () => {
  it('generates capacity minus one tiers in driver-only mode', () => {
    const result = calculatePricing({
      ...baseInput,
      capacity: 14,
      staffingMode: 'driverOnly',
      benchmarkPax: 10
    });

    expect(result.maxSellable).toBe(13);
    expect(result.tiers).toHaveLength(13);
  });

  it('uses the manually selected fixed net unit quote without rounding', () => {
    const result = calculatePricing({
      ...baseInput,
      pricingMode: { kind: 'fixed', netUnitQuote: 699.1234 }
    });

    expect(result.netUnitQuote).toBe(699.1234);
    expect(result.platforms[0]?.cnyPrice).toBeCloseTo(699.1234 / 0.82, 10);
  });

  it('honors the custom maximum and reports no break-even point when every tier loses money', () => {
    const result = calculatePricing({
      ...baseInput,
      customMaxSellable: 6,
      benchmarkPax: 6,
      pricingMode: { kind: 'fixed', netUnitQuote: 200 }
    });

    expect(result.maxSellable).toBe(6);
    expect(result.tiers.map((tier) => tier.pax)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(result.breakEvenPax).toBeNull();
    expect(result.tiers.every((tier) => tier.status === 'loss')).toBe(true);
  });

  it('rejects a benchmark tier outside the effective sellable range', () => {
    expect(() => calculatePricing({ ...baseInput, benchmarkPax: 21 })).toThrow(
      '基准人数必须在1至20之间'
    );
  });
});

describe('platform and currency calculations', () => {
  it('uses each platform fee independently and converts with manually maintained rates', () => {
    const result = calculatePricing({
      ...baseInput,
      platforms: [
        { id: 'direct', name: 'Direct', feeRate: 0 },
        { id: 'klook', name: 'Klook', feeRate: 0.18 },
        { id: 'kkday', name: 'KKday', feeRate: 0.12 }
      ],
      currencies: [
        { code: 'USD', symbol: '$', cnyPerUnit: 7.3 },
        { code: 'JPY', symbol: '¥', cnyPerUnit: 0.05 }
      ]
    });

    expect(result.platforms[0]?.cnyPrice).toBe(666);
    expect(result.platforms[1]?.cnyPrice).toBeCloseTo(666 / 0.82, 10);
    expect(result.platforms[2]?.cnyPrice).toBeCloseTo(666 / 0.88, 10);
    expect(result.platforms[2]?.currencyPrices.USD).toBeCloseTo(666 / 0.88 / 7.3, 10);
    expect(result.platforms[2]?.currencyPrices.JPY).toBeCloseTo(666 / 0.88 / 0.05, 10);
  });

  it('accepts the shared maximum platform fee of exactly 99.99%', () => {
    const result = calculatePricing({
      ...baseInput,
      platforms: [{ id: 'max', name: 'Maximum fee', feeRate: 0.9999 }]
    });

    expect(result.platforms[0]?.cnyPrice).toBeCloseTo(6_660_000, 5);
  });
});

describe('input validation', () => {
  it.each([-0.01, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects an invalid markup rate of %s',
    (rate) => {
      expect(() =>
        calculatePricing({ ...baseInput, pricingMode: { kind: 'markup', rate } })
      ).toThrow('成本加价率必须是非负有限数');
    }
  );

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects an invalid fixed net quote of %s',
    (netUnitQuote) => {
      expect(() =>
        calculatePricing({
          ...baseInput,
          pricingMode: { kind: 'fixed', netUnitQuote }
        })
      ).toThrow('固定平台前净人均价必须是正的有限数');
    }
  );

  it.each([-0.01, 0.99991, 0.99999, 1, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects an invalid platform fee rate of %s',
    (feeRate) => {
      expect(() =>
        calculatePricing({
          ...baseInput,
          platforms: [{ id: 'bad', name: 'Bad platform', feeRate }]
        })
      ).toThrow('平台费率必须在0（含）到99.99%（含）之间');
    }
  );

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects an invalid exchange rate of %s',
    (cnyPerUnit) => {
      expect(() =>
        calculatePricing({
          ...baseInput,
          currencies: [{ code: 'USD', symbol: '$', cnyPerUnit }]
        })
      ).toThrow('核价汇率必须是正的有限数');
    }
  );
});
