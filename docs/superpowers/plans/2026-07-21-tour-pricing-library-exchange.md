# Tour Pricing Library and Exchange Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a searchable product library, immutable pricing-version snapshots, safe product-package exchange, archive recovery, and full local backup/restore.

**Architecture:** Extend the Dexie database with products and append-only version snapshots. Keep import/export formats versioned and Zod-validated, route every mutation through repositories, and never update an existing pricing-version record in place.

**Tech Stack:** The phase 1 Electron/React/TypeScript/Dexie/Zod stack, Vitest 4.1.10, Testing Library 16.3.2, Playwright 1.61.1.

## Global Constraints

- Phase 1 core plan must be complete and passing before this plan starts.
- Each computer owns an independent database; no automatic synchronization.
- A saved pricing version is immutable and keeps inputs, results, vehicle, platform-rate, and exchange-rate snapshots.
- Editing a saved version always creates a new version number.
- Import conflicts create a separate product copy; import never silently overwrites existing local data.
- Product deletion defaults to archive; permanent deletion requires explicit confirmation.
- Product packages and full backups must be usable without network access.
- Use `npm.cmd` in PowerShell commands.

---

## File Structure

- `src/renderer/db/database.ts`: Dexie schema version 2 with products and pricingVersions.
- `src/renderer/domain/library/types.ts`: product, snapshot, package, and backup types.
- `src/renderer/domain/library/schemas.ts`: Zod validation for imported files.
- `src/renderer/db/productRepository.ts`: product search, archive, and copy operations.
- `src/renderer/db/versionRepository.ts`: append-only save/list/copy operations.
- `src/renderer/domain/exchange/planPackage.ts`: deterministic package serialization and safe import mapping.
- `src/renderer/domain/exchange/fullBackup.ts`: complete database export and non-destructive restore preparation.
- `src/renderer/features/products/ProductLibraryPage.tsx`: searchable list and archive filter.
- `src/renderer/features/products/ProductDetailPage.tsx`: version timeline and actions.
- `src/renderer/features/products/SaveVersionDialog.tsx`: version name/description capture.
- `src/renderer/features/exchange/ImportDialog.tsx`: file validation and conflict preview.
- `tests/unit/library/*.test.ts`: repository immutability and exchange tests.
- `tests/component/ProductLibraryPage.test.tsx`: library interaction tests.
- `tests/e2e/product-version-exchange.spec.ts`: full save/export/import flow.

### Task 1: Product and Immutable Version Schema

**Files:**
- Modify: `src/renderer/db/database.ts`
- Create: `src/renderer/domain/library/types.ts`
- Create: `src/renderer/db/productRepository.ts`
- Create: `src/renderer/db/versionRepository.ts`
- Create: `tests/unit/library/versionRepository.test.ts`

**Interfaces:**
- Consumes: `PricingInput` and `PricingResult` from phase 1.
- Produces: `ProductRecord`, `PricingVersionRecord`, `productRepository`, and append-only `versionRepository.saveSnapshot()`.

- [ ] **Step 1: Write a failing immutability test**

```ts
// tests/unit/library/versionRepository.test.ts
import 'fake-indexeddb/auto';
import { beforeEach, expect, it } from 'vitest';
import { db } from '../../../src/renderer/db/database';
import { productRepository } from '../../../src/renderer/db/productRepository';
import { versionRepository } from '../../../src/renderer/db/versionRepository';

beforeEach(async () => { await db.delete(); await db.open(); });
it('appends V2 and leaves V1 unchanged', async () => {
  const product = await productRepository.create({ code: 'SH-DT-001', name: '上海市区精品一日游', tags: [] });
  const v1 = await versionRepository.saveSnapshot(product.id, '初始核价', { marker: 'v1' } as never, { breakEvenPax: 8 } as never);
  const v2 = await versionRepository.copyAsNewVersion(v1.id, '调整门票');
  expect(v1.versionNumber).toBe(1);
  expect(v2.versionNumber).toBe(2);
  expect((await versionRepository.get(v1.id))?.inputs).toEqual({ marker: 'v1' });
});
```

- [ ] **Step 2: Run the repository test and verify failure**

Run: `npm.cmd test -- tests/unit/library/versionRepository.test.ts`

Expected: FAIL because version tables and repositories do not exist.

- [ ] **Step 3: Add schema version 2 and append-only repositories**

```ts
// src/renderer/domain/library/types.ts
import type { PricingInput, PricingResult } from '../pricing/calculator';
export interface ProductRecord { id: string; code: string; name: string; tags: string[]; archivedAt: string | null; createdAt: string; updatedAt: string }
export interface PricingVersionRecord { id: string; productId: string; versionNumber: number; name: string; description: string; createdAt: string; schemaVersion: 1; inputs: PricingInput; results: PricingResult }
export interface VersionSummary { id: string; productId: string; versionNumber: number; name: string; createdAt: string; benchmarkPax: number; breakEvenPax: number | null }
```

Add to `PricingDatabase`:

```ts
products!: Table<ProductRecord, string>;
pricingVersions!: Table<PricingVersionRecord, string>;
// constructor
this.version(2).stores({
  vehicles: 'id,name,enabled', costTemplates: 'id,name,enabled', platforms: 'id,name,enabled', currencies: 'code,enabled',
  products: 'id,&code,name,archivedAt,updatedAt',
  pricingVersions: 'id,[productId+versionNumber],productId,createdAt'
});
```

`saveSnapshot` must run a Dexie transaction, read the highest version for the product, deep-clone inputs/results with `structuredClone`, and insert a new UUID record. The repository must expose no update method for `pricingVersions`.

```ts
// src/renderer/db/productRepository.ts
import { db } from './database';
import type { ProductRecord } from '../domain/library/types';
export const productRepository = {
  async create(input: Pick<ProductRecord, 'code' | 'name' | 'tags'>) {
    const now = new Date().toISOString();
    const record: ProductRecord = { ...input, id: crypto.randomUUID(), archivedAt: null, createdAt: now, updatedAt: now };
    await db.products.add(record);
    return record;
  },
  list: (archived: boolean) => db.products.filter(x => archived ? x.archivedAt !== null : x.archivedAt === null).sortBy('updatedAt'),
  archive: (id: string) => db.products.update(id, { archivedAt: new Date().toISOString(), updatedAt: new Date().toISOString() }),
  restore: (id: string) => db.products.update(id, { archivedAt: null, updatedAt: new Date().toISOString() })
};
```

```ts
// src/renderer/db/versionRepository.ts
import { db } from './database';
import type { PricingInput, PricingResult } from '../domain/pricing/calculator';
import type { PricingVersionRecord } from '../domain/library/types';
export const versionRepository = {
  get: (id: string) => db.pricingVersions.get(id),
  list: (productId: string) => db.pricingVersions.where('productId').equals(productId).sortBy('versionNumber'),
  async saveSnapshot(productId: string, name: string, inputs: PricingInput, results: PricingResult, description = '') {
    return db.transaction('rw', db.products, db.pricingVersions, async () => {
      const existing = await db.pricingVersions.where('productId').equals(productId).sortBy('versionNumber');
      const record: PricingVersionRecord = { id: crypto.randomUUID(), productId, versionNumber: (existing.at(-1)?.versionNumber ?? 0) + 1, name, description, createdAt: new Date().toISOString(), schemaVersion: 1, inputs: structuredClone(inputs), results: structuredClone(results) };
      await db.pricingVersions.add(record);
      await db.products.update(productId, { updatedAt: record.createdAt });
      return record;
    });
  },
  async copyAsNewVersion(sourceId: string, name: string) {
    const source = await db.pricingVersions.get(sourceId);
    if (!source) throw new Error('核价版本不存在');
    return this.saveSnapshot(source.productId, name, source.inputs, source.results, `复制自V${source.versionNumber}`);
  }
};
```

- [ ] **Step 4: Run repository and migration tests**

Run: `npm.cmd test -- tests/unit/library`

Expected: V1 remains unchanged, V2 is appended, product codes are unique, and database version 1 data survives opening version 2.

- [ ] **Step 5: Commit**

```powershell
git add src/renderer/db src/renderer/domain/library tests/unit/library
git commit -m "feat: add immutable product pricing versions"
```

### Task 2: Product Library and Version Timeline UI

**Files:**
- Create: `src/renderer/features/products/ProductLibraryPage.tsx`
- Create: `src/renderer/features/products/ProductDetailPage.tsx`
- Create: `src/renderer/features/products/SaveVersionDialog.tsx`
- Modify: `src/renderer/App.tsx`
- Create: `tests/component/ProductLibraryPage.test.tsx`
- Create: `tests/component/ProductDetailPage.test.tsx`

**Interfaces:**
- Consumes: product/version repositories and phase 1 workbench draft/result.
- Produces: `openDraftFromVersion(versionId)`, `saveCurrentDraftAsVersion(productId, name, description)`, searchable active/archive views, and version timeline actions.

- [ ] **Step 1: Write failing library behavior tests**

```tsx
// tests/component/ProductLibraryPage.test.tsx
import 'fake-indexeddb/auto';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { ProductLibraryPage } from '../../src/renderer/features/products/ProductLibraryPage';
import { db } from '../../src/renderer/db/database';
import { productRepository } from '../../src/renderer/db/productRepository';

it('searches by product code and separates archived products', async () => {
  await db.delete(); await db.open();
  await productRepository.create({ code: 'SH-DT-001', name: '上海市区精品一日游', tags: [] });
  render(<ProductLibraryPage />);
  fireEvent.change(screen.getByLabelText('搜索产品'), { target: { value: 'SH-DT-001' } });
  expect(await screen.findByText('上海市区精品一日游')).toBeVisible();
  fireEvent.click(screen.getByRole('tab', { name: '已归档' }));
  expect(screen.queryByText('上海市区精品一日游')).not.toBeInTheDocument();
});
```

- [ ] **Step 2: Run the component tests and verify failure**

Run: `npm.cmd test -- tests/component/ProductLibraryPage.test.tsx tests/component/ProductDetailPage.test.tsx`

Expected: FAIL because library pages do not exist.

- [ ] **Step 3: Implement library, detail, and save-version components**

`ProductLibraryPage` must expose 新建产品、复制产品、归档、恢复、搜索 and active/archive tabs. `ProductDetailPage` must show versions newest first with 只读查看、复制为新版本、导出方案、导出Excel actions. `SaveVersionDialog` must require a non-empty version name, display the next version number, and call `versionRepository.saveSnapshot` exactly once.

```tsx
// src/renderer/features/products/SaveVersionDialog.tsx
import { useState } from 'react';
export function SaveVersionDialog({ nextVersion, onSave }: { nextVersion: number; onSave(name: string, description: string): Promise<void> }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  return <form onSubmit={async e => { e.preventDefault(); if (!name.trim()) { setError('请输入版本名称'); return; } await onSave(name.trim(), description.trim()); }}>
    <h2>保存为V{nextVersion}</h2>
    <label>版本名称<input aria-label="版本名称" value={name} onChange={e => setName(e.target.value)} /></label>
    <label>版本说明<textarea aria-label="版本说明" value={description} onChange={e => setDescription(e.target.value)} /></label>
    {error && <p role="alert">{error}</p>}<button type="submit">确认保存</button>
  </form>;
}
```

- [ ] **Step 4: Run component and type checks**

Run: `npm.cmd test -- tests/component/ProductLibraryPage.test.tsx tests/component/ProductDetailPage.test.tsx && npm.cmd check`

Expected: search, archive filter, version-order, save dialog, and read-only labels pass.

- [ ] **Step 5: Commit**

```powershell
git add src/renderer/features/products src/renderer/App.tsx tests/component
git commit -m "feat: add product library and version timeline"
```

### Task 3: Versioned Product Package Export and Safe Import

**Files:**
- Create: `src/renderer/domain/library/schemas.ts`
- Create: `src/renderer/domain/exchange/planPackage.ts`
- Create: `src/renderer/features/exchange/ImportDialog.tsx`
- Create: `tests/unit/library/planPackage.test.ts`
- Create: `tests/component/ImportDialog.test.tsx`

**Interfaces:**
- Consumes: `ProductRecord`, `PricingVersionRecord`, product/version repositories.
- Produces: `exportPlanPackage(productId, versionIds?)`, `decodePlanPackage(text)`, and copy-on-conflict `importPlanPackage(text)`.

- [ ] **Step 1: Write failing round-trip and conflict tests**

```ts
// tests/unit/library/planPackage.test.ts
import { expect, it } from 'vitest';
import { decodePlanPackage, encodePlanPackage } from '../../../src/renderer/domain/exchange/planPackage';

it('round-trips a versioned product package', () => {
  const source = { format: 'china-tourism-plan', formatVersion: 1, exportedAt: '2026-07-21T00:00:00.000Z', product: { id: 'p1', code: 'SH-DT-001', name: '上海市区精品一日游', tags: [], archivedAt: null, createdAt: '', updatedAt: '' }, versions: [] } as const;
  expect(decodePlanPackage(encodePlanPackage(source))).toEqual(source);
});

it('rejects an unknown package version', () => {
  expect(() => decodePlanPackage('{"format":"china-tourism-plan","formatVersion":2}')).toThrow('方案文件版本不受支持');
});
```

- [ ] **Step 2: Run package tests and verify failure**

Run: `npm.cmd test -- tests/unit/library/planPackage.test.ts`

Expected: FAIL because the exchange module does not exist.

- [ ] **Step 3: Implement deterministic JSON package validation and copy-on-conflict**

```ts
// src/renderer/domain/library/schemas.ts
import { z } from 'zod';
export const planPackageHeaderSchema = z.object({
  format: z.literal('china-tourism-plan'),
  formatVersion: z.literal(1),
  exportedAt: z.iso.datetime()
});
```

`encodePlanPackage` must use two-space JSON indentation and a stable top-level key order. `decodePlanPackage` must parse JSON, validate the header and full product/version payload, and convert any Zod failure to a Chinese message. `importPlanPackage` must create a new product UUID and append “（导入副本）” when the code already exists; it must rewrite all imported version `productId` values and preserve snapshot contents.

```ts
// src/renderer/domain/exchange/planPackage.ts
import { planPackageHeaderSchema } from '../library/schemas';
import type { PricingVersionRecord, ProductRecord } from '../library/types';
import { db } from '../../db/database';
export interface TourPlanPackage { format: 'china-tourism-plan'; formatVersion: 1; exportedAt: string; product: ProductRecord; versions: PricingVersionRecord[] }
export const encodePlanPackage = (value: TourPlanPackage) => JSON.stringify({ format: value.format, formatVersion: value.formatVersion, exportedAt: value.exportedAt, product: value.product, versions: value.versions }, null, 2);
export function decodePlanPackage(text: string): TourPlanPackage {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new Error('方案文件不是有效的JSON'); }
  const header = planPackageHeaderSchema.safeParse(raw);
  if (!header.success) throw new Error((raw as { formatVersion?: number })?.formatVersion !== 1 ? '方案文件版本不受支持' : '方案文件格式不正确');
  const value = raw as TourPlanPackage;
  if (!value.product?.id || !Array.isArray(value.versions)) throw new Error('方案文件缺少产品或版本数据');
  return value;
}
export async function exportPlanPackage(productId: string, versionIds?: string[]) {
  const product = await db.products.get(productId);
  if (!product) throw new Error('产品不存在');
  const all = await db.pricingVersions.where('productId').equals(productId).toArray();
  const versions = versionIds ? all.filter(version => versionIds.includes(version.id)) : all;
  return encodePlanPackage({ format: 'china-tourism-plan', formatVersion: 1, exportedAt: new Date().toISOString(), product, versions });
}
export async function importPlanPackage(text: string) {
  const source = decodePlanPackage(text);
  return db.transaction('rw', db.products, db.pricingVersions, async () => {
    const conflict = await db.products.where('code').equals(source.product.code).first();
    const productId = crypto.randomUUID();
    const now = new Date().toISOString();
    const product = { ...source.product, id: productId, code: conflict ? `${source.product.code}-COPY-${Date.now()}` : source.product.code, name: conflict ? `${source.product.name}（导入副本）` : source.product.name, createdAt: now, updatedAt: now };
    const versions = source.versions.map(version => ({ ...version, id: crypto.randomUUID(), productId }));
    await db.products.add(product);
    await db.pricingVersions.bulkAdd(versions);
    return { product, versions };
  });
}
```

- [ ] **Step 4: Run unit and dialog tests**

Run: `npm.cmd test -- tests/unit/library/planPackage.test.ts tests/component/ImportDialog.test.tsx`

Expected: exact round-trip, corrupt JSON rejection, unsupported version rejection, and non-overwriting conflict import pass.

- [ ] **Step 5: Commit**

```powershell
git add src/renderer/domain/library src/renderer/domain/exchange src/renderer/features/exchange tests
git commit -m "feat: add safe product plan exchange"
```

### Task 4: Archive, Full Backup, and Non-Destructive Restore

**Files:**
- Create: `src/renderer/domain/exchange/fullBackup.ts`
- Modify: `src/renderer/db/productRepository.ts`
- Modify: `src/renderer/features/products/ProductLibraryPage.tsx`
- Create: `tests/unit/library/fullBackup.test.ts`
- Create: `tests/component/ArchiveActions.test.tsx`

**Interfaces:**
- Consumes: all Dexie tables.
- Produces: `createFullBackup()`, `inspectFullBackup(text)`, `restoreFullBackup(text, mode, safetyCopySaved)`, `archiveProduct(id)`, and `restoreProduct(id)`.

- [ ] **Step 1: Write failing backup safety tests**

```ts
// tests/unit/library/fullBackup.test.ts
import { expect, it } from 'vitest';
import { inspectFullBackup } from '../../../src/renderer/domain/exchange/fullBackup';

it('refuses a backup missing required tables', () => {
  expect(() => inspectFullBackup('{"format":"china-tourism-backup","formatVersion":1,"tables":{}}')).toThrow('备份文件缺少products数据');
});
```

- [ ] **Step 2: Run the backup test and verify failure**

Run: `npm.cmd test -- tests/unit/library/fullBackup.test.ts`

Expected: FAIL because `fullBackup.ts` does not exist.

- [ ] **Step 3: Implement backup manifest, merge, and guarded replacement**

The backup JSON must contain `format`, `formatVersion`, `exportedAt`, `appVersion`, and arrays for vehicles, costTemplates, platforms, currencies, products, and pricingVersions. `replaceAfterSafetyCopy` must first return a fresh backup payload for the current database; the UI writes that safety copy before calling the destructive replacement transaction. Merge mode must remap conflicting product/version IDs and never overwrite rows.

```ts
// src/renderer/domain/exchange/fullBackup.ts
import { db } from '../../db/database';
const requiredTables = ['vehicles','costTemplates','platforms','currencies','products','pricingVersions'] as const;
export async function createFullBackup(appVersion: string) {
  const tables = Object.fromEntries(await Promise.all(requiredTables.map(async name => [name, await db.table(name).toArray()])));
  return JSON.stringify({ format: 'china-tourism-backup', formatVersion: 1, exportedAt: new Date().toISOString(), appVersion, tables }, null, 2);
}
export function inspectFullBackup(text: string) {
  let value: { format?: string; formatVersion?: number; tables?: Record<string, unknown[]> };
  try { value = JSON.parse(text); } catch { throw new Error('备份文件不是有效的JSON'); }
  if (value.format !== 'china-tourism-backup' || value.formatVersion !== 1) throw new Error('备份文件格式或版本不受支持');
  for (const name of requiredTables) if (!Array.isArray(value.tables?.[name])) throw new Error(`备份文件缺少${name}数据`);
  return value as { format: 'china-tourism-backup'; formatVersion: 1; tables: Record<typeof requiredTables[number], unknown[]> };
}
export async function restoreFullBackup(text: string, mode: 'merge' | 'replaceAfterSafetyCopy', safetyCopySaved = false) {
  const backup = inspectFullBackup(text);
  if (mode === 'replaceAfterSafetyCopy' && !safetyCopySaved) throw new Error('请先保存当前数据的安全备份');
  await db.transaction('rw', db.tables, async () => {
    if (mode === 'replaceAfterSafetyCopy') {
      for (const table of db.tables) await table.clear();
      for (const name of requiredTables) await db.table(name).bulkAdd(backup.tables[name]);
      return;
    }
    const productIdMap = new Map<string, string>();
    for (const raw of backup.tables.products as Array<{ id: string; code: string; name: string }>) {
      const id = crypto.randomUUID(); productIdMap.set(raw.id, id);
      await db.products.add({ ...raw, id, code: `${raw.code}-MERGE-${Date.now()}`, name: `${raw.name}（恢复副本）` });
    }
    for (const raw of backup.tables.pricingVersions as Array<{ id: string; productId: string }>) await db.pricingVersions.add({ ...raw, id: crypto.randomUUID(), productId: productIdMap.get(raw.productId)! });
    for (const name of ['vehicles','costTemplates','platforms','currencies'] as const) {
      const table = db.table(name);
      for (const raw of backup.tables[name]) {
        const key = table.schema.primKey.keyPath as string;
        if (!await table.get((raw as Record<string, unknown>)[key])) await table.add(raw);
      }
    }
  });
}
```

- [ ] **Step 4: Run backup/archive tests and quality gate**

Run: `npm.cmd test -- tests/unit/library tests/component/ArchiveActions.test.tsx && npm.cmd check`

Expected: archive/recovery, merge conflict remapping, invalid backup rejection, and safety-copy gating pass.

- [ ] **Step 5: Commit**

```powershell
git add src/renderer/domain/exchange src/renderer/db src/renderer/features/products tests
git commit -m "feat: add archive and local backup recovery"
```

### Task 5: Product-Version Exchange End-to-End Gate

**Files:**
- Create: `tests/e2e/product-version-exchange.spec.ts`
- Modify: `package.json`

**Interfaces:**
- Consumes: completed product, version, import/export, and backup features.
- Produces: a repeatable end-to-end acceptance check for phase 2.

- [ ] **Step 1: Write the end-to-end scenario**

```ts
// tests/e2e/product-version-exchange.spec.ts
import { test, expect } from '@playwright/test';
import { _electron as electron } from 'playwright';
test('saves V1, copies V2, and keeps V1 unchanged', async () => {
  const app = await electron.launch({ args: ['dist-electron/main.js'] });
  const page = await app.firstWindow();
  await page.getByRole('button', { name: '新建产品' }).click();
  await page.getByLabel('产品编号').fill('SH-DT-001');
  await page.getByLabel('产品名称').fill('上海市区精品一日游');
  await page.getByRole('button', { name: '保存为新版本' }).click();
  await page.getByLabel('版本名称').fill('初始核价');
  await page.getByRole('button', { name: '确认保存' }).click();
  await page.getByRole('button', { name: '复制为新版本' }).click();
  await expect(page.getByText('V1 · 初始核价')).toBeVisible();
  await expect(page.getByText('V2')).toBeVisible();
  await app.close();
});
```

- [ ] **Step 2: Build and run the scenario**

Run: `npm.cmd build && npm.cmd test:e2e -- tests/e2e/product-version-exchange.spec.ts`

Expected: FAIL on the first incomplete integration point; fix only the observed wiring defect and rerun.

- [ ] **Step 3: Run the complete phase gate**

Run: `npm.cmd check && npm.cmd build && npm.cmd test:e2e`

Expected: all phase 1 and phase 2 tests pass.

- [ ] **Step 4: Commit**

```powershell
git add tests/e2e package.json package-lock.json
git commit -m "test: verify product version exchange flow"
```

## Phase 2 Completion Gate

Run: `npm.cmd check && npm.cmd build && npm.cmd test:e2e`

Expected: products are searchable and archivable; version snapshots remain immutable after restart; product packages round-trip across independent databases without overwrite; full backup and guarded restore pass.
