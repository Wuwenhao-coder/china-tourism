import 'fake-indexeddb/auto';
import Dexie, { type Table } from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { calculatePricing, type PricingInput, type PricingResult } from '../../../src/renderer/domain/pricing/calculator';
import { db } from '../../../src/renderer/db/database';
import { productRepository } from '../../../src/renderer/db/productRepository';
import { versionRepository } from '../../../src/renderer/db/versionRepository';
import { PLAN_PACKAGE_V1_LIMITS } from '../../../src/renderer/domain/library/schemas';

function createPricingInput(): PricingInput {
  return {
    capacity: 12,
    staffingMode: 'driverGuide',
    season: 'peak',
    benchmarkPax: 8,
    pricingMode: { kind: 'markup', rate: 0.2 },
    costs: [
      {
        id: 'coach',
        name: 'Coach',
        billingRule: 'fixed',
        quantity: 1,
        prices: { low: 1600, peak: 1800, superPeak: 2200 }
      },
      {
        id: 'ticket',
        name: 'Museum ticket',
        billingRule: 'perTraveler',
        quantity: 1,
        prices: { low: 80, peak: 100, superPeak: 120 }
      }
    ],
    platforms: [{ id: 'ota', name: 'OTA', feeRate: 0.1 }],
    currencies: [
      { code: 'CNY', symbol: '¥', cnyPerUnit: 1 },
      { code: 'USD', symbol: '$', cnyPerUnit: 7.2 }
    ]
  };
}

function createPricingResult(): PricingResult {
  return calculatePricing(createPricingInput());
}

function createMultibyteOversizedInput(): PricingInput {
  return {
    ...createPricingInput(),
    capacity: 3,
    customMaxSellable: 1,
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
}

beforeEach(async () => {
  await db.delete();
  await db.open();
});

afterEach(async () => {
  await db.delete();
});

describe('product and pricing version repositories', () => {
  it('rejects product and version text beyond shared package limits before writing', async () => {
    const tooLong = 'X'.repeat(PLAN_PACKAGE_V1_LIMITS.maxStringLength + 1);

    await expect(productRepository.create({ code: tooLong, name: '产品', tags: [] })).rejects.toThrow(`产品编号不能超过${PLAN_PACKAGE_V1_LIMITS.maxStringLength}个字符`);
    await expect(productRepository.create({ code: 'TEXT-LIMIT', name: tooLong, tags: [] })).rejects.toThrow(`产品名称不能超过${PLAN_PACKAGE_V1_LIMITS.maxStringLength}个字符`);
    expect(await db.products.count()).toBe(0);

    const product = await productRepository.create({ code: 'VALID-TEXT', name: '有效产品', tags: [] });
    const inputs = createPricingInput();
    const results = createPricingResult();
    await expect(versionRepository.saveSnapshot(product.id, tooLong, inputs, results)).rejects.toThrow(`版本名称不能超过${PLAN_PACKAGE_V1_LIMITS.maxStringLength}个字符`);
    await expect(versionRepository.saveSnapshot(product.id, '有效名称', inputs, results, tooLong)).rejects.toThrow(`版本说明不能超过${PLAN_PACKAGE_V1_LIMITS.maxStringLength}个字符`);
    expect(await db.pricingVersions.count()).toBe(0);
  });

  it('rejects saving a draft whose maximum tier exceeds the shared package limit', async () => {
    const product = await productRepository.create({ code: 'TIER-LIMIT', name: '人数档限制', tags: [] });
    const inputs = { ...createPricingInput(), capacity: 503, customMaxSellable: 501 };
    const results = calculatePricing(inputs);

    await expect(versionRepository.saveSnapshot(product.id, '超限版本', inputs, results)).rejects.toThrow('文件过大或内容异常');

    expect(await db.pricingVersions.count()).toBe(0);
  });

  it('rejects saving a snapshot whose UTF-8 bytes exceed the shared file limit', async () => {
    const product = await productRepository.create({ code: 'UTF8-LIMIT', name: '多字节大小限制', tags: [] });
    const inputs = createMultibyteOversizedInput();
    const results = calculatePricing(inputs);

    await expect(versionRepository.saveSnapshot(product.id, '超限多字节版本', inputs, results)).rejects.toThrow('文件过大或内容异常');

    expect(await db.pricingVersions.count()).toBe(0);
  });
  it('rejects a snapshot for a missing product without creating an orphan version', async () => {
    await expect(
      versionRepository.saveSnapshot('missing-product', 'Initial', createPricingInput(), createPricingResult())
    ).rejects.toThrow('产品不存在');

    expect(await db.pricingVersions.count()).toBe(0);
  });

  it('rejects copying an orphan version without adding another version', async () => {
    const orphan = {
      id: crypto.randomUUID(),
      productId: 'missing-product',
      versionNumber: 1,
      name: 'Orphan',
      description: '',
      createdAt: new Date().toISOString(),
      schemaVersion: 1 as const,
      inputs: createPricingInput(),
      results: createPricingResult()
    };
    await db.pricingVersions.add(orphan);

    await expect(versionRepository.copyAsNewVersion(orphan.id, 'Copied orphan')).rejects.toThrow('产品不存在');
    expect(await db.pricingVersions.count()).toBe(1);
  });

  it('rejects archive and restore for a missing product', async () => {
    await expect(productRepository.archive('missing-product')).rejects.toThrow('产品不存在');
    await expect(productRepository.restore('missing-product')).rejects.toThrow('产品不存在');
  });

  it('appends an independent V2 while V1 remains a complete immutable snapshot', async () => {
    const product = await productRepository.create({
      code: 'SH-DT-001',
      name: '上海市区精品一日游',
      tags: ['city', 'museum']
    });
    const inputs = createPricingInput();
    const results = createPricingResult();
    const v1 = await versionRepository.saveSnapshot(product.id, 'Initial pricing', inputs, results, 'Original plan');
    const expectedV1 = structuredClone(v1);

    inputs.costs[0]!.prices.peak = 9999;
    inputs.platforms[0]!.feeRate = 0.5;
    inputs.currencies[1]!.cnyPerUnit = 99;
    results.tiers[1]!.profit = -9999;
    results.platforms[0]!.currencyPrices.USD = 0;

    const v2 = await versionRepository.copyAsNewVersion(v1.id, 'Ticket adjusted');
    v2.inputs.costs[0]!.prices.peak = 7777;
    v2.results.tiers[1]!.profit = 7777;

    const storedV1 = await versionRepository.get(v1.id);
    const versions = await versionRepository.list(product.id);

    expect(storedV1).toEqual(expectedV1);
    expect(storedV1).toMatchObject({
      id: v1.id,
      versionNumber: 1,
      name: 'Initial pricing',
      description: 'Original plan',
      results: expectedV1.results
    });
    expect(versions).toHaveLength(2);
    expect(versions.map((version) => version.versionNumber)).toEqual([1, 2]);
    expect(v2.id).not.toBe(v1.id);
    expect((await versionRepository.get(v2.id))?.inputs).toEqual(expectedV1.inputs);
    expect((await versionRepository.get(v2.id))?.results).toEqual(expectedV1.results);
  });

  it('saves an immutable vehicle snapshot and normalized cost metadata', async () => {
    const product = await productRepository.create({ code: 'VEHICLE-SNAPSHOT', name: 'Vehicle snapshot', tags: [] });
    const inputs = createPricingInput();
    inputs.capacity = 22;
    inputs.customMaxSellable = 20;
    inputs.vehicleSnapshot = {
      id: 'coach-22',
      name: '22-seat coach',
      capacity: 22,
      defaultMaxSellable: 20,
      prices: { low: 2_000, peak: 2_400, superPeak: 3_000 }
    };
    inputs.costs[0] = {
      ...inputs.costs[0]!,
      category: 'Transport',
      note: 'Includes driver'
    };

    const saved = await versionRepository.saveSnapshot(product.id, 'Vehicle audit', inputs, calculatePricing(inputs));
    inputs.vehicleSnapshot.name = 'Changed after save';
    inputs.costs[0]!.note = 'Changed after save';

    expect((await versionRepository.get(saved.id))?.inputs).toMatchObject({
      vehicleSnapshot: {
        id: 'coach-22',
        name: '22-seat coach',
        capacity: 22,
        defaultMaxSellable: 20,
        prices: { low: 2_000, peak: 2_400, superPeak: 3_000 }
      },
      costs: expect.arrayContaining([
        expect.objectContaining({ category: 'Transport', note: 'Includes driver' })
      ])
    });
  });

  it('rejects a contradictory modern vehicle snapshot before saving a version', async () => {
    const product = await productRepository.create({ code: 'INVALID-SNAPSHOT', name: 'Invalid snapshot', tags: [] });
    const originalUpdatedAt = product.updatedAt;
    const inputs = createPricingInput();
    inputs.vehicleSnapshot = {
      id: 'coach-22',
      name: '22-seat coach',
      capacity: 21,
      defaultMaxSellable: 19,
      prices: { low: 2_000, peak: 2_400, superPeak: 3_000 }
    };

    await expect(versionRepository.saveSnapshot(product.id, 'Must reject', inputs, calculatePricing(inputs)))
      .rejects.toThrow('方案文件业务数据不一致：车型快照与核价参数不一致');

    expect(await db.pricingVersions.where('productId').equals(product.id).count()).toBe(0);
    expect((await db.products.get(product.id))?.updatedAt).toBe(originalUpdatedAt);
  });

  it('permanently deletes a product and all of its versions in one transaction', async () => {
    const product = await productRepository.create({ code: 'DELETE-CASCADE', name: 'Delete cascade', tags: [] });
    const inputs = createPricingInput();
    await versionRepository.saveSnapshot(product.id, 'V1', inputs, calculatePricing(inputs));
    await versionRepository.saveSnapshot(product.id, 'V2', inputs, calculatePricing(inputs));

    await productRepository.deletePermanent(product.id);

    expect(await db.products.get(product.id)).toBeUndefined();
    expect(await db.pricingVersions.where('productId').equals(product.id).count()).toBe(0);
  });

  it('enforces one version number per product and serializes concurrent snapshots', async () => {
    const product = await productRepository.create({ code: 'SH-DT-002', name: 'Constraint product', tags: [] });
    const snapshots = await Promise.all([
      versionRepository.saveSnapshot(product.id, 'Concurrent A', createPricingInput(), createPricingResult()),
      versionRepository.saveSnapshot(product.id, 'Concurrent B', createPricingInput(), createPricingResult())
    ]);

    expect(snapshots.map((snapshot) => snapshot.versionNumber).sort()).toEqual([1, 2]);
    await expect(
      db.pricingVersions.add({ ...snapshots[0]!, id: crypto.randomUUID() })
    ).rejects.toThrow();
  });

  it('keeps product codes unique', async () => {
    await productRepository.create({ code: 'SH-DT-003', name: '产品一', tags: [] });

    await expect(
      productRepository.create({ code: 'SH-DT-003', name: '产品二', tags: [] })
    ).rejects.toThrow();
  });

  it('preserves version 1 master data when opening the version 2 database', async () => {
    await db.delete();
    db.close();

    class VersionOneDatabase extends Dexie {
      currencies!: Table<{ code: string; name: string; symbol: string; cnyPerUnit: number; enabled: boolean }, string>;

      constructor() {
        super('china-tourism-pricing');
        this.version(1).stores({
          vehicles: 'id,name,enabled',
          costTemplates: 'id,name,enabled',
          platforms: 'id,name,enabled',
          currencies: 'code,enabled'
        });
      }
    }

    const legacy = new VersionOneDatabase();
    await legacy.open();
    await legacy.currencies.add({
      code: 'LEGACY',
      name: 'Legacy Currency',
      symbol: 'L',
      cnyPerUnit: 1.5,
      enabled: true
    });
    legacy.close();

    await db.open();

    expect(await db.currencies.get('LEGACY')).toMatchObject({ name: 'Legacy Currency', cnyPerUnit: 1.5 });
  });

  it('upgrades version 2 snapshots and master data to vehicle/cost metadata with one canonical CNY', async () => {
    await db.delete();
    db.close();

    class VersionTwoDatabase extends Dexie {
      costTemplates!: Table<Record<string, unknown>, string>;
      currencies!: Table<Record<string, unknown>, string>;
      products!: Table<Record<string, unknown>, string>;
      pricingVersions!: Table<Record<string, unknown>, string>;

      constructor() {
        super('china-tourism-pricing');
        this.version(2).stores({
          vehicles: 'id,name,enabled',
          costTemplates: 'id,name,enabled',
          platforms: 'id,name,enabled',
          currencies: 'code,enabled',
          products: 'id,&code,name,archivedAt,updatedAt',
          pricingVersions: 'id,&[productId+versionNumber],productId,createdAt'
        });
      }
    }

    const legacyInput = createPricingInput();
    legacyInput.currencies[0]!.code = 'cny';
    const legacyProduct = {
      id: 'legacy-product',
      code: 'LEGACY-V2',
      name: 'Legacy product',
      tags: [],
      archivedAt: null,
      createdAt: '2026-07-20T00:00:00.000Z',
      updatedAt: '2026-07-20T01:00:00.000Z'
    };
    const legacy = new VersionTwoDatabase();
    await legacy.open();
    await legacy.costTemplates.add({ id: 'legacy-cost', name: 'Legacy cost', defaultRule: 'fixed', enabled: true });
    await legacy.currencies.bulkAdd([
      { code: 'CNY', name: 'Bad CNY', symbol: '?', cnyPerUnit: 2, enabled: false },
      { code: 'cny', name: 'Lowercase CNY', symbol: '¥', cnyPerUnit: 1, enabled: true },
      { code: 'usd', name: 'US Dollar', symbol: '$', cnyPerUnit: 7.2, enabled: true }
    ]);
    await legacy.products.add(legacyProduct);
    await legacy.pricingVersions.add({
      id: 'legacy-version',
      productId: legacyProduct.id,
      versionNumber: 1,
      name: 'Legacy V1',
      description: '',
      createdAt: legacyProduct.updatedAt,
      schemaVersion: 1,
      inputs: legacyInput,
      results: calculatePricing(legacyInput)
    });
    legacy.close();

    await db.open();

    expect(await db.costTemplates.get('legacy-cost')).toMatchObject({ category: '', note: '' });
    expect((await db.currencies.toArray()).filter(({ code }) => code === 'CNY')).toEqual([
      expect.objectContaining({ code: 'CNY', name: '人民币', symbol: '¥', cnyPerUnit: 1, enabled: true })
    ]);
    expect(await db.currencies.get('cny')).toBeUndefined();
    expect(await db.currencies.get('USD')).toMatchObject({ code: 'USD', cnyPerUnit: 7.2 });
    const upgraded = await db.pricingVersions.get('legacy-version');
    expect(upgraded?.inputs.vehicleSnapshot).toMatchObject({
      id: 'legacy-manual',
      capacity: 12,
      defaultMaxSellable: 10
    });
    expect(upgraded?.inputs.costs.every((cost) => cost.category === '' && cost.note === '')).toBe(true);
    expect(upgraded?.results).toEqual(calculatePricing(upgraded!.inputs));
  });
});
