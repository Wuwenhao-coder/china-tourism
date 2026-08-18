import { describe, expect, it } from 'vitest';
import { calculateCost } from '../../../src/renderer/domain/pricing/costs';
import type { CostItem, Season } from '../../../src/renderer/domain/pricing/types';

const standardItems: CostItem[] = [
  { id: 'vehicle', name: '车辆费', billingRule: 'fixed', quantity: 1, prices: { low: 2200, peak: 2400, superPeak: 2800 } },
  { id: 'ticket', name: '门票费', billingRule: 'perTraveler', quantity: 1, prices: { low: 80, peak: 80, superPeak: 100 } }
];

describe('calculateCost', () => {
  it('combines fixed and tourist-only costs', () => {
    const result = calculateCost(standardItems, 'peak', 10);

    expect(result).toEqual({ fixedCost: 2400, variableUnitCost: 80, totalCost: 3200, unitCost: 320 });
  });

  it.each<readonly [Season, number]>([
    ['low', 2280],
    ['peak', 2480],
    ['superPeak', 2900]
  ])('uses the %s seasonal prices', (season, expectedTotalCost) => {
    expect(calculateCost(standardItems, season, 1).totalCost).toBe(expectedTotalCost);
  });

  it('counts per-traveler costs for 20 tourists only, excluding driver and guide', () => {
    expect(calculateCost(standardItems, 'low', 20)).toEqual({
      fixedCost: 2200,
      variableUnitCost: 80,
      totalCost: 3800,
      unitCost: 190
    });
  });

  it.each([-1, NaN, Infinity])('rejects an invalid tourist count of %s', (pax) => {
    expect(() => calculateCost(standardItems, 'low', pax)).toThrow();
  });

  it.each([-1, 0, 1.5, NaN, Infinity])('rejects an invalid cost quantity of %s', (quantity) => {
    const items = [{ ...standardItems[0]!, quantity }] as unknown as CostItem[];

    expect(() => calculateCost(items, 'low', 1)).toThrow();
  });

  it.each([-1, NaN, Infinity])('rejects an invalid seasonal price of %s', (low) => {
    const items = [{ ...standardItems[0]!, prices: { ...standardItems[0]!.prices, low } }] as unknown as CostItem[];

    expect(() => calculateCost(items, 'low', 1)).toThrow();
  });

  it('rejects a cost item without all three seasonal prices', () => {
    const items = [{ ...standardItems[0]!, prices: { low: 2200, peak: 2400 } }] as unknown as CostItem[];

    expect(() => calculateCost(items, 'low', 1)).toThrow();
  });

  it('rejects an unknown season at runtime', () => {
    expect(() => calculateCost(standardItems, 'holiday' as Season, 1)).toThrow();
  });

  it('rejects an unknown billing rule at runtime', () => {
    const items = [{ ...standardItems[0]!, billingRule: 'perVehicle' }] as unknown as CostItem[];

    expect(() => calculateCost(items, 'low', 1)).toThrow();
  });
});
