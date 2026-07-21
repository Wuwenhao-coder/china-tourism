import { db } from '../../db/database';
import type { PricingVersionRecord, ProductRecord } from '../library/types';
import { planPackageHeaderSchema, tourPlanPackageSchema } from '../library/schemas';

export interface TourPlanPackage {
  format: 'china-tourism-plan';
  formatVersion: 1;
  exportedAt: string;
  product: ProductRecord;
  versions: PricingVersionRecord[];
}

export interface ImportedPlanPackage {
  product: ProductRecord;
  versions: PricingVersionRecord[];
}

export function encodePlanPackage(value: TourPlanPackage): string {
  return JSON.stringify({
    format: value.format,
    formatVersion: value.formatVersion,
    exportedAt: value.exportedAt,
    product: value.product,
    versions: value.versions
  }, null, 2);
}

export function decodePlanPackage(text: string): TourPlanPackage {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('方案文件不是有效的 JSON');
  }

  if (isRecord(raw) && 'formatVersion' in raw && raw.formatVersion !== 1) {
    throw new Error('方案文件版本不受支持');
  }
  if (!planPackageHeaderSchema.safeParse(raw).success) {
    throw new Error('方案文件格式不正确');
  }
  if (!isRecord(raw) || !('product' in raw) || !Array.isArray(raw.versions)) {
    throw new Error('方案文件缺少产品或版本数据');
  }

  const parsed = tourPlanPackageSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error('方案文件内容不完整或已损坏');
  }
  return parsed.data;
}

export async function exportPlanPackage(productId: string, versionIds?: string[]): Promise<string> {
  const product = await db.products.get(productId);
  if (!product) {
    throw new Error('产品不存在');
  }

  const allVersions = await db.pricingVersions.where('productId').equals(productId).toArray();
  const requestedIds = versionIds ? new Set(versionIds) : undefined;
  const versions = allVersions
    .filter((version) => !requestedIds || requestedIds.has(version.id))
    .sort((left, right) => left.versionNumber - right.versionNumber);
  if (requestedIds && versions.length !== requestedIds.size) {
    throw new Error('核价版本不存在');
  }

  return encodePlanPackage({
    format: 'china-tourism-plan',
    formatVersion: 1,
    exportedAt: new Date().toISOString(),
    product,
    versions
  });
}

export async function importPlanPackage(text: string): Promise<ImportedPlanPackage> {
  const source = decodePlanPackage(text);

  return db.transaction('rw', db.products, db.pricingVersions, async () => {
    const conflict = await db.products.where('code').equals(source.product.code).first();
    const productId = crypto.randomUUID();
    const now = new Date().toISOString();
    const code = conflict ? await availableCopyCode(source.product.code) : source.product.code;
    const product: ProductRecord = {
      ...source.product,
      id: productId,
      code,
      name: conflict ? `${source.product.name}（导入副本）` : source.product.name,
      createdAt: now,
      updatedAt: now
    };
    const versions: PricingVersionRecord[] = source.versions.map((version) => ({
      ...version,
      id: crypto.randomUUID(),
      productId
    }));

    await db.products.add(product);
    if (versions.length > 0) {
      await db.pricingVersions.bulkAdd(versions);
    }
    return { product, versions };
  });
}

async function availableCopyCode(sourceCode: string): Promise<string> {
  const base = `${sourceCode}-COPY-${Date.now()}`;
  let candidate = base;
  let suffix = 2;
  while (await db.products.where('code').equals(candidate).first()) {
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
  return candidate;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
