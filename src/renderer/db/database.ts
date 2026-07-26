import Dexie, { type Table } from 'dexie';
import type { ProductRecord, PricingVersionRecord } from '../domain/library/types';
import type { SeasonalPrices } from '../domain/pricing/types';
import { migratePricingInput } from '../domain/library/migrations';
import { calculatePricing } from '../domain/pricing/calculator';
import { CANONICAL_CNY, migrateLegacyPricingCurrencies, normalizeCurrencyCode } from '../domain/pricing/currency';

export interface VehicleRecord {
  id: string;
  name: string;
  capacity: number;
  prices: SeasonalPrices;
  enabled: boolean;
}

export interface CostTemplateRecord {
  id: string;
  name: string;
  category?: string;
  note?: string;
  defaultRule: 'fixed' | 'perTraveler';
  enabled: boolean;
}

export interface PlatformRecord {
  id: string;
  name: string;
  feeRate: number;
  enabled: boolean;
}

export interface CurrencyRecord {
  code: string;
  name: string;
  symbol: string;
  cnyPerUnit: number;
  enabled: boolean;
}

const defaultCostTemplateDefinitions: ReadonlyArray<readonly [string, CostTemplateRecord['defaultRule']]> = [
  ['车辆费', 'fixed'],
  ['导游费', 'fixed'],
  ['门票费', 'perTraveler'],
  ['餐费', 'perTraveler'],
  ['保险费', 'perTraveler'],
  ['体验项目费', 'perTraveler'],
  ['停车费', 'fixed'],
  ['路桥费', 'fixed'],
  ['其他费用', 'perTraveler']
];

const defaultCostTemplates: CostTemplateRecord[] = defaultCostTemplateDefinitions.map(([name, defaultRule], index) => ({
  id: `cost-${index + 1}`,
  name,
  category: name,
  note: '',
  defaultRule,
  enabled: true
}));

const defaultPlatforms: PlatformRecord[] = [
  { id: 'direct', name: '直销', feeRate: 0, enabled: true }
];

const defaultCurrencies: CurrencyRecord[] = [
  { code: 'CNY', name: '人民币', symbol: '¥', cnyPerUnit: 1, enabled: true },
  { code: 'USD', name: '美元', symbol: '$', cnyPerUnit: 7.3, enabled: true },
  { code: 'JPY', name: '日元', symbol: '¥', cnyPerUnit: 0.049, enabled: true },
  { code: 'KRW', name: '韩元', symbol: '₩', cnyPerUnit: 0.0052, enabled: true }
];

class PricingDatabase extends Dexie {
  vehicles!: Table<VehicleRecord, string>;
  costTemplates!: Table<CostTemplateRecord, string>;
  platforms!: Table<PlatformRecord, string>;
  currencies!: Table<CurrencyRecord, string>;
  products!: Table<ProductRecord, string>;
  pricingVersions!: Table<PricingVersionRecord, string>;

  constructor() {
    super('china-tourism-pricing');
    this.version(1).stores({
      vehicles: 'id,name,enabled',
      costTemplates: 'id,name,enabled',
      platforms: 'id,name,enabled',
      currencies: 'code,enabled'
    });
    this.version(2).stores({
      vehicles: 'id,name,enabled',
      costTemplates: 'id,name,enabled',
      platforms: 'id,name,enabled',
      currencies: 'code,enabled',
      products: 'id,&code,name,archivedAt,updatedAt',
      pricingVersions: 'id,&[productId+versionNumber],productId,createdAt'
    });
    this.version(3).stores({
      vehicles: 'id,name,enabled',
      costTemplates: 'id,name,enabled',
      platforms: 'id,name,enabled',
      currencies: 'code,enabled',
      products: 'id,&code,name,archivedAt,updatedAt',
      pricingVersions: 'id,&[productId+versionNumber],productId,createdAt'
    }).upgrade(async (transaction) => {
      await transaction.table<CostTemplateRecord, string>('costTemplates').toCollection().modify((record) => {
        record.category ??= '';
        record.note ??= '';
      });

      const currencyTable = transaction.table<CurrencyRecord, string>('currencies');
      const legacyCurrencies = await currencyTable.toArray();
      const normalizedCurrencies = new Map<string, CurrencyRecord>();
      for (const record of legacyCurrencies) {
        const code = normalizeCurrencyCode(record.code);
        if (!code || normalizedCurrencies.has(code)) continue;
        normalizedCurrencies.set(code, code === CANONICAL_CNY.code
          ? { ...CANONICAL_CNY }
          : { ...record, code });
      }
      normalizedCurrencies.set(CANONICAL_CNY.code, { ...CANONICAL_CNY });
      await currencyTable.clear();
      await currencyTable.bulkPut([...normalizedCurrencies.values()]);

      await transaction.table<PricingVersionRecord, string>('pricingVersions').toCollection().modify((version) => {
        const legacyCurrencies = migrateLegacyPricingCurrencies(version.inputs.currencies);
        const inputs = migratePricingInput({ ...version.inputs, currencies: legacyCurrencies });
        try {
          const results = calculatePricing(inputs);
          version.inputs = inputs;
          version.results = results;
        } catch {
          // Preserve both sides of the original immutable snapshot if a now-invalid
          // legacy fee cannot be recalculated under the stricter current boundary.
        }
      });
    });
    this.on('populate', (transaction) =>
      Promise.all([
        transaction.table('costTemplates').bulkAdd(defaultCostTemplates),
        transaction.table('platforms').bulkAdd(defaultPlatforms),
        transaction.table('currencies').bulkAdd(defaultCurrencies)
      ])
    );
  }
}

export const db = new PricingDatabase();
