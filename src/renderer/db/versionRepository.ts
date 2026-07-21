import { db } from './database';
import type { PricingInput, PricingResult } from '../domain/pricing/calculator';
import type { PricingVersionRecord } from '../domain/library/types';

async function saveSnapshot(
  productId: string,
  name: string,
  inputs: PricingInput,
  results: PricingResult,
  description = ''
) {
  return db.transaction('rw', db.products, db.pricingVersions, async () => {
    const product = await db.products.get(productId);
    if (!product) {
      throw new Error('产品不存在');
    }

    const existing = await db.pricingVersions.where('productId').equals(productId).sortBy('versionNumber');
    const record: PricingVersionRecord = {
      id: crypto.randomUUID(),
      productId,
      versionNumber: (existing.at(-1)?.versionNumber ?? 0) + 1,
      name,
      description,
      createdAt: new Date().toISOString(),
      schemaVersion: 1,
      inputs: structuredClone(inputs),
      results: structuredClone(results)
    };

    await db.pricingVersions.add(record);
    await db.products.update(productId, { updatedAt: record.createdAt });
    return record;
  });
}

export const versionRepository = {
  get: (id: string) => db.pricingVersions.get(id),
  list: (productId: string) => db.pricingVersions.where('productId').equals(productId).sortBy('versionNumber'),
  saveSnapshot,
  async copyAsNewVersion(sourceId: string, name: string) {
    const source = await db.pricingVersions.get(sourceId);
    if (!source) {
      throw new Error('核价版本不存在');
    }

    return saveSnapshot(source.productId, name, source.inputs, source.results, `复制自 V${source.versionNumber}`);
  }
};
