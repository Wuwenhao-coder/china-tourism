import 'fake-indexeddb/auto';
import Dexie, { type Table } from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../../src/renderer/db/database';
import { productRepository } from '../../../src/renderer/db/productRepository';
import { versionRepository } from '../../../src/renderer/db/versionRepository';

beforeEach(async () => {
  await db.delete();
  await db.open();
});

afterEach(async () => {
  await db.delete();
});

describe('product and pricing version repositories', () => {
  it('appends V2 and leaves V1 unchanged', async () => {
    const product = await productRepository.create({
      code: 'SH-DT-001',
      name: '上海市区精品一日游',
      tags: []
    });
    const v1 = await versionRepository.saveSnapshot(
      product.id,
      '初始核价',
      { marker: 'v1' } as never,
      { breakEvenPax: 8 } as never
    );
    const v2 = await versionRepository.copyAsNewVersion(v1.id, '调整门票');

    expect(v1.versionNumber).toBe(1);
    expect(v2.versionNumber).toBe(2);
    expect((await versionRepository.get(v1.id))?.inputs).toEqual({ marker: 'v1' });
  });

  it('persists a cloned snapshot when the caller later mutates its input', async () => {
    const product = await productRepository.create({
      code: 'SH-DT-002',
      name: '快照测试产品',
      tags: []
    });
    const inputs = { marker: 'before-save' } as never;
    const results = { breakEvenPax: 8 } as never;

    const version = await versionRepository.saveSnapshot(product.id, '初始核价', inputs, results);
    (inputs as { marker: string }).marker = 'after-save';
    (results as { breakEvenPax: number }).breakEvenPax = 99;

    expect((await versionRepository.get(version.id))?.inputs).toEqual({ marker: 'before-save' });
    expect((await versionRepository.get(version.id))?.results).toEqual({ breakEvenPax: 8 });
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
});
