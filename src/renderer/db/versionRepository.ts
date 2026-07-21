import { db } from './database';
import type { PricingInput, PricingResult } from '../domain/pricing/calculator';
import type { PricingVersionRecord } from '../domain/library/types';
import { PLAN_PACKAGE_V1_LIMITS } from '../domain/library/schemas';
import { assertPlanPackageTextLength, encodePlanPackage, validatePlanPackageValue } from '../domain/exchange/planPackage';

async function saveSnapshot(
  productId: string,
  name: string,
  inputs: PricingInput,
  results: PricingResult,
  description = ''
) {
  assertTextLength('版本名称', name);
  assertTextLength('版本说明', description);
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

    const packageValue = validatePlanPackageValue({
      format: 'china-tourism-plan',
      formatVersion: 1,
      exportedAt: record.createdAt,
      product,
      versions: [...existing, record]
    });
    assertPlanPackageTextLength(encodePlanPackage(packageValue));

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

function assertTextLength(label: string, value: string) {
  if (value.length > PLAN_PACKAGE_V1_LIMITS.maxStringLength) {
    throw new Error(`${label}不能超过${PLAN_PACKAGE_V1_LIMITS.maxStringLength}个字符`);
  }
}
