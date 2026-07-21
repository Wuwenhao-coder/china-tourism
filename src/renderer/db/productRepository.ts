import { db } from './database';
import type { ProductRecord } from '../domain/library/types';
import { PLAN_PACKAGE_V1_LIMITS, productRecordSchema } from '../domain/library/schemas';

export const productRepository = {
  async create(input: Pick<ProductRecord, 'code' | 'name' | 'tags'>) {
    assertTextLength('产品编号', input.code);
    assertTextLength('产品名称', input.name);
    if (input.tags.length > PLAN_PACKAGE_V1_LIMITS.maxProductTags) {
      throw new Error(`产品标签不能超过${PLAN_PACKAGE_V1_LIMITS.maxProductTags}个`);
    }
    input.tags.forEach((tag) => assertTextLength('产品标签', tag));
    const now = new Date().toISOString();
    const record: ProductRecord = {
      ...input,
      id: crypto.randomUUID(),
      archivedAt: null,
      createdAt: now,
      updatedAt: now
    };

    const parsed = productRecordSchema.safeParse(record);
    if (!parsed.success) throw new Error('产品数据格式不正确');
    await db.products.add(parsed.data);
    return parsed.data;
  },
  list: (archived: boolean) =>
    db.products.filter((product) => (archived ? product.archivedAt !== null : product.archivedAt === null)).sortBy('updatedAt'),
  archive: archiveProduct,
  restore: restoreProduct
};

export async function archiveProduct(id: string) {
  const now = new Date().toISOString();
  const updated = await db.products.update(id, { archivedAt: now, updatedAt: now });
  if (updated === 0) throw new Error('产品不存在');
}

export async function restoreProduct(id: string) {
  const updated = await db.products.update(id, {
    archivedAt: null,
    updatedAt: new Date().toISOString()
  });
  if (updated === 0) throw new Error('产品不存在');
}

function assertTextLength(label: string, value: string) {
  if (value.length > PLAN_PACKAGE_V1_LIMITS.maxStringLength) {
    throw new Error(`${label}不能超过${PLAN_PACKAGE_V1_LIMITS.maxStringLength}个字符`);
  }
}
