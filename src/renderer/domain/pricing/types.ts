export type Season = 'low' | 'peak' | 'superPeak';

export type BillingRule = 'fixed' | 'perTraveler';

export type SeasonalPrices = Record<Season, number>;

export interface CostItem {
  id: string;
  name: string;
  category?: string;
  note?: string;
  billingRule: BillingRule;
  quantity: number;
  prices: SeasonalPrices;
}

export interface CostBreakdown {
  fixedCost: number;
  variableUnitCost: number;
  totalCost: number;
  unitCost: number;
}
