import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../../../src/renderer/db/database';
import { productRepository } from '../../../src/renderer/db/productRepository';
import { versionRepository } from '../../../src/renderer/db/versionRepository';
import { calculatePricing, type PricingInput } from '../../../src/renderer/domain/pricing/calculator';
import * as librarySchemas from '../../../src/renderer/domain/library/schemas';
import { PLAN_PACKAGE_V1_LIMITS } from '../../../src/renderer/domain/library/schemas';
import {
  decodePlanPackage,
  encodePlanPackage,
  exportPlanPackage,
  importPlanPackage,
  type TourPlanPackage
} from '../../../src/renderer/domain/exchange/planPackage';

function pricingInput(): PricingInput {
  return {
    capacity: 12,
    staffingMode: 'driverGuide',
    customMaxSellable: 10,
    vehicleSnapshot: {
      id: 'van-12',
      name: '12座商务车',
      capacity: 12,
      defaultMaxSellable: 10,
      prices: { low: 1600, peak: 1800, superPeak: 2200 }
    },
    season: 'peak',
    benchmarkPax: 8,
    pricingMode: { kind: 'markup', rate: 0.2 },
    costs: [{ id: 'coach', name: '车辆费', category: '交通', note: '含司机', billingRule: 'fixed', quantity: 1, prices: { low: 1600, peak: 1800, superPeak: 2200 } }],
    platforms: [{ id: 'ota', name: 'OTA', feeRate: 0.12 }],
    currencies: [{ code: 'CNY', symbol: '¥', cnyPerUnit: 1 }, { code: 'USD', symbol: '$', cnyPerUnit: 7.2 }]
  };
}

function planPackage(): TourPlanPackage {
  const inputs = pricingInput();
  return {
    format: 'china-tourism-plan',
    formatVersion: 1,
    exportedAt: '2026-07-21T00:00:00.000Z',
    product: {
      id: 'p1',
      code: 'SH-DT-001',
      name: '上海市区精品一日游',
      tags: ['城市'],
      archivedAt: null,
      createdAt: '2026-07-20T00:00:00.000Z',
      updatedAt: '2026-07-20T01:00:00.000Z'
    },
    versions: [{
      id: 'v1',
      productId: 'p1',
      versionNumber: 1,
      name: '首版',
      description: '完整快照',
      createdAt: '2026-07-20T01:00:00.000Z',
      schemaVersion: 1,
      inputs,
      results: calculatePricing(inputs)
    }]
  };
}

function withTwoVersions(): TourPlanPackage {
  const source = planPackage();
  source.versions.push({ ...structuredClone(source.versions[0]!), id: 'v2', versionNumber: 2, name: '第二版' });
  return source;
}

function multibyteOversizedPackage(): TourPlanPackage {
  const source = planPackage();
  const inputs: PricingInput = {
    ...pricingInput(),
    capacity: 3,
    customMaxSellable: 1,
    vehicleSnapshot: undefined,
    benchmarkPax: 1,
    costs: [],
    platforms: Array.from({ length: PLAN_PACKAGE_V1_LIMITS.maxPlatformsPerVersion }, (_, index) => ({
      id: `platform-${index}`,
      name: `平台${index}`,
      feeRate: index / 1_000
    })),
    currencies: Array.from({ length: PLAN_PACKAGE_V1_LIMITS.maxCurrenciesPerVersion }, (_, index) => ({
      code: `${'币'.repeat(720)}${index}`,
      symbol: '¥',
      cnyPerUnit: index + 1
    }))
  };
  source.versions[0]!.inputs = inputs;
  source.versions[0]!.results = calculatePricing(inputs);
  return source;
}

function unsafeEncode(value: TourPlanPackage): string {
  return JSON.stringify(value, null, 2);
}

beforeEach(async () => {
  await db.delete();
  await db.open();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await db.delete();
});

describe('versioned product plan packages', () => {
  it('migrates a legitimate v1 package missing vehicle and cost metadata while normalizing currencies', () => {
    const source = planPackage();
    const legacyInputs = source.versions[0]!.inputs as Omit<PricingInput, 'staffingMode'> & {
      staffingMode?: unknown;
      vehicleSnapshot?: unknown;
      costs: Array<Record<string, unknown>>;
    };
    delete legacyInputs.staffingMode;
    delete legacyInputs.vehicleSnapshot;
    delete legacyInputs.costs[0]!.category;
    delete legacyInputs.costs[0]!.note;
    legacyInputs.customMaxSellable = 8;
    legacyInputs.costs[0]!.prices = { low: 1650, peak: 1850, superPeak: 2250 };
    legacyInputs.currencies[0]!.code = 'cny';
    source.versions[0]!.results = calculatePricing(source.versions[0]!.inputs);

    const migrated = decodePlanPackage(unsafeEncode(source));
    expect(migrated.versions[0]!.inputs.staffingMode).toBe('driverGuide');
    expect(migrated.versions[0]!.inputs.vehicleSnapshot).toMatchObject({
      id: 'legacy-manual',
      capacity: 12,
      defaultMaxSellable: 10,
      prices: { low: 1650, peak: 1850, superPeak: 2250 }
    });
    expect(migrated.versions[0]!.inputs.customMaxSellable).toBe(8);
    expect(migrated.versions[0]!.inputs.costs[0]).toMatchObject({ category: '', note: '' });
    expect(migrated.versions[0]!.inputs.currencies.filter(({ code }) => code === 'CNY')).toHaveLength(1);
    expect(migrated.versions[0]!.results).toEqual(calculatePricing(migrated.versions[0]!.inputs));
  });

  it('migrates a legacy package with only parking cost to zero vehicle master prices', () => {
    const source = planPackage();
    delete source.versions[0]!.inputs.vehicleSnapshot;
    source.versions[0]!.inputs.costs = [{
      id: 'parking',
      name: '停车费',
      billingRule: 'fixed',
      quantity: 1,
      prices: { low: 80, peak: 100, superPeak: 120 }
    }];
    source.versions[0]!.results = calculatePricing(source.versions[0]!.inputs);

    const migrated = decodePlanPackage(unsafeEncode(source));

    expect(migrated.versions[0]!.inputs.vehicleSnapshot?.prices).toEqual({
      low: 0,
      peak: 0,
      superPeak: 0
    });
  });

  it('accepts a consistent modern vehicle snapshot while preserving product-specific vehicle cost overrides', () => {
    const source = planPackage();
    source.versions[0]!.inputs.customMaxSellable = 8;
    source.versions[0]!.inputs.costs[0]!.prices = { low: 1700.0000000001, peak: 1900, superPeak: 2300 };
    source.versions[0]!.results = calculatePricing(source.versions[0]!.inputs);

    const decoded = decodePlanPackage(unsafeEncode(source));

    expect(decoded.versions[0]!.inputs.vehicleSnapshot).toEqual({
      id: 'van-12',
      name: '12座商务车',
      capacity: 12,
      defaultMaxSellable: 10,
      prices: { low: 1600, peak: 1800, superPeak: 2200 }
    });
    expect(decoded.versions[0]!.inputs.costs[0]!.prices).toEqual({
      low: 1700.0000000001,
      peak: 1900,
      superPeak: 2300
    });
  });

  it.each([
    ['车型核载人数', (source: TourPlanPackage) => { source.versions[0]!.inputs.vehicleSnapshot!.capacity = 13; }],
    ['车型默认最大可售人数', (source: TourPlanPackage) => { source.versions[0]!.inputs.vehicleSnapshot!.defaultMaxSellable = 9; }]
  ])('在写库前拒绝与核价输入矛盾的现代%s快照', async (_field, mutate) => {
    const source = planPackage();
    mutate(source);

    await expect(importPlanPackage(unsafeEncode(source))).rejects.toThrow('方案文件业务数据不一致：车型快照与核价参数不一致');
    expect(await db.products.count()).toBe(0);
    expect(await db.pricingVersions.count()).toBe(0);
  });

  it('rejects case-insensitive currency duplicates and a non-canonical reserved CNY', () => {
    const duplicate = planPackage();
    duplicate.versions[0]!.inputs.currencies.push({ code: 'usd', symbol: '$', cnyPerUnit: 7.2 });
    duplicate.versions[0]!.results = calculatePricing(duplicate.versions[0]!.inputs);
    expect(() => decodePlanPackage(unsafeEncode(duplicate))).toThrow('方案文件业务数据不一致');

    const invalidCny = planPackage();
    invalidCny.versions[0]!.inputs.currencies[0]!.cnyPerUnit = 2;
    invalidCny.versions[0]!.results = calculatePricing(invalidCny.versions[0]!.inputs);
    expect(() => decodePlanPackage(unsafeEncode(invalidCny))).toThrow('方案文件业务数据不一致');
  });
  it('exports centralized version 1 safety limits for file, text, strings and nested collections', () => {
    expect(librarySchemas).toHaveProperty('PLAN_PACKAGE_V1_LIMITS');
    const limits = (librarySchemas as Record<string, unknown>).PLAN_PACKAGE_V1_LIMITS as Record<string, number>;
    expect(limits).toMatchObject({
      maxFileBytes: expect.any(Number),
      maxTextCharacters: expect.any(Number),
      maxVersions: expect.any(Number),
      maxStringLength: expect.any(Number),
      maxCostsPerVersion: expect.any(Number),
      maxPlatformsPerVersion: expect.any(Number),
      maxCurrenciesPerVersion: expect.any(Number),
      maxTiersPerVersion: expect.any(Number),
      maxResultPlatformsPerVersion: expect.any(Number),
      maxCurrencyPricesPerPlatform: expect.any(Number)
    });
    expect(Object.isFrozen(limits)).toBe(true);
  });

  it('round-trips the complete versioned package with deterministic top-level keys', () => {
    const source = planPackage();
    const encoded = encodePlanPackage(source);

    expect(Object.keys(JSON.parse(encoded))).toEqual(['format', 'formatVersion', 'exportedAt', 'product', 'versions']);
    expect(encoded).toContain('\n  "formatVersion": 1,');
    expect(decodePlanPackage(encoded)).toEqual(source);
  });

  it('rejects corrupt JSON and an unsupported package version', () => {
    expect(() => decodePlanPackage('{not-json')).toThrow('方案文件不是有效的 JSON');
    expect(() => decodePlanPackage('{"format":"china-tourism-plan","formatVersion":2}')).toThrow('方案文件版本不受支持');
  });

  it('rejects text beyond the versioned character limit before parsing or writing', async () => {
    await expect(importPlanPackage(' '.repeat(PLAN_PACKAGE_V1_LIMITS.maxTextCharacters + 1))).rejects.toThrow('文件过大或内容异常');
    expect(await db.products.count()).toBe(0);
    expect(await db.pricingVersions.count()).toBe(0);
  });

  it('rejects a multibyte package over the UTF-8 byte limit across encode, decode and import', async () => {
    const source = multibyteOversizedPackage();
    const text = unsafeEncode(source);

    expect(text.length).toBeLessThanOrEqual(PLAN_PACKAGE_V1_LIMITS.maxTextCharacters);
    expect(new TextEncoder().encode(text).byteLength).toBeGreaterThan(PLAN_PACKAGE_V1_LIMITS.maxFileBytes);
    expect(() => encodePlanPackage(source)).toThrow('文件过大或内容异常');
    expect(() => decodePlanPackage(text)).toThrow('文件过大或内容异常');
    await expect(importPlanPackage(text)).rejects.toThrow('文件过大或内容异常');
    expect(await db.products.count()).toBe(0);
    expect(await db.pricingVersions.count()).toBe(0);
  });

  it('rejects too many versions and overlong strings before writing', async () => {
    const tooManyVersions = planPackage();
    tooManyVersions.versions = Array.from({ length: PLAN_PACKAGE_V1_LIMITS.maxVersions + 1 }, (_, index) => ({
      ...structuredClone(tooManyVersions.versions[0]!),
      id: `v-${index + 1}`,
      versionNumber: index + 1
    }));
    const overlongName = planPackage();
    overlongName.product.name = '超'.repeat(PLAN_PACKAGE_V1_LIMITS.maxStringLength + 1);

    await expect(importPlanPackage(encodePlanPackage(tooManyVersions))).rejects.toThrow('文件过大或内容异常');
    await expect(importPlanPackage(encodePlanPackage(overlongName))).rejects.toThrow('文件过大或内容异常');
    expect(await db.products.count()).toBe(0);
    expect(await db.pricingVersions.count()).toBe(0);
  });

  it('caps capacity before integrity recalculation can allocate an oversized tier set', async () => {
    const source = planPackage();
    source.versions[0]!.inputs.capacity = PLAN_PACKAGE_V1_LIMITS.maxTiersPerVersion + 3;
    delete source.versions[0]!.inputs.customMaxSellable;

    await expect(importPlanPackage(encodePlanPackage(source))).rejects.toThrow('文件过大或内容异常');
    expect(await db.products.count()).toBe(0);
    expect(await db.pricingVersions.count()).toBe(0);
  });

  it.each([
    ['成本', (source: TourPlanPackage) => {
      const first = source.versions[0]!.inputs.costs[0]!;
      source.versions[0]!.inputs.costs = Array.from({ length: PLAN_PACKAGE_V1_LIMITS.maxCostsPerVersion + 1 }, (_, index) => ({ ...structuredClone(first), id: `cost-${index}` }));
    }],
    ['输入平台', (source: TourPlanPackage) => {
      const first = source.versions[0]!.inputs.platforms[0]!;
      source.versions[0]!.inputs.platforms = Array.from({ length: PLAN_PACKAGE_V1_LIMITS.maxPlatformsPerVersion + 1 }, (_, index) => ({ ...first, id: `platform-${index}` }));
    }],
    ['输入币种', (source: TourPlanPackage) => {
      const first = source.versions[0]!.inputs.currencies[0]!;
      source.versions[0]!.inputs.currencies = Array.from({ length: PLAN_PACKAGE_V1_LIMITS.maxCurrenciesPerVersion + 1 }, (_, index) => ({ ...first, code: `C${index}` }));
    }],
    ['阶梯结果', (source: TourPlanPackage) => {
      const first = source.versions[0]!.results.tiers[0]!;
      source.versions[0]!.results.tiers = Array.from({ length: PLAN_PACKAGE_V1_LIMITS.maxTiersPerVersion + 1 }, (_, index) => ({ ...first, pax: index + 1 }));
    }],
    ['平台结果', (source: TourPlanPackage) => {
      const first = source.versions[0]!.results.platforms[0]!;
      source.versions[0]!.results.platforms = Array.from({ length: PLAN_PACKAGE_V1_LIMITS.maxResultPlatformsPerVersion + 1 }, (_, index) => ({ ...structuredClone(first), id: `result-${index}` }));
    }],
    ['平台币种报价', (source: TourPlanPackage) => {
      source.versions[0]!.results.platforms[0]!.currencyPrices = Object.fromEntries(
        Array.from({ length: PLAN_PACKAGE_V1_LIMITS.maxCurrencyPricesPerPlatform + 1 }, (_, index) => [`C${index}`, index + 1])
      );
    }]
  ] as const)('rejects an oversized %s collection before writing', async (_label, mutate) => {
    const source = planPackage();
    mutate(source);

    await expect(importPlanPackage(encodePlanPackage(source))).rejects.toThrow('文件过大或内容异常');
    expect(await db.products.count()).toBe(0);
    expect(await db.pricingVersions.count()).toBe(0);
  });

  it('rejects incomplete nested snapshots and unexpected malicious fields before any database write', async () => {
    const incomplete = JSON.parse(encodePlanPackage(planPackage())) as { versions: Array<Record<string, unknown>> };
    incomplete.versions[0] = { ...incomplete.versions[0], inputs: { capacity: 12 } };
    const malicious = JSON.parse(encodePlanPackage(planPackage())) as Record<string, unknown>;
    malicious.__proto_payload__ = { polluted: true };

    await expect(importPlanPackage(JSON.stringify(incomplete))).rejects.toThrow('方案文件内容不完整或已损坏');
    await expect(importPlanPackage(JSON.stringify(malicious))).rejects.toThrow('方案文件内容不完整或已损坏');
    expect(await db.products.count()).toBe(0);
    expect(await db.pricingVersions.count()).toBe(0);
  });

  it.each([
    ['越界输入', (source: TourPlanPackage) => { source.versions[0]!.inputs.benchmarkPax = 11; }],
    ['最大可售人数超过核载减二', (source: TourPlanPackage) => { source.versions[0]!.inputs.customMaxSellable = 11; }],
    ['篡改结果', (source: TourPlanPackage) => { source.versions[0]!.results.tiers[0]!.profit += 1; }],
    ['缺失 tier', (source: TourPlanPackage) => { source.versions[0]!.results.tiers.pop(); }],
    ['重复 tier', (source: TourPlanPackage) => { source.versions[0]!.results.tiers[1] = structuredClone(source.versions[0]!.results.tiers[0]!); }],
    ['平台币种不一致', (source: TourPlanPackage) => { delete source.versions[0]!.results.platforms[0]!.currencyPrices.USD; }]
  ] as const)('rejects business-inconsistent package data: %s', async (_label, mutate) => {
    const source = planPackage();
    mutate(source);

    await expect(importPlanPackage(encodePlanPackage(source))).rejects.toThrow('方案文件业务数据不一致');
    expect(await db.products.count()).toBe(0);
    expect(await db.pricingVersions.count()).toBe(0);
  });

  it.each([
    ['非法季节枚举', (source: TourPlanPackage) => { source.versions[0]!.inputs.season = 'monsoon' as PricingInput['season']; }],
    ['达到 100% 的平台费率', (source: TourPlanPackage) => { source.versions[0]!.inputs.platforms[0]!.feeRate = 1; }],
    ['非正数汇率', (source: TourPlanPackage) => { source.versions[0]!.inputs.currencies[0]!.cnyPerUnit = 0; }]
  ] as const)('rejects invalid input constraints before writing: %s', async (_label, mutate) => {
    const source = planPackage();
    mutate(source);

    await expect(importPlanPackage(encodePlanPackage(source))).rejects.toThrow('方案文件内容不完整或已损坏');
    expect(await db.products.count()).toBe(0);
    expect(await db.pricingVersions.count()).toBe(0);
  });

  it('accepts floating point noise within the declared result tolerance without rewriting the snapshot', async () => {
    const source = planPackage();
    source.versions[0]!.results.tiers[0]!.profit += 1e-10;

    const imported = await importPlanPackage(encodePlanPackage(source));

    expect(imported.versions[0]!.results.tiers[0]!.profit).toBe(source.versions[0]!.results.tiers[0]!.profit);
  });

  it('exports only the requested immutable version with the current product', async () => {
    const product = await productRepository.create({ code: 'EXPORT-001', name: '导出产品', tags: ['上海'] });
    const inputs = pricingInput();
    const v1 = await versionRepository.saveSnapshot(product.id, 'V1', inputs, calculatePricing(inputs));
    const v2 = await versionRepository.saveSnapshot(product.id, 'V2', inputs, calculatePricing(inputs));

    const encoded = await exportPlanPackage(product.id, [v2.id]);
    const decoded = decodePlanPackage(encoded);

    expect(decoded.product).toEqual(await db.products.get(product.id));
    expect(decoded.versions).toEqual([v2]);
    expect(decoded.versions).not.toContainEqual(v1);
    expect(() => decodePlanPackage(encoded)).not.toThrow();
  });

  it('rejects exporting a legacy oversized snapshot with a Chinese error', async () => {
    const product = await productRepository.create({ code: 'LEGACY-LARGE', name: '遗留超限产品', tags: [] });
    const inputs = { ...pricingInput(), capacity: 503, customMaxSellable: 501 };
    await db.pricingVersions.add({
      ...planPackage().versions[0]!,
      id: 'legacy-large-version',
      productId: product.id,
      inputs,
      results: calculatePricing(inputs)
    });

    await expect(exportPlanPackage(product.id)).rejects.toThrow('文件过大或内容异常');
  });

  it('rejects exporting a legacy snapshot whose UTF-8 bytes exceed the shared file limit', async () => {
    const source = multibyteOversizedPackage();
    const product = await productRepository.create({ code: 'LEGACY-UTF8', name: '多字节遗留产品', tags: [] });
    await db.pricingVersions.add({ ...source.versions[0]!, id: 'legacy-utf8-version', productId: product.id });

    await expect(exportPlanPackage(product.id)).rejects.toThrow('文件过大或内容异常');
  });

  it('rejects exporting a legacy business-inconsistent snapshot', async () => {
    const product = await productRepository.create({ code: 'LEGACY-BROKEN', name: '遗留损坏产品', tags: [] });
    const version = structuredClone(planPackage().versions[0]!);
    version.id = 'legacy-broken-version';
    version.productId = product.id;
    version.results.tiers[0]!.profit += 5;
    await db.pricingVersions.add(version);

    await expect(exportPlanPackage(product.id)).rejects.toThrow('方案文件业务数据不一致');
  });

  it('imports as a copy on a code conflict without overwriting products or historical versions', async () => {
    const existing = await productRepository.create({ code: 'SH-DT-001', name: '本机原产品', tags: [] });
    const localInput = pricingInput();
    const existingVersion = await versionRepository.saveSnapshot(existing.id, '本机版本', localInput, calculatePricing(localInput));
    const existingBeforeImport = await db.products.get(existing.id);
    const source = planPackage();

    const imported = await importPlanPackage(encodePlanPackage(source));

    expect(imported.product.id).not.toBe(source.product.id);
    expect(imported.product.code).toBe('SH-DT-001-COPY');
    expect(imported.product.name).toBe('上海市区精品一日游（导入副本）');
    expect(imported.versions).toHaveLength(1);
    expect(imported.versions[0]).toMatchObject({
      productId: imported.product.id,
      versionNumber: source.versions[0]!.versionNumber,
      inputs: source.versions[0]!.inputs,
      results: source.versions[0]!.results
    });
    expect(imported.versions[0]!.id).not.toBe(source.versions[0]!.id);
    expect(await db.products.get(existing.id)).toEqual(existingBeforeImport);
    expect(await db.pricingVersions.get(existingVersion.id)).toEqual(existingVersion);
    expect(await db.products.count()).toBe(2);
    expect(await db.pricingVersions.count()).toBe(2);
  });

  it('uses deterministic copy suffixes across existing candidates, repeated imports and concurrent imports', async () => {
    await productRepository.create({ code: 'SH-DT-001', name: '原产品', tags: [] });
    await productRepository.create({ code: 'SH-DT-001-COPY', name: '已有副本', tags: [] });
    await productRepository.create({ code: 'SH-DT-001-COPY-2', name: '已有副本 2', tags: [] });

    const sequentialA = await importPlanPackage(encodePlanPackage(planPackage()));
    const sequentialB = await importPlanPackage(encodePlanPackage(planPackage()));
    const concurrent = await Promise.all([
      importPlanPackage(encodePlanPackage(planPackage())),
      importPlanPackage(encodePlanPackage(planPackage()))
    ]);

    expect([sequentialA.product.code, sequentialB.product.code, ...concurrent.map(({ product }) => product.code)]).toEqual([
      'SH-DT-001-COPY-3',
      'SH-DT-001-COPY-4',
      'SH-DT-001-COPY-5',
      'SH-DT-001-COPY-6'
    ]);
    expect(new Set((await db.products.toArray()).map(({ code }) => code)).size).toBe(await db.products.count());
  });

  it('reserves suffix space for maximum-length conflict fields and keeps the copy re-exportable', async () => {
    const source = planPackage();
    source.product.code = 'C'.repeat(PLAN_PACKAGE_V1_LIMITS.maxStringLength);
    source.product.name = '名'.repeat(PLAN_PACKAGE_V1_LIMITS.maxStringLength);
    await productRepository.create({ code: source.product.code, name: '本机同编号产品', tags: [] });

    const imported = await importPlanPackage(encodePlanPackage(source));

    expect(imported.product.code).toHaveLength(PLAN_PACKAGE_V1_LIMITS.maxStringLength);
    expect(imported.product.code).toMatch(/-COPY$/);
    expect(imported.product.name).toHaveLength(PLAN_PACKAGE_V1_LIMITS.maxStringLength);
    expect(imported.product.name).toMatch(/（导入副本）$/);
    const reExported = await exportPlanPackage(imported.product.id);
    expect(decodePlanPackage(reExported).product).toEqual(imported.product);
  });

  it('rolls back the product when version insertion fails', async () => {
    const addVersion = vi.spyOn(db.pricingVersions, 'add').mockRejectedValueOnce(new Error('模拟版本写入失败'));

    await expect(importPlanPackage(encodePlanPackage(planPackage()))).rejects.toThrow('模拟版本写入失败');

    expect(addVersion).toHaveBeenCalledOnce();
    expect(await db.products.count()).toBe(0);
    expect(await db.pricingVersions.count()).toBe(0);
  });

  it('rolls back a real first version write when the second version fails and preserves the prior database snapshot', async () => {
    const local = await productRepository.create({ code: 'LOCAL-001', name: '本机产品', tags: [] });
    const localInput = pricingInput();
    await versionRepository.saveSnapshot(local.id, '本机 V1', localInput, calculatePricing(localInput));
    const productsBefore = await db.products.toArray();
    const versionsBefore = await db.pricingVersions.toArray();
    const originalAdd = db.pricingVersions.add.bind(db.pricingVersions);
    let calls = 0;
    vi.spyOn(db.pricingVersions, 'add').mockImplementation((record) => {
      calls += 1;
      if (calls === 2) return originalAdd(record).then(() => { throw new Error('第二版写入失败'); });
      return originalAdd(record);
    });

    await expect(importPlanPackage(encodePlanPackage(withTwoVersions()))).rejects.toThrow('第二版写入失败');

    expect(calls).toBe(2);
    expect(await db.products.toArray()).toEqual(productsBefore);
    expect(await db.pricingVersions.toArray()).toEqual(versionsBefore);
  });
});
