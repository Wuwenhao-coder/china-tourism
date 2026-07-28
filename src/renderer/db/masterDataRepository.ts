import {
  db,
  type CostTemplateRecord,
  type CurrencyRecord,
  type PlatformRecord,
  type VehicleRecord
} from './database';
import { assertValidPlatformFeeRate } from '../domain/pricing/platformFee';
import { CANONICAL_CNY, normalizeCurrencyCode } from '../domain/pricing/currency';

function assertNonBlank(value: string, label: string): void {
  if (!value.trim()) {
    throw new Error(`${label} is required`);
  }
}

function assertFiniteNonNegative(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${label} must be a finite non-negative number`);
  }
}

function validateVehicle(record: VehicleRecord): void {
  assertNonBlank(record.id, 'Vehicle id');
  assertNonBlank(record.name, 'Vehicle name');
  if (!Number.isInteger(record.capacity) || record.capacity <= 2) {
    throw new Error('Vehicle capacity must be an integer greater than 2');
  }
  assertFiniteNonNegative(record.prices.low, 'Low-season vehicle price');
  assertFiniteNonNegative(record.prices.peak, 'Peak-season vehicle price');
  assertFiniteNonNegative(record.prices.superPeak, 'Super-peak vehicle price');
}

function validateCostTemplate(record: CostTemplateRecord): void {
  assertNonBlank(record.id, 'Cost template id');
  assertNonBlank(record.name, 'Cost template name');
  if (record.defaultRule !== 'fixed' && record.defaultRule !== 'perTraveler') {
    throw new Error('Cost template rule must be fixed or perTraveler');
  }
  if ((record.category ?? '').length > 2_000 || (record.note ?? '').length > 2_000) {
    throw new Error('Cost template category and note are too long');
  }
}

function validatePlatform(record: PlatformRecord): void {
  assertNonBlank(record.id, 'Platform id');
  assertNonBlank(record.name, 'Platform name');
  assertValidPlatformFeeRate(record.feeRate);
}

function validateCurrency(record: CurrencyRecord): void {
  assertNonBlank(record.code, 'Currency code');
  assertNonBlank(record.name, 'Currency name');
  assertNonBlank(record.symbol, 'Currency symbol');
  if (!Number.isFinite(record.cnyPerUnit) || record.cnyPerUnit <= 0) {
    throw new Error('Exchange rate must be a positive finite number');
  }
}

function assertMutableCurrency(code: string): string {
  const normalized = normalizeCurrencyCode(code);
  if (normalized === CANONICAL_CNY.code) {
    throw new Error('CNY is reserved and immutable');
  }
  return normalized;
}

export const masterDataRepository = {
  listVehicles: () => db.vehicles.orderBy('name').toArray(),
  async saveVehicle(record: VehicleRecord): Promise<string> {
    validateVehicle(record);
    return db.vehicles.put(structuredClone(record));
  },
  setVehicleEnabled: (id: string, enabled: boolean) =>
    db.vehicles.update(id, { enabled }),
  disableVehicle: (id: string) => masterDataRepository.setVehicleEnabled(id, false),
  async deleteVehicle(id: string): Promise<void> {
    await db.vehicles.delete(id);
  },

  listCostTemplates: () => db.costTemplates.orderBy('name').toArray(),
  async saveCostTemplate(record: CostTemplateRecord): Promise<string> {
    validateCostTemplate(record);
    return db.costTemplates.put(structuredClone({
      ...record,
      category: record.category ?? '',
      note: record.note ?? ''
    }));
  },
  setCostTemplateEnabled: (id: string, enabled: boolean) =>
    db.costTemplates.update(id, { enabled }),
  disableCostTemplate: (id: string) => masterDataRepository.setCostTemplateEnabled(id, false),
  async deleteCostTemplate(id: string): Promise<void> {
    await db.costTemplates.delete(id);
  },

  listPlatforms: () => db.platforms.orderBy('name').toArray(),
  async savePlatform(record: PlatformRecord): Promise<string> {
    validatePlatform(record);
    return db.platforms.put(structuredClone(record));
  },
  setPlatformEnabled: (id: string, enabled: boolean) =>
    db.platforms.update(id, { enabled }),
  disablePlatform: (id: string) => masterDataRepository.setPlatformEnabled(id, false),
  async deletePlatform(id: string): Promise<void> {
    await db.platforms.delete(id);
  },

  listCurrencies: () => db.currencies.orderBy('code').toArray(),
  async saveCurrency(record: CurrencyRecord): Promise<string> {
    const normalizedCode = normalizeCurrencyCode(record.code);
    if (normalizedCode === CANONICAL_CNY.code) {
      throw new Error('CNY is reserved and immutable');
    }
    const existing = (await db.currencies.toArray()).find(
      (candidate) => normalizeCurrencyCode(candidate.code) === normalizedCode
    );
    if (existing && existing.code !== record.code.trim()) {
      throw new Error('Currency code already exists');
    }
    const normalized = { ...record, code: normalizedCode };
    validateCurrency(normalized);
    return db.currencies.put(structuredClone(normalized));
  },
  async setCurrencyEnabled(code: string, enabled: boolean): Promise<number> {
    return db.currencies.update(assertMutableCurrency(code), { enabled });
  },
  disableCurrency: (code: string) => masterDataRepository.setCurrencyEnabled(code, false),
  async deleteCurrency(code: string): Promise<void> {
    await db.currencies.delete(assertMutableCurrency(code));
  }
};
