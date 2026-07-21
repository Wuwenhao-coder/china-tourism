import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../../../src/renderer/db/database';
import { productRepository } from '../../../src/renderer/db/productRepository';
import { versionRepository } from '../../../src/renderer/db/versionRepository';
import { calculatePricing, type PricingInput } from '../../../src/renderer/domain/pricing/calculator';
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
    customMaxSellable: 10,
    season: 'peak',
    benchmarkPax: 8,
    pricingMode: { kind: 'markup', rate: 0.2 },
    costs: [{ id: 'coach', name: '车辆费', billingRule: 'fixed', quantity: 1, prices: { low: 1600, peak: 1800, superPeak: 2200 } }],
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

beforeEach(async () => {
  await db.delete();
  await db.open();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await db.delete();
});

describe('versioned product plan packages', () => {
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

  it('exports only the requested immutable version with the current product', async () => {
    const product = await productRepository.create({ code: 'EXPORT-001', name: '导出产品', tags: ['上海'] });
    const inputs = pricingInput();
    const v1 = await versionRepository.saveSnapshot(product.id, 'V1', inputs, calculatePricing(inputs));
    const v2 = await versionRepository.saveSnapshot(product.id, 'V2', inputs, calculatePricing(inputs));

    const decoded = decodePlanPackage(await exportPlanPackage(product.id, [v2.id]));

    expect(decoded.product).toEqual(await db.products.get(product.id));
    expect(decoded.versions).toEqual([v2]);
    expect(decoded.versions).not.toContainEqual(v1);
  });

  it('imports as a copy on a code conflict without overwriting products or historical versions', async () => {
    const existing = await productRepository.create({ code: 'SH-DT-001', name: '本机原产品', tags: [] });
    const localInput = pricingInput();
    const existingVersion = await versionRepository.saveSnapshot(existing.id, '本机版本', localInput, calculatePricing(localInput));
    const existingBeforeImport = await db.products.get(existing.id);
    const source = planPackage();

    const imported = await importPlanPackage(encodePlanPackage(source));

    expect(imported.product.id).not.toBe(source.product.id);
    expect(imported.product.code).toMatch(/^SH-DT-001-COPY-\d+(?:-\d+)?$/);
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

  it('rolls back the product when version insertion fails', async () => {
    const addVersions = vi.spyOn(db.pricingVersions, 'bulkAdd').mockRejectedValueOnce(new Error('模拟版本写入失败'));

    await expect(importPlanPackage(encodePlanPackage(planPackage()))).rejects.toThrow('模拟版本写入失败');

    expect(addVersions).toHaveBeenCalledOnce();
    expect(await db.products.count()).toBe(0);
    expect(await db.pricingVersions.count()).toBe(0);
  });
});
