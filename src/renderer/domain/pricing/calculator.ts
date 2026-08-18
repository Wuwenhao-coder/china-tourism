import { resolveMaxSellable } from './capacity';
import { calculateCost } from './costs';
import type { CostItem, Season } from './types';
import { isValidPlatformFeeRate } from './platformFee';
import type { StaffingMode } from './staffing';

export type PricingMode =
  | { kind: 'markup'; rate: number }
  | { kind: 'fixed'; netUnitQuote: number };

export interface PlatformInput {
  id: string;
  name: string;
  feeRate: number;
}

export interface CurrencyInput {
  code: string;
  symbol: string;
  cnyPerUnit: number;
}

export interface VehicleSnapshot {
  id: string;
  name: string;
  capacity: number;
  defaultMaxSellable: number;
  prices: import('./types').SeasonalPrices;
}

export interface PricingInput {
  capacity: number;
  staffingMode: StaffingMode;
  customMaxSellable?: number;
  vehicleSnapshot?: VehicleSnapshot;
  season: Season;
  benchmarkPax: number;
  pricingMode: PricingMode;
  costs: CostItem[];
  platforms: PlatformInput[];
  currencies: CurrencyInput[];
}

export interface TierResult {
  pax: number;
  totalCost: number;
  unitCost: number;
  netRevenue: number;
  profit: number;
  status: 'loss' | 'breakEven' | 'profit';
}

export interface PlatformResult {
  id: string;
  name: string;
  feeRate: number;
  cnyPrice: number;
  currencyPrices: Record<string, number>;
}

export interface PricingResult {
  maxSellable: number;
  benchmarkUnitCost: number;
  netUnitQuote: number;
  breakEvenPax: number | null;
  tiers: TierResult[];
  platforms: PlatformResult[];
}

export function calculatePricing(input: PricingInput): PricingResult {
  const maxSellable = resolveMaxSellable(
    input.capacity,
    input.staffingMode,
    input.customMaxSellable
  );

  if (
    !Number.isInteger(input.benchmarkPax) ||
    input.benchmarkPax < 1 ||
    input.benchmarkPax > maxSellable
  ) {
    throw new Error(`基准人数必须在1至${maxSellable}之间`);
  }

  if (
    input.pricingMode.kind === 'markup' &&
    (!Number.isFinite(input.pricingMode.rate) || input.pricingMode.rate < 0)
  ) {
    throw new Error('成本加价率必须是非负有限数');
  }

  if (
    input.pricingMode.kind === 'fixed' &&
    (!Number.isFinite(input.pricingMode.netUnitQuote) ||
      input.pricingMode.netUnitQuote <= 0)
  ) {
    throw new Error('固定平台前净人均价必须是正的有限数');
  }

  if (
    input.platforms.some(
      (platform) =>
        !isValidPlatformFeeRate(platform.feeRate)
    )
  ) {
    throw new Error('平台费率必须在0（含）到99.99%（含）之间');
  }

  if (
    input.currencies.some(
      (currency) =>
        !Number.isFinite(currency.cnyPerUnit) || currency.cnyPerUnit <= 0
    )
  ) {
    throw new Error('核价汇率必须是正的有限数');
  }

  const benchmarkUnitCost = calculateCost(
    input.costs,
    input.season,
    input.benchmarkPax
  ).unitCost;
  const netUnitQuote =
    input.pricingMode.kind === 'markup'
      ? benchmarkUnitCost * (1 + input.pricingMode.rate)
      : input.pricingMode.netUnitQuote;
  const tiers = Array.from({ length: maxSellable }, (_, index): TierResult => {
    const pax = index + 1;
    const cost = calculateCost(input.costs, input.season, pax);
    const netRevenue = pax * netUnitQuote;
    const profit = netRevenue - cost.totalCost;

    return {
      pax,
      totalCost: cost.totalCost,
      unitCost: cost.unitCost,
      netRevenue,
      profit,
      status: profit < 0 ? 'loss' : profit === 0 ? 'breakEven' : 'profit'
    };
  });
  const platforms = input.platforms.map((platform): PlatformResult => {
    const cnyPrice = netUnitQuote / (1 - platform.feeRate);

    return {
      ...platform,
      cnyPrice,
      currencyPrices: Object.fromEntries(
        input.currencies.map((currency) => [
          currency.code,
          cnyPrice / currency.cnyPerUnit
        ])
      )
    };
  });

  return {
    maxSellable,
    benchmarkUnitCost,
    netUnitQuote,
    breakEvenPax: tiers.find((tier) => tier.profit >= 0)?.pax ?? null,
    tiers,
    platforms
  };
}
