import { z } from 'zod';
import { db, type CostTemplateRecord, type CurrencyRecord, type PlatformRecord, type VehicleRecord } from '../../db/database';
import type { PricingVersionRecord, ProductRecord } from '../library/types';
import {
  PLAN_PACKAGE_LIMIT_ISSUE,
  PLAN_PACKAGE_V1_LIMITS,
  pricingVersionRecordSchema,
  productRecordSchema
} from '../library/schemas';
import { validatePlanPackageValue } from './planPackage';
import { assertPlanPackageTextSize } from './planPackageSize';

const requiredTables = ['vehicles', 'costTemplates', 'platforms', 'currencies', 'products', 'pricingVersions'] as const;
type BackupTableName = typeof requiredTables[number];

const limitedStringSchema = z.string().max(PLAN_PACKAGE_V1_LIMITS.maxStringLength);
const requiredStringSchema = limitedStringSchema.min(1);
const finiteNumberSchema = z.number().finite();
const seasonalPricesSchema = z.object({
  low: finiteNumberSchema.nonnegative(),
  peak: finiteNumberSchema.nonnegative(),
  superPeak: finiteNumberSchema.nonnegative()
}).strict();
const vehicleSchema = z.object({
  id: requiredStringSchema,
  name: requiredStringSchema,
  capacity: z.number().int().min(3),
  prices: seasonalPricesSchema,
  enabled: z.boolean()
}).strict();
const costTemplateSchema = z.object({
  id: requiredStringSchema,
  name: requiredStringSchema,
  defaultRule: z.enum(['fixed', 'perTraveler']),
  enabled: z.boolean()
}).strict();
const platformSchema = z.object({
  id: requiredStringSchema,
  name: requiredStringSchema,
  feeRate: finiteNumberSchema.min(0).lt(1),
  enabled: z.boolean()
}).strict();
const currencySchema = z.object({
  code: requiredStringSchema,
  name: requiredStringSchema,
  symbol: limitedStringSchema,
  cnyPerUnit: finiteNumberSchema.positive(),
  enabled: z.boolean()
}).strict();

const MAX_BACKUP_ROWS_PER_TABLE = 10_000;
const backupSchema = z.object({
  format: z.literal('china-tourism-backup'),
  formatVersion: z.literal(1),
  exportedAt: z.iso.datetime(),
  appVersion: requiredStringSchema,
  tables: z.object({
    vehicles: z.array(vehicleSchema).max(MAX_BACKUP_ROWS_PER_TABLE),
    costTemplates: z.array(costTemplateSchema).max(MAX_BACKUP_ROWS_PER_TABLE),
    platforms: z.array(platformSchema).max(MAX_BACKUP_ROWS_PER_TABLE),
    currencies: z.array(currencySchema).max(MAX_BACKUP_ROWS_PER_TABLE),
    products: z.array(productRecordSchema).max(MAX_BACKUP_ROWS_PER_TABLE),
    pricingVersions: z.array(pricingVersionRecordSchema).max(MAX_BACKUP_ROWS_PER_TABLE)
  }).strict()
}).strict();

export interface FullBackup {
  format: 'china-tourism-backup';
  formatVersion: 1;
  exportedAt: string;
  appVersion: string;
  tables: {
    vehicles: VehicleRecord[];
    costTemplates: CostTemplateRecord[];
    platforms: PlatformRecord[];
    currencies: CurrencyRecord[];
    products: ProductRecord[];
    pricingVersions: PricingVersionRecord[];
  };
}

export interface RestoreTableSummary {
  added: number;
  copied: number;
  skipped: number;
}

export interface RestoreSummary {
  mode: 'merge';
  added: number;
  copied: number;
  skipped: number;
  tables: Record<BackupTableName, RestoreTableSummary>;
}

export async function createFullBackup(appVersion: string): Promise<string> {
  return db.transaction('r', db.tables, async () => {
    const tables = {
      vehicles: await db.vehicles.toArray(),
      costTemplates: await db.costTemplates.toArray(),
      platforms: await db.platforms.toArray(),
      currencies: await db.currencies.toArray(),
      products: await db.products.toArray(),
      pricingVersions: await db.pricingVersions.toArray()
    };
    const backup = validateBackupValue({
      format: 'china-tourism-backup',
      formatVersion: 1,
      exportedAt: new Date().toISOString(),
      appVersion,
      tables
    });
    const text = JSON.stringify(backup, null, 2);
    assertPlanPackageTextSize(text);
    return text;
  });
}

export function inspectFullBackup(text: string): FullBackup {
  assertPlanPackageTextSize(text);
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('备份文件不是有效的 JSON');
  }

  if (isRecord(raw) && 'formatVersion' in raw && raw.formatVersion !== 1) {
    throw new Error('备份文件版本不受支持');
  }
  for (const name of requiredTables) {
    if (!isRecord(raw) || !isRecord(raw.tables) || !Array.isArray(raw.tables[name])) {
      throw new Error(`备份文件缺少${name}数据`);
    }
  }
  return validateBackupValue(raw);
}

export async function restoreFullBackup(
  text: string,
  mode: 'merge' | 'replaceAfterSafetyCopy',
  safetyCopySaved = false
): Promise<RestoreSummary> {
  const backup = inspectFullBackup(text);
  if (mode === 'replaceAfterSafetyCopy' && !safetyCopySaved) {
    throw new Error('请先保存当前数据的安全备份');
  }
  if (mode !== 'merge' && mode !== 'replaceAfterSafetyCopy') {
    throw new Error('不支持的恢复模式');
  }

  return db.transaction('rw', db.tables, async () => {
    const tables = emptyTableSummaries();

    await mergeConfigurationTable('vehicles', backup.tables.vehicles, 'id', tables.vehicles);
    await mergeConfigurationTable('costTemplates', backup.tables.costTemplates, 'id', tables.costTemplates);
    await mergeConfigurationTable('platforms', backup.tables.platforms, 'id', tables.platforms);
    await mergeConfigurationTable('currencies', backup.tables.currencies, 'code', tables.currencies);

    const localProducts = await db.products.toArray();
    const localVersions = await db.pricingVersions.toArray();
    const productIds = new Set(localProducts.map(({ id }) => id));
    const productCodes = new Set(localProducts.map(({ code }) => code));
    const versionIds = new Set(localVersions.map(({ id }) => id));
    const productIdMap = new Map<string, string>();

    for (const source of backup.tables.products) {
      const hasConflict = productIds.has(source.id) || productCodes.has(source.code);
      const id = hasConflict ? availableCopyValue(source.id, productIds) : source.id;
      const code = hasConflict ? availableCopyValue(source.code, productCodes) : source.code;
      const record: ProductRecord = {
        ...source,
        id,
        code,
        name: hasConflict ? appendWithinLimit(source.name, '（恢复副本）') : source.name
      };
      await db.products.add(record);
      productIds.add(id);
      productCodes.add(code);
      productIdMap.set(source.id, id);
      increment(hasConflict ? 'copied' : 'added', tables.products);
    }

    for (const source of backup.tables.pricingVersions) {
      const productId = productIdMap.get(source.productId);
      if (!productId) throw new Error('备份文件业务数据不一致');
      const remappedProduct = productId !== source.productId;
      const idConflict = versionIds.has(source.id);
      const id = remappedProduct || idConflict ? availableCopyValue(source.id, versionIds) : source.id;
      await db.pricingVersions.add({ ...source, id, productId });
      versionIds.add(id);
      increment(remappedProduct || idConflict ? 'copied' : 'added', tables.pricingVersions);
    }

    const totals = requiredTables.reduce(
      (summary, name) => ({
        added: summary.added + tables[name].added,
        copied: summary.copied + tables[name].copied,
        skipped: summary.skipped + tables[name].skipped
      }),
      { added: 0, copied: 0, skipped: 0 }
    );
    return { mode: 'merge', ...totals, tables };
  });
}

function validateBackupValue(raw: unknown): FullBackup {
  const parsed = backupSchema.safeParse(raw);
  if (!parsed.success) {
    if (parsed.error.issues.some(isSafetyLimitIssue)) throw new Error('文件过大或内容异常');
    throw new Error('备份文件内容不完整或已损坏');
  }
  assertUnique(parsed.data.tables.vehicles.map(({ id }) => id));
  assertUnique(parsed.data.tables.costTemplates.map(({ id }) => id));
  assertUnique(parsed.data.tables.platforms.map(({ id }) => id));
  assertUnique(parsed.data.tables.currencies.map(({ code }) => code));
  assertUnique(parsed.data.tables.products.map(({ id }) => id));
  assertUnique(parsed.data.tables.products.map(({ code }) => code));
  assertUnique(parsed.data.tables.pricingVersions.map(({ id }) => id));
  assertUnique(parsed.data.tables.pricingVersions.map(({ productId, versionNumber }) => `${productId}\u0000${versionNumber}`));

  const products = new Map(parsed.data.tables.products.map((product) => [product.id, product]));
  for (const version of parsed.data.tables.pricingVersions) {
    const product = products.get(version.productId);
    if (!product) throw new Error('备份文件业务数据不一致');
    try {
      validatePlanPackageValue({
        format: 'china-tourism-plan',
        formatVersion: 1,
        exportedAt: parsed.data.exportedAt,
        product,
        versions: [version]
      });
    } catch (caught) {
      if (caught instanceof Error && caught.message.includes('业务数据不一致')) {
        throw new Error('备份文件业务数据不一致');
      }
      throw new Error('备份文件内容不完整或已损坏');
    }
  }
  return parsed.data;
}

async function mergeConfigurationTable<
  Name extends 'vehicles' | 'costTemplates' | 'platforms' | 'currencies',
  RecordType extends FullBackup['tables'][Name],
  Row extends RecordType[number],
  Key extends Extract<keyof Row, string>
>(name: Name, rows: RecordType, key: Key, summary: RestoreTableSummary): Promise<void> {
  const table = db.table(name);
  const localRows = await table.toArray() as Row[];
  const localByKey = new Map(localRows.map((row) => [String(row[key]), row]));
  const usedKeys = new Set(localByKey.keys());
  for (const source of rows as Row[]) {
    const sourceKey = String(source[key]);
    const local = localByKey.get(sourceKey);
    if (!local) {
      await table.add(source);
      usedKeys.add(sourceKey);
      localByKey.set(sourceKey, source);
      summary.added += 1;
      continue;
    }
    if (recordsEqual(local, source)) {
      summary.skipped += 1;
      continue;
    }
    const copyKey = availableCopyValue(sourceKey, usedKeys);
    const copy = {
      ...source,
      [key]: copyKey,
      name: appendWithinLimit(String((source as { name: string }).name), '（恢复副本）')
    } as Row;
    await table.add(copy);
    usedKeys.add(copyKey);
    localByKey.set(copyKey, copy);
    summary.copied += 1;
  }
}

function emptyTableSummaries(): Record<BackupTableName, RestoreTableSummary> {
  return Object.fromEntries(requiredTables.map((name) => [name, { added: 0, copied: 0, skipped: 0 }])) as Record<BackupTableName, RestoreTableSummary>;
}

function availableCopyValue(source: string, used: ReadonlySet<string>): string {
  let number = 1;
  let suffix = '-COPY';
  let candidate = appendWithinLimit(source, suffix);
  while (used.has(candidate)) {
    number += 1;
    suffix = `-COPY-${number}`;
    candidate = appendWithinLimit(source, suffix);
  }
  return candidate;
}

function appendWithinLimit(value: string, suffix: string): string {
  return `${value.slice(0, Math.max(0, PLAN_PACKAGE_V1_LIMITS.maxStringLength - suffix.length))}${suffix}`;
}

function recordsEqual(left: unknown, right: unknown): boolean {
  return JSON.stringify(canonicalValue(left)) === JSON.stringify(canonicalValue(right));
}

function canonicalValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalValue);
  if (!isRecord(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonicalValue(value[key])]));
}

function assertUnique(values: string[]): void {
  if (new Set(values).size !== values.length) throw new Error('备份文件业务数据不一致');
}

function increment(kind: 'added' | 'copied', summary: RestoreTableSummary): void {
  summary[kind] += 1;
}

function isSafetyLimitIssue(issue: { code: string; message: string }): boolean {
  const origin = (issue as { origin?: string }).origin;
  return issue.message === PLAN_PACKAGE_LIMIT_ISSUE || issue.code === 'too_big' && (origin === 'string' || origin === 'array');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
