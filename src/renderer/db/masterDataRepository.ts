import {
  db,
  type CostTemplateRecord,
  type CurrencyRecord,
  type PlatformRecord,
  type VehicleRecord
} from './database';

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
}

function validatePlatform(record: PlatformRecord): void {
  assertNonBlank(record.id, 'Platform id');
  assertNonBlank(record.name, 'Platform name');
  if (!Number.isFinite(record.feeRate) || record.feeRate < 0 || record.feeRate >= 1) {
    throw new Error('Platform fee rate must be greater than or equal to 0 and less than 1');
  }
}

function validateCurrency(record: CurrencyRecord): void {
  assertNonBlank(record.code, 'Currency code');
  assertNonBlank(record.name, 'Currency name');
  assertNonBlank(record.symbol, 'Currency symbol');
  if (!Number.isFinite(record.cnyPerUnit) || record.cnyPerUnit <= 0) {
    throw new Error('Exchange rate must be a positive finite number');
  }
}

export const masterDataRepository = {
  listVehicles: () => db.vehicles.orderBy('name').toArray(),
  async saveVehicle(record: VehicleRecord): Promise<string> {
    validateVehicle(record);
    return db.vehicles.put(structuredClone(record));
  },
  disableVehicle: (id: string) => db.vehicles.update(id, { enabled: false }),

  listCostTemplates: () => db.costTemplates.orderBy('name').toArray(),
  async saveCostTemplate(record: CostTemplateRecord): Promise<string> {
    validateCostTemplate(record);
    return db.costTemplates.put(structuredClone(record));
  },
  disableCostTemplate: (id: string) => db.costTemplates.update(id, { enabled: false }),

  listPlatforms: () => db.platforms.orderBy('name').toArray(),
  async savePlatform(record: PlatformRecord): Promise<string> {
    validatePlatform(record);
    return db.platforms.put(structuredClone(record));
  },
  disablePlatform: (id: string) => db.platforms.update(id, { enabled: false }),

  listCurrencies: () => db.currencies.orderBy('code').toArray(),
  async saveCurrency(record: CurrencyRecord): Promise<string> {
    validateCurrency(record);
    return db.currencies.put(structuredClone(record));
  },
  disableCurrency: (code: string) => db.currencies.update(code, { enabled: false })
};
