import Dexie, { type Table } from 'dexie';
import type { ProductRecord, PricingVersionRecord } from '../domain/library/types';
import type { SeasonalPrices } from '../domain/pricing/types';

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
