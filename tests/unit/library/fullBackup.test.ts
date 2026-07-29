import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../../../src/renderer/db/database';
import { calculatePricing, type PricingInput } from '../../../src/renderer/domain/pricing/calculator';
import {
  createFullBackup,
  inspectFullBackup,
  restoreFullBackup
} from '../../../src/renderer/domain/exchange/fullBackup';

const input: PricingInput = {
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
  currencies: [{ code: 'CNY', symbol: '¥', cnyPerUnit: 1 }]
};

const product = {
  id: 'product-1',
  code: 'SH-001',
  name: '上海一日游',
  tags: ['城市'],
  archivedAt: null,
  createdAt: '2026-07-20T00:00:00.000Z',
  updatedAt: '2026-07-20T01:00:00.000Z'
};

const version = {
  id: 'version-1',
  productId: product.id,
  versionNumber: 1,
  name: '首版',
  description: '完整快照',
  createdAt: '2026-07-20T01:00:00.000Z',
  schemaVersion: 1 as const,
  inputs: input,
  results: calculatePricing(input)
};

beforeEach(async () => {
  await db.delete();
  await db.open();
  await db.transaction('rw', db.tables, async () => Promise.all(db.tables.map((table) => table.clear())));
});

afterEach(async () => {
  vi.restoreAllMocks();
  await db.delete();
});

describe('全量备份与非破坏恢复', () => {
  it('拒绝缺少任一必需数据表的备份', () => {
    expect(() => inspectFullBackup('{"format":"china-tourism-backup","formatVersion":1,"tables":{}}')).toThrow('备份文件缺少vehicles数据');
  });

  it('以固定顺序导出六张表和全部不可变版本', async () => {
    await seedBackupRows();

    const text = await createFullBackup('0.1.0');
    const raw = JSON.parse(text) as Record<string, unknown>;
    const inspected = inspectFullBackup(text);

    expect(Object.keys(raw)).toEqual(['format', 'formatVersion', 'exportedAt', 'appVersion', 'tables']);
    expect(Object.keys(inspected.tables)).toEqual(['vehicles', 'costTemplates', 'platforms', 'currencies', 'products', 'pricingVersions']);
    expect(inspected.appVersion).toBe('0.1.0');
    expect(inspected.tables.products).toEqual([product]);
    expect(inspected.tables.pricingVersions).toEqual([version]);
  });

  it('migrates legacy backup cost metadata, vehicle snapshots, and lowercase currency codes', async () => {
    await seedBackupRows();
    const raw = JSON.parse(await createFullBackup('0.1.0')) as {
      tables: {
        costTemplates: Array<Record<string, unknown>>;
        currencies: Array<{ code: string }>;
        pricingVersions: Array<{ inputs: PricingInput & { vehicleSnapshot?: unknown; costs: Array<Record<string, unknown>> }; results: ReturnType<typeof calculatePricing> }>;
      };
    };
    delete (raw.tables.pricingVersions[0]!.inputs as Partial<PricingInput>).staffingMode;
    delete raw.tables.costTemplates[0]!.category;
    delete raw.tables.costTemplates[0]!.note;
    delete raw.tables.pricingVersions[0]!.inputs.vehicleSnapshot;
    delete raw.tables.pricingVersions[0]!.inputs.costs[0]!.category;
    delete raw.tables.pricingVersions[0]!.inputs.costs[0]!.note;
    raw.tables.currencies.find(({ code }) => code === 'CNY')!.code = 'cny';
    raw.tables.pricingVersions[0]!.inputs.currencies[0]!.code = 'cny';
    raw.tables.pricingVersions[0]!.results = calculatePricing(raw.tables.pricingVersions[0]!.inputs);

    const migrated = inspectFullBackup(JSON.stringify(raw));
    expect(migrated.tables.pricingVersions[0]!.inputs.staffingMode).toBe('driverGuide');
    expect(migrated.tables.costTemplates[0]).toMatchObject({ category: '', note: '' });
    expect(migrated.tables.currencies.filter(({ code }) => code === 'CNY')).toHaveLength(1);
    expect(migrated.tables.pricingVersions[0]!.inputs.vehicleSnapshot).toMatchObject({
      id: 'legacy-manual',
      capacity: 12
    });
  });

  it('migrates a legacy backup with only parking cost to zero vehicle master prices', async () => {
    await seedBackupRows();
    const raw = JSON.parse(await createFullBackup('0.1.0')) as {
      tables: {
        pricingVersions: Array<{
          inputs: PricingInput & { vehicleSnapshot?: unknown };
          results: ReturnType<typeof calculatePricing>;
        }>;
      };
    };
    const legacy = raw.tables.pricingVersions[0]!;
    delete legacy.inputs.vehicleSnapshot;
    legacy.inputs.costs = [{
      id: 'parking',
      name: '停车费',
      billingRule: 'fixed',
      quantity: 1,
      prices: { low: 80, peak: 100, superPeak: 120 }
    }];
    legacy.results = calculatePricing(legacy.inputs);

    const migrated = inspectFullBackup(JSON.stringify(raw));

    expect(migrated.tables.pricingVersions[0]!.inputs.vehicleSnapshot?.prices).toEqual({
      low: 0,
      peak: 0,
      superPeak: 0
    });
  });

  it('在写库前拒绝损坏 JSON、不支持版本、额外字段和被篡改的版本快照', async () => {
    await seedBackupRows();
    const valid = JSON.parse(await createFullBackup('0.1.0')) as Record<string, unknown>;
    const unsupported = { ...valid, formatVersion: 2 };
    const malicious = { ...valid, unexpected: true };
    const tampered = structuredClone(valid) as { tables: { pricingVersions: typeof version[] } };
    tampered.tables.pricingVersions[0]!.results.tiers[0]!.profit += 1;

    expect(() => inspectFullBackup('{not-json')).toThrow('备份文件不是有效的 JSON');
    expect(() => inspectFullBackup(JSON.stringify(unsupported))).toThrow('备份文件版本不受支持');
    expect(() => inspectFullBackup(JSON.stringify(malicious))).toThrow('备份文件内容不完整或已损坏');
    expect(() => inspectFullBackup(JSON.stringify(tampered))).toThrow('备份文件业务数据不一致');
  });

  it('在写库前拒绝车型快照容量与默认最大可售人数矛盾的现代备份', async () => {
    await seedBackupRows();
    const raw = JSON.parse(await createFullBackup('0.1.0')) as {
      tables: { pricingVersions: Array<{ inputs: PricingInput }> };
    };
    raw.tables.pricingVersions[0]!.inputs.vehicleSnapshot!.capacity = 13;
    raw.tables.pricingVersions[0]!.inputs.vehicleSnapshot!.defaultMaxSellable = 9;
    await db.transaction('rw', db.tables, async () => Promise.all(db.tables.map((table) => table.clear())));

    await expect(restoreFullBackup(JSON.stringify(raw), 'merge')).rejects.toThrow('备份文件业务数据不一致：车型快照与核价参数不一致');
    await expect(Promise.all(db.tables.map((table) => table.count()))).resolves.toEqual([0, 0, 0, 0, 0, 0]);
  });

  it('按 UTF-8 字节上限拒绝多字节超大备份', async () => {
    await seedBackupRows();
    const valid = JSON.parse(await createFullBackup('0.1.0')) as { appVersion: string };
    valid.appVersion = '备'.repeat(2 * 1024 * 1024);
    const text = JSON.stringify(valid);

    expect(text.length).toBeLessThan(5 * 1024 * 1024);
    expect(new TextEncoder().encode(text).byteLength).toBeGreaterThan(5 * 1024 * 1024);
    expect(() => inspectFullBackup(text)).toThrow('文件过大或内容异常');
  });

  it('round-trips a valid full backup larger than the 5 MiB plan limit', async () => {
    const now = '2026-07-20T00:00:00.000Z';
    const products = Array.from({ length: 3_000 }, (_, index) => ({
      id: `large-product-${index}`,
      code: `LARGE-${index}`,
      name: `${String(index).padStart(4, '0')}-${'行'.repeat(1_850)}`,
      tags: [],
      archivedAt: null,
      createdAt: now,
      updatedAt: now
    }));
    await db.products.bulkAdd(products);

    const text = await createFullBackup('0.1.0');
    expect(new TextEncoder().encode(text).byteLength).toBeGreaterThan(5 * 1024 * 1024);

    const inspected = inspectFullBackup(text);
    expect(inspected.tables.products).toHaveLength(3_000);
    expect(inspected.tables.products.find(({ id }) => id === 'large-product-2999')).toEqual(products[2_999]);
  });

  it('冲突时保留本机六张表记录，为差异配置和产品版本创建确定性副本', async () => {
    await seedBackupRows();
    const text = await createFullBackup('0.1.0');
    await db.transaction('rw', db.tables, async () => Promise.all(db.tables.map((table) => table.clear())));
    await db.vehicles.add({ id: 'vehicle-1', name: '本机车辆', capacity: 20, prices: { low: 1, peak: 2, superPeak: 3 }, enabled: true });
    await db.costTemplates.add({ id: 'cost-1', name: '本机成本', defaultRule: 'perTraveler', enabled: false });
    await db.platforms.add({ id: 'platform-1', name: '本机平台', feeRate: 0.2, enabled: true });
    await db.currencies.add({ code: 'CNY', name: '本机人民币', symbol: '¥', cnyPerUnit: 1, enabled: false });
    await db.products.add({ ...product, name: '本机产品' });
    await db.pricingVersions.add({ ...version, name: '本机首版' });

    const summary = await restoreFullBackup(text, 'merge');

    expect(await db.vehicles.get('vehicle-1')).toMatchObject({ name: '本机车辆' });
    expect(await db.vehicles.get('vehicle-1-COPY')).toMatchObject({ name: '商务车（恢复副本）' });
    expect(await db.costTemplates.get('cost-1-COPY')).toBeDefined();
    expect(await db.platforms.get('platform-1-COPY')).toBeDefined();
    expect(await db.currencies.get('CNY-COPY')).toBeDefined();
    expect(await db.products.get('product-1')).toMatchObject({ name: '本机产品' });
    expect(await db.products.get('product-1-COPY')).toMatchObject({ code: 'SH-001-COPY', name: '上海一日游（恢复副本）' });
    expect(await db.pricingVersions.get('version-1')).toMatchObject({ name: '本机首版' });
    expect(await db.pricingVersions.get('version-1-COPY')).toMatchObject({ productId: 'product-1-COPY', name: '首版' });
    expect(summary).toMatchObject({ mode: 'merge', added: 0, copied: 6, skipped: 0 });
  });

  it('同一冲突备份连续恢复时第二次对六表全量幂等跳过', async () => {
    await seedBackupRows();
    const text = await createFullBackup('0.1.0');
    await db.transaction('rw', db.tables, async () => Promise.all(db.tables.map((table) => table.clear())));
    await db.vehicles.add({ id: 'vehicle-1', name: '本机车辆', capacity: 20, prices: { low: 1, peak: 2, superPeak: 3 }, enabled: true });
    await db.costTemplates.add({ id: 'cost-1', name: '本机成本', defaultRule: 'perTraveler', enabled: false });
    await db.platforms.add({ id: 'platform-1', name: '本机平台', feeRate: 0.2, enabled: true });
    await db.currencies.add({ code: 'CNY', name: '本机人民币', symbol: '¥', cnyPerUnit: 1, enabled: false });
    await db.products.add({ ...product, name: '本机产品' });
    await db.pricingVersions.add({ ...version, name: '本机首版' });

    const first = await restoreFullBackup(text, 'merge');
    const second = await restoreFullBackup(text, 'merge');

    expect(first).toMatchObject({ added: 0, copied: 6, skipped: 0 });
    expect(second).toMatchObject({ added: 0, copied: 0, skipped: 6 });
    expect(second.tables).toEqual({
      vehicles: { added: 0, copied: 0, skipped: 1 },
      costTemplates: { added: 0, copied: 0, skipped: 1 },
      platforms: { added: 0, copied: 0, skipped: 1 },
      currencies: { added: 0, copied: 0, skipped: 1 },
      products: { added: 0, copied: 0, skipped: 1 },
      pricingVersions: { added: 0, copied: 0, skipped: 1 }
    });
    expect((await db.products.toArray()).map(({ id }) => id).sort()).toEqual(['product-1', 'product-1-COPY']);
    expect((await db.pricingVersions.toArray()).map(({ id }) => id).sort()).toEqual(['version-1', 'version-1-COPY']);
  });

  it('已有 COPY 内容不同时才使用下一个稳定后缀', async () => {
    await seedBackupRows();
    const firstText = await createFullBackup('0.1.0');
    const changed = JSON.parse(firstText) as { tables: { vehicles: Array<{ name: string }>; products: Array<{ name: string }> } };
    changed.tables.vehicles[0]!.name = '改版商务车';
    changed.tables.products[0]!.name = '改版上海一日游';
    const secondText = JSON.stringify(changed);
    await db.vehicles.update('vehicle-1', { name: '本机车辆' });
    await db.products.update('product-1', { name: '本机产品' });

    await restoreFullBackup(firstText, 'merge');
    const summary = await restoreFullBackup(secondText, 'merge');

    expect(await db.vehicles.get('vehicle-1-COPY-2')).toMatchObject({ name: '改版商务车（恢复副本）' });
    expect(await db.products.get('product-1-COPY-2')).toMatchObject({ code: 'SH-001-COPY-2', name: '改版上海一日游（恢复副本）' });
    expect(summary.tables.vehicles).toEqual({ added: 0, copied: 1, skipped: 0 });
    expect(summary.tables.products).toEqual({ added: 0, copied: 1, skipped: 0 });
  });

  it('基础资料字段顺序不同但内容相同时跳过而不误建副本', async () => {
    await seedBackupRows();
    const text = await createFullBackup('0.1.0');
    await db.currencies.clear();
    await db.currencies.add({ enabled: true, cnyPerUnit: 1, symbol: '¥', name: '人民币', code: 'CNY' });

    const summary = await restoreFullBackup(text, 'merge');

    expect(summary.tables.currencies).toEqual({ added: 0, copied: 0, skipped: 1 });
    expect(await db.currencies.get('CNY-COPY')).toBeUndefined();
  });

  it('公开恢复只允许 merge，运行时收到旧 replace 字符串会在写库前中文拒绝', async () => {
    await seedBackupRows();
    const text = await createFullBackup('0.1.0');
    await db.products.add({ ...product, id: 'local-only', code: 'LOCAL', name: '仅本机产品' });
    const productsBefore = await db.products.toArray();
    const legacyCall = restoreFullBackup as (payload: string, mode: string, obsoleteSafetyFlag?: boolean) => Promise<unknown>;

    await expect(legacyCall(text, 'replaceAfterSafetyCopy', true)).rejects.toThrow('全量恢复只支持安全合并，不会清空或覆盖本机数据');

    expect(await db.products.toArray()).toEqual(productsBefore);
  });

  it.each([
    ['createdAt', (raw: { tables: { products: Array<Record<string, unknown>> } }) => { raw.tables.products[0]!.createdAt = 'not-a-date'; }],
    ['updatedAt', (raw: { tables: { products: Array<Record<string, unknown>> } }) => { raw.tables.products[0]!.updatedAt = ''; }],
    ['archivedAt', (raw: { tables: { products: Array<Record<string, unknown>> } }) => { raw.tables.products[0]!.archivedAt = 'yesterday'; }],
    ['version.createdAt', (raw: { tables: { pricingVersions: Array<Record<string, unknown>> } }) => { raw.tables.pricingVersions[0]!.createdAt = '2026/07/20'; }]
  ])('在写库前拒绝无效 ISO 时间：%s', async (_field, mutate) => {
    await seedBackupRows();
    const raw = JSON.parse(await createFullBackup('0.1.0'));
    mutate(raw);
    await db.transaction('rw', db.tables, async () => Promise.all(db.tables.map((table) => table.clear())));

    await expect(restoreFullBackup(JSON.stringify(raw), 'merge')).rejects.toThrow('备份文件内容不完整或已损坏');
    await expect(Promise.all(db.tables.map((table) => table.count()))).resolves.toEqual([0, 0, 0, 0, 0, 0]);
  });

  it('任一表写入失败时整个恢复事务回滚', async () => {
    await seedBackupRows();
    const text = await createFullBackup('0.1.0');
    await db.transaction('rw', db.tables, async () => Promise.all(db.tables.map((table) => table.clear())));
    const originalAdd = db.products.add.bind(db.products);
    vi.spyOn(db.products, 'add').mockImplementation((row) => originalAdd(row).then(() => { throw new Error('模拟产品写入失败'); }));

    await expect(restoreFullBackup(text, 'merge')).rejects.toThrow('模拟产品写入失败');

    await expect(Promise.all(db.tables.map((table) => table.count()))).resolves.toEqual([0, 0, 0, 0, 0, 0]);
  });
});

async function seedBackupRows() {
  await db.vehicles.add({ id: 'vehicle-1', name: '商务车', capacity: 12, prices: { low: 1000, peak: 1200, superPeak: 1500 }, enabled: true });
  await db.costTemplates.add({ id: 'cost-1', name: '车辆费', defaultRule: 'fixed', enabled: true });
  await db.platforms.add({ id: 'platform-1', name: '直销', feeRate: 0, enabled: true });
  await db.currencies.add({ code: 'CNY', name: '人民币', symbol: '¥', cnyPerUnit: 1, enabled: true });
  await db.products.add(product);
  await db.pricingVersions.add(version);
}
