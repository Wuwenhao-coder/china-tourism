import type { CostBreakdown, CostItem, Season } from './types';
import { costItemSchema, seasonSchema } from './validation';

export function calculateCost(items: CostItem[], season: Season, pax: number): CostBreakdown {
  if (!Number.isInteger(pax) || pax < 1) {
    throw new Error('游客人数必须是正整数');
  }

  const validatedItems = costItemSchema.array().parse(items);
  const validatedSeason = seasonSchema.parse(season);

  const fixedCost = validatedItems
    .filter((item) => item.billingRule === 'fixed')
    .reduce((sum, item) => sum + item.prices[validatedSeason] * item.quantity, 0);
  const variableUnitCost = validatedItems
    .filter((item) => item.billingRule === 'perTraveler')
    .reduce((sum, item) => sum + item.prices[validatedSeason] * item.quantity, 0);
  const totalCost = fixedCost + variableUnitCost * pax;

  return { fixedCost, variableUnitCost, totalCost, unitCost: totalCost / pax };
}
