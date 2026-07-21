import { expect, it } from 'vitest';
import { calculateCost } from '../../../src/renderer/domain/pricing/costs';

it('combines fixed and tourist-only costs', () => {
  const result = calculateCost([
    { id: 'vehicle', name: '车辆费', billingRule: 'fixed', quantity: 1, prices: { low: 2200, peak: 2400, superPeak: 2800 } },
    { id: 'ticket', name: '门票费', billingRule: 'perTraveler', quantity: 1, prices: { low: 80, peak: 80, superPeak: 100 } }
  ], 'peak', 10);

  expect(result).toEqual({ fixedCost: 2400, variableUnitCost: 80, totalCost: 3200, unitCost: 320 });
});
