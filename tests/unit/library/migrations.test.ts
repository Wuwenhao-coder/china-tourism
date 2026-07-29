import { describe, expect, it } from 'vitest';
import { migratePricingInput } from '../../../src/renderer/domain/library/migrations';
import type { PricingInput } from '../../../src/renderer/domain/pricing/calculator';
import type { CostItem } from '../../../src/renderer/domain/pricing/types';

function legacyInput(costs: CostItem[]): PricingInput {
  return {
    capacity: 12,
    customMaxSellable: 10,
    season: 'peak',
    benchmarkPax: 8,
    pricingMode: { kind: 'markup', rate: 0.2 },
    costs,
    platforms: [{ id: 'direct', name: '直销', feeRate: 0 }],
    currencies: [{ code: 'CNY', symbol: '¥', cnyPerUnit: 1 }]
  } as unknown as PricingInput;
}

function fixedCost(id: string, name: string, low: number): CostItem {
  return {
    id,
    name,
    billingRule: 'fixed',
    quantity: 1,
    prices: { low, peak: low + 100, superPeak: low + 200 }
  };
}

describe('legacy vehicle snapshot migration', () => {
  it('defaults legacy inputs to driver and guide staffing', () => {
    const migrated = migratePricingInput(legacyInput([]));

    expect(migrated.staffingMode).toBe('driverGuide');
  });

  it('does not treat a parking fee as original vehicle master prices', () => {
    const migrated = migratePricingInput(legacyInput([
      fixedCost('parking', '停车费', 80)
    ]));

    expect(migrated.vehicleSnapshot?.prices).toEqual({
      low: 0,
      peak: 0,
      superPeak: 0
    });
  });

  it('always prefers the stable vehicle-cost id over name fallbacks', () => {
    const migrated = migratePricingInput(legacyInput([
      fixedCost('alias-first', '车辆费', 900),
      fixedCost('vehicle-cost', '停车费', 1600)
    ]));

    expect(migrated.vehicleSnapshot?.prices).toEqual({
      low: 1600,
      peak: 1700,
      superPeak: 1800
    });
  });

  it.each([
    ['车辆费', 1100],
    [' 车辆费用 ', 1200],
    ['Vehicle Cost', 1300],
    ['vehicle-fee', 1400]
  ])('accepts the deliberate exact vehicle-cost alias %s', (name, low) => {
    const migrated = migratePricingInput(legacyInput([
      fixedCost('legacy-label', name, low)
    ]));

    expect(migrated.vehicleSnapshot?.prices.low).toBe(low);
  });

  it.each(['停车费', '景区停车费', '车辆保险费', 'vehicle parking fee'])(
    'does not match incidental vehicle-cost substrings in %s',
    (name) => {
      const migrated = migratePricingInput(legacyInput([
        fixedCost('incidental-label', name, 880)
      ]));

      expect(migrated.vehicleSnapshot?.prices).toEqual({
        low: 0,
        peak: 0,
        superPeak: 0
      });
    }
  );
});
