import type { CostBreakdown, CostItem, Season } from './types';

export function calculateCost(items: CostItem[], season: Season, pax: number): CostBreakdown {
  if (!Number.isInteger(pax) || pax < 1) {
    throw new Error('游客人数必须是正整数');
  }

  if (items.some((item) => item.quantity <= 0)) {
    throw new Error('成本数量必须大于0');
  }

  if (items.some((item) => Object.values(item.prices).some((price) => price < 0))) {
    throw new Error('成本单价不得为负数');
  }

  const fixedCost = items
    .filter((item) => item.billingRule === 'fixed')
    .reduce((sum, item) => sum + item.prices[season] * item.quantity, 0);
  const variableUnitCost = items
    .filter((item) => item.billingRule === 'perTraveler')
    .reduce((sum, item) => sum + item.prices[season] * item.quantity, 0);
  const totalCost = fixedCost + variableUnitCost * pax;

  return { fixedCost, variableUnitCost, totalCost, unitCost: totalCost / pax };
}
