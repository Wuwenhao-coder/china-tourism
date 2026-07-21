import { db } from './database';
import type { ProductRecord } from '../domain/library/types';

export const productRepository = {
  async create(input: Pick<ProductRecord, 'code' | 'name' | 'tags'>) {
    const now = new Date().toISOString();
    const record: ProductRecord = {
      ...input,
      id: crypto.randomUUID(),
      archivedAt: null,
      createdAt: now,
      updatedAt: now
    };

    await db.products.add(record);
    return record;
  },
  list: (archived: boolean) =>
    db.products.filter((product) => (archived ? product.archivedAt !== null : product.archivedAt === null)).sortBy('updatedAt'),
  async archive(id: string) {
    const updated = await db.products.update(id, {
      archivedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });
    if (updated === 0) {
      throw new Error('产品不存在');
    }
  },
  async restore(id: string) {
    const updated = await db.products.update(id, {
      archivedAt: null,
      updatedAt: new Date().toISOString()
    });
    if (updated === 0) {
      throw new Error('产品不存在');
    }
  }
};
