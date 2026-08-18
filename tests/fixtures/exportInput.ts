import type { WorkbookExportInput } from '../../src/renderer/export/excel/buildPricingWorkbook';
import {
  calculatePricing,
  type PricingInput,
  type PricingResult
} from '../../src/renderer/domain/pricing/calculator';
import type { Season } from '../../src/renderer/domain/pricing/types';

const input: PricingInput = {
  capacity: 22,
  staffingMode: 'driverGuide',
  customMaxSellable: 20,
  vehicleSnapshot: {
    id: 'coach-22',
    name: '22座中巴',
    capacity: 22,
    defaultMaxSellable: 20,
    prices: { low: 2800, peak: 3000, superPeak: 3400 }
  },
  season: 'peak',
  benchmarkPax: 10,
  pricingMode: { kind: 'markup', rate: 0.2 },
  costs: [
    {
      id: 'fixed',
      name: '固定成本',
      category: '交通',
      note: '含司机',
      billingRule: 'fixed',
      quantity: 1,
      prices: { low: 2800, peak: 3000, superPeak: 3400 }
    },
    {
      id: 'variable',
      name: '人均成本',
      category: '门票',
      note: '按实结算',
      billingRule: 'perTraveler',
      quantity: 1,
      prices: { low: 235, peak: 255, superPeak: 285 }
    }
  ],
  platforms: [
    { id: 'direct', name: '直销', feeRate: 0 },
    { id: 'klook', name: 'Klook', feeRate: 0.18 }
  ],
  currencies: [
    { code: 'CNY', symbol: '¥', cnyPerUnit: 1 },
    { code: 'USD', symbol: '$', cnyPerUnit: 7.3 },
    { code: 'JPY', symbol: '¥', cnyPerUnit: 0.049 },
    { code: 'KRW', symbol: '₩', cnyPerUnit: 0.0052 },
    { code: 'EUR', symbol: '€', cnyPerUnit: 7.85 }
  ]
};

function calculateSeason(season: Season): PricingResult {
  return calculatePricing({ ...structuredClone(input), season });
}

const seasonResults = {
  low: calculateSeason('low'),
  peak: calculateSeason('peak'),
  superPeak: calculateSeason('superPeak')
};

export const FIXTURE_EXPORT_INPUT: WorkbookExportInput = {
  product: {
    id: 'p1',
    code: 'SH-DT-001',
    name: '上海市区精品一日游',
    tags: [],
    archivedAt: null,
    createdAt: '2026-07-21T00:00:00.000Z',
    updatedAt: '2026-07-21T00:00:00.000Z'
  },
  version: {
    id: 'v1',
    productId: 'p1',
    versionNumber: 1,
    name: '初始核价',
    description: '',
    createdAt: '2026-07-21T00:00:00.000Z',
    schemaVersion: 1,
    inputs: structuredClone(input),
    results: structuredClone(seasonResults.peak)
  },
  seasonResults
};
