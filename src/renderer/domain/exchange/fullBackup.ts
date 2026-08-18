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
import { assertFullBackupTextSize } from './planPackageSize';
import { platformFeeRateSchema } from '../pricing/platformFee';
import { CANONICAL_CNY, normalizeCurrencyCode } from '../pricing/currency';
import { VEHICLE_SNAPSHOT_INTEGRITY_MESSAGE } from '../library/vehicleSnapshot';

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
  category: limitedStringSchema.optional(),
  note: limitedStringSchema.optional(),
  defaultRule: z.enum(['fixed', 'perTraveler']),
  enabled: z.boolean()
}).strict();
const platformSchema = z.object({
  id: requiredStringSchema,
  name: requiredStringSchema,
  feeRate: platformFeeRateSchema,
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
    assertFullBackupTextSize(text);
    return text;
  });
}

export function inspectFullBackup(text: string): FullBackup {
  assertFullBackupTextSize(text);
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
  mode: 'merge' = 'merge'
): Promise<RestoreSummary> {
  if (mode !== 'merge') {
    throw new Error('全量恢复只支持安全合并，不会清空或覆盖本机数据');
  }
  const backup = inspectFullBackup(text);

  return db.transaction('rw', db.tables, async () => {
    const tables = emptyTableSummaries();

    await mergeConfigurationTable('vehicles', backup.tables.vehicles, 'id', tables.vehicles);
    await mergeConfigurationTable('costTemplates', backup.tables.costTemplates, 'id', tables.costTemplates);
    await mergeConfigurationTable('platforms', backup.tables.platforms, 'id', tables.platforms);
    await mergeConfigurationTable('currencies', backup.tables.currencies, 'code', tables.currencies);

    const localProducts = await db.products.toArray();
    const localVersions = await db.pricingVersions.toArray();
    const versionIds = new Set(localVersions.map(({ id }) => id));
    const productsById = new Map(localProducts.map((product) => [product.id, product]));
    const productsByCode = new Map(localProducts.map((product) => [product.code, product]));
    const versionsByProduct = groupVersionsByProduct(localVersions);
    const backupVersionsByProduct = groupVersionsByProduct(backup.tables.pricingVersions);

    for (const source of backup.tables.products) {
      const sourceVersions = backupVersionsByProduct.get(source.id) ?? [];
      let copyNumber = 0;
      while (true) {
        const id = copyValueAt(source.id, copyNumber);
        const code = copyValueAt(source.code, copyNumber);
        const record: ProductRecord = {
          ...source,
          id,
          code,
          name: copyNumber === 0 ? source.name : appendWithinLimit(source.name, '（恢复副本）')
        };
        const productById = productsById.get(id);
        const productByCode = productsByCode.get(code);
        if (!productById && !productByCode) {
          await db.products.add(record);
          productsById.set(id, record);
          productsByCode.set(code, record);
          increment(copyNumber === 0 ? 'added' : 'copied', tables.products);

          const restoredVersions: PricingVersionRecord[] = [];
          for (const sourceVersion of sourceVersions) {
            const versionId = versionIds.has(sourceVersion.id) || copyNumber > 0
              ? availableCopyValue(sourceVersion.id, versionIds)
              : sourceVersion.id;
            const restored = { ...sourceVersion, id: versionId, productId: id };
            await db.pricingVersions.add(restored);
            restoredVersions.push(restored);
            versionIds.add(versionId);
            increment(versionId === sourceVersion.id && copyNumber === 0 ? 'added' : 'copied', tables.pricingVersions);
          }
          versionsByProduct.set(id, restoredVersions);
          break;
        }

        if (
          productById && productByCode && productById.id === productByCode.id &&
          recordsEqual(productById, record) &&
          versionGroupsEqual(versionsByProduct.get(id) ?? [], sourceVersions)
        ) {
          tables.products.skipped += 1;
          tables.pricingVersions.skipped += sourceVersions.length;
          break;
        }
        copyNumber += 1;
      }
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
  const costTemplates = parsed.data.tables.costTemplates.map((record) => ({
    ...record,
    category: record.category ?? '',
    note: record.note ?? ''
  }));
  const currencies = normalizeBackupCurrencies(parsed.data.tables.currencies);
  const migratedVersions: PricingVersionRecord[] = [];

  assertUnique(parsed.data.tables.vehicles.map(({ id }) => id));
  assertUnique(costTemplates.map(({ id }) => id));
  assertUnique(parsed.data.tables.platforms.map(({ id }) => id));
  assertUnique(currencies.map(({ code }) => normalizeCurrencyCode(code)));
  assertUnique(parsed.data.tables.products.map(({ id }) => id));
  assertUnique(parsed.data.tables.products.map(({ code }) => code));
  assertUnique(parsed.data.tables.pricingVersions.map(({ id }) => id));
  assertUnique(parsed.data.tables.pricingVersions.map(({ productId, versionNumber }) => `${productId}\u0000${versionNumber}`));

  const products = new Map(parsed.data.tables.products.map((product) => [product.id, product]));
  for (const version of parsed.data.tables.pricingVersions) {
    const product = products.get(version.productId);
    if (!product) throw new Error('备份文件业务数据不一致');
    try {
      const migrated = validatePlanPackageValue({
        format: 'china-tourism-plan',
        formatVersion: 1,
        exportedAt: parsed.data.exportedAt,
        product,
        versions: [version]
      });
      migratedVersions.push(migrated.versions[0]!);
    } catch (caught) {
      if (caught instanceof Error && caught.message.includes(VEHICLE_SNAPSHOT_INTEGRITY_MESSAGE)) {
        throw new Error(`备份文件业务数据不一致：${VEHICLE_SNAPSHOT_INTEGRITY_MESSAGE}`);
      }
      if (caught instanceof Error && caught.message.includes('业务数据不一致')) {
        throw new Error('备份文件业务数据不一致');
      }
      throw new Error('备份文件内容不完整或已损坏');
    }
  }
  return {
    ...parsed.data,
    tables: {
      ...parsed.data.tables,
      costTemplates,
      currencies,
      pricingVersions: migratedVersions
    }
  };
}

function normalizeBackupCurrencies(rows: CurrencyRecord[]): CurrencyRecord[] {
  const normalized: CurrencyRecord[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const code = normalizeCurrencyCode(row.code);
    if (!code || seen.has(code)) throw new Error('备份文件业务数据不一致');
    seen.add(code);
    if (code === CANONICAL_CNY.code) {
      if (row.cnyPerUnit !== 1 || !row.enabled) throw new Error('备份文件业务数据不一致');
      normalized.push({ ...CANONICAL_CNY });
    } else {
      normalized.push({ ...row, code });
    }
  }
  if (!seen.has(CANONICAL_CNY.code)) normalized.push({ ...CANONICAL_CNY });
  return normalized;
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
  for (const source of rows as Row[]) {
    const sourceKey = String(source[key]);
    let copyNumber = 0;
    while (true) {
      const candidateKey = copyValueAt(sourceKey, copyNumber);
      const candidate = {
        ...source,
        [key]: candidateKey,
        name: copyNumber === 0
          ? String((source as { name: string }).name)
          : appendWithinLimit(String((source as { name: string }).name), '（恢复副本）')
      } as Row;
      const local = localByKey.get(candidateKey);
      if (!local) {
        await table.add(candidate);
        localByKey.set(candidateKey, candidate);
        increment(copyNumber === 0 ? 'added' : 'copied', summary);
        break;
      }
      if (recordsEqual(local, candidate)) {
        summary.skipped += 1;
        break;
      }
      copyNumber += 1;
    }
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

function copyValueAt(source: string, copyNumber: number): string {
  if (copyNumber === 0) return source;
  return appendWithinLimit(source, copyNumber === 1 ? '-COPY' : `-COPY-${copyNumber}`);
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

function groupVersionsByProduct(versions: PricingVersionRecord[]): Map<string, PricingVersionRecord[]> {
  const groups = new Map<string, PricingVersionRecord[]>();
  for (const version of versions) {
    const group = groups.get(version.productId) ?? [];
    group.push(version);
    groups.set(version.productId, group);
  }
  return groups;
}

function versionGroupsEqual(local: PricingVersionRecord[], source: PricingVersionRecord[]): boolean {
  if (local.length !== source.length) return false;
  const comparable = (version: PricingVersionRecord) => {
    const { id: _id, productId: _productId, ...snapshot } = version;
    return snapshot;
  };
  const byVersionNumber = (left: PricingVersionRecord, right: PricingVersionRecord) => left.versionNumber - right.versionNumber;
  return recordsEqual(
    [...local].sort(byVersionNumber).map(comparable),
    [...source].sort(byVersionNumber).map(comparable)
  );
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
