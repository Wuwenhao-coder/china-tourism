import { calculatePricing, type PricingInput, type VehicleSnapshot } from '../pricing/calculator';
import { normalizePricingCurrencies } from '../pricing/currency';
import type { PricingVersionRecord } from './types';
import { resolveVehicleDefaultMaxSellable } from './vehicleSnapshot';

export function migratePricingInput(input: PricingInput): PricingInput {
  const costs = input.costs.map((cost) => ({
    ...cost,
    category: cost.category ?? '',
    note: cost.note ?? ''
  }));
  return {
    ...structuredClone(input),
    staffingMode: input.staffingMode ?? 'driverGuide',
    vehicleSnapshot: input.vehicleSnapshot
      ? structuredClone(input.vehicleSnapshot)
      : deriveLegacyVehicleSnapshot(input),
    costs,
    currencies: normalizePricingCurrencies(input.currencies)
  };
}

export function migratePricingVersion(version: PricingVersionRecord): PricingVersionRecord {
  const needsMigration = !version.inputs.staffingMode ||
    !version.inputs.vehicleSnapshot ||
    version.inputs.costs.some((cost) => cost.category === undefined || cost.note === undefined) ||
    !currenciesAreCanonical(version.inputs);
  const inputs = migratePricingInput(version.inputs);
  return {
    ...structuredClone(version),
    inputs,
    results: needsMigration ? calculatePricing(inputs) : structuredClone(version.results)
  };
}

function currenciesAreCanonical(input: PricingInput): boolean {
  try {
    return JSON.stringify(normalizePricingCurrencies(input.currencies)) === JSON.stringify(input.currencies);
  } catch {
    return false;
  }
}

function deriveLegacyVehicleSnapshot(input: PricingInput): VehicleSnapshot {
  const vehicleCost = input.costs.find(({ id }) => id === 'vehicle-cost')
    ?? input.costs.find(({ name }) => isExactVehicleCostLabel(name));
  return {
    id: 'legacy-manual',
    name: '手动输入（旧版本）',
    capacity: input.capacity,
    defaultMaxSellable: resolveVehicleDefaultMaxSellable(input.capacity),
    prices: vehicleCost
      ? structuredClone(vehicleCost.prices)
      : { low: 0, peak: 0, superPeak: 0 }
  };
}

const legacyVehicleCostLabels = new Set([
  '车辆费',
  '车辆费用',
  '车费',
  'vehicle cost',
  'vehicle fee'
]);

function isExactVehicleCostLabel(value: string): boolean {
  const normalized = value.trim().toLowerCase().replace(/[\s_-]+/g, ' ');
  return legacyVehicleCostLabels.has(normalized);
}
