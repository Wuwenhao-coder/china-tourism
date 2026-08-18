import { db } from '../../db/database';
import { calculatePricing, type PlatformResult, type PricingResult, type TierResult } from '../pricing/calculator';
import type { PricingVersionRecord, ProductRecord } from '../library/types';
import {
  PLAN_PACKAGE_LIMIT_ISSUE,
  PLAN_PACKAGE_V1_LIMITS,
  planPackageHeaderSchema,
  tourPlanPackageSchema
} from '../library/schemas';
import { assertPlanPackageTextSize } from './planPackageSize';
import { migratePricingVersion } from '../library/migrations';
import { normalizeCurrencyCode, normalizePricingCurrencies } from '../pricing/currency';
import {
  hasConsistentVehicleSnapshot,
  VEHICLE_SNAPSHOT_INTEGRITY_MESSAGE
} from '../library/vehicleSnapshot';

export const PLAN_PACKAGE_V1_RESULT_TOLERANCE = 1e-8;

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
  const text = JSON.stringify({
    format: value.format,
    formatVersion: value.formatVersion,
    exportedAt: value.exportedAt,
    product: value.product,
    versions: value.versions
  }, null, 2);
  assertPlanPackageTextSize(text);
  return text;
}

export function decodePlanPackage(text: string): TourPlanPackage {
  assertPlanPackageTextSize(text);
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('方案文件不是有效的 JSON');
  }

  return validatePlanPackageValue(raw);
}

export function validatePlanPackageValue(raw: unknown): TourPlanPackage {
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
    if (parsed.error.issues.some(isSafetyLimitIssue)) {
      throw new Error('文件过大或内容异常');
    }
    throw new Error('方案文件内容不完整或已损坏');
  }
  for (const version of parsed.data.versions) {
    assertVersionIntegrity(version);
  }
  let migratedVersions: PricingVersionRecord[];
  try {
    migratedVersions = parsed.data.versions.map((version) => migratePricingVersion(version));
  } catch {
    throw new Error('方案文件业务数据不一致');
  }
  for (const version of migratedVersions) {
    assertVersionIntegrity(version);
  }
  return { ...parsed.data, versions: migratedVersions };
}

export function assertPlanPackageTextLength(text: string) {
  assertPlanPackageTextSize(text);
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

  const value = validatePlanPackageValue({
    format: 'china-tourism-plan',
    formatVersion: 1,
    exportedAt: new Date().toISOString(),
    product,
    versions
  });
  const text = encodePlanPackage(value);
  return text;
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
      name: conflict ? appendWithinLimit(source.product.name, '（导入副本）') : source.product.name,
      createdAt: now,
      updatedAt: now
    };
    const versions: PricingVersionRecord[] = source.versions.map((version) => ({
      ...version,
      id: crypto.randomUUID(),
      productId
    }));

    const derived = validatePlanPackageValue({ ...source, product, versions });
    encodePlanPackage(derived);
    await db.products.add(product);
    for (const version of versions) {
      await db.pricingVersions.add(version);
    }
    return { product, versions };
  });
}

async function availableCopyCode(sourceCode: string): Promise<string> {
  let copyNumber = 1;
  let suffix = '-COPY';
  let candidate = appendWithinLimit(sourceCode, suffix);
  while (await db.products.where('code').equals(candidate).first()) {
    copyNumber += 1;
    suffix = `-COPY-${copyNumber}`;
    candidate = appendWithinLimit(sourceCode, suffix);
  }
  return candidate;
}

function appendWithinLimit(value: string, suffix: string): string {
  return `${value.slice(0, Math.max(0, PLAN_PACKAGE_V1_LIMITS.maxStringLength - suffix.length))}${suffix}`;
}

function assertVersionIntegrity(version: PricingVersionRecord) {
  if (!hasConsistentVehicleSnapshot(version.inputs)) {
    throw new Error(`方案文件业务数据不一致：${VEHICLE_SNAPSHOT_INTEGRITY_MESSAGE}`);
  }
  if (
    !hasUnique(version.inputs.costs.map(({ id }) => id)) ||
    !hasUnique(version.inputs.platforms.map(({ id }) => id)) ||
    !hasUnique(version.inputs.currencies.map(({ code }) => normalizeCurrencyCode(code)))
  ) {
    throw new Error('方案文件业务数据不一致');
  }
  try {
    normalizePricingCurrencies(version.inputs.currencies);
  } catch {
    throw new Error('方案文件业务数据不一致');
  }

  let expected: PricingResult;
  try {
    expected = calculatePricing(version.inputs);
  } catch {
    throw new Error('方案文件业务数据不一致');
  }
  if (!pricingResultsMatch(expected, version.results)) {
    throw new Error('方案文件业务数据不一致');
  }
}

function pricingResultsMatch(expected: PricingResult, actual: PricingResult): boolean {
  if (
    expected.maxSellable !== actual.maxSellable ||
    expected.breakEvenPax !== actual.breakEvenPax ||
    !numbersMatch(expected.benchmarkUnitCost, actual.benchmarkUnitCost) ||
    !numbersMatch(expected.netUnitQuote, actual.netUnitQuote) ||
    expected.tiers.length !== actual.tiers.length ||
    expected.platforms.length !== actual.platforms.length
  ) {
    return false;
  }
  if (!expected.tiers.every((tier, index) => tierMatches(tier, actual.tiers[index]))) {
    return false;
  }

  const actualPlatforms = new Map(actual.platforms.map((platform) => [platform.id, platform]));
  if (actualPlatforms.size !== actual.platforms.length) return false;
  return expected.platforms.every((platform) => platformMatches(platform, actualPlatforms.get(platform.id)));
}

function tierMatches(expected: TierResult, actual: TierResult | undefined): boolean {
  return actual !== undefined &&
    expected.pax === actual.pax &&
    expected.status === actual.status &&
    numbersMatch(expected.totalCost, actual.totalCost) &&
    numbersMatch(expected.unitCost, actual.unitCost) &&
    numbersMatch(expected.netRevenue, actual.netRevenue) &&
    numbersMatch(expected.profit, actual.profit);
}

function platformMatches(expected: PlatformResult, actual: PlatformResult | undefined): boolean {
  if (!actual || expected.name !== actual.name || !numbersMatch(expected.feeRate, actual.feeRate) || !numbersMatch(expected.cnyPrice, actual.cnyPrice)) {
    return false;
  }
  const expectedCurrencies = Object.keys(expected.currencyPrices).sort();
  const actualCurrencies = Object.keys(actual.currencyPrices).sort();
  return expectedCurrencies.length === actualCurrencies.length &&
    expectedCurrencies.every((code, index) => code === actualCurrencies[index] && numbersMatch(expected.currencyPrices[code]!, actual.currencyPrices[code]!));
}

function numbersMatch(expected: number, actual: number): boolean {
  return Math.abs(expected - actual) <= PLAN_PACKAGE_V1_RESULT_TOLERANCE;
}

function hasUnique(values: string[]): boolean {
  return new Set(values).size === values.length;
}

function isSafetyLimitIssue(issue: { code: string; message: string }): boolean {
  const origin = (issue as { origin?: string }).origin;
  return issue.message === PLAN_PACKAGE_LIMIT_ISSUE ||
    issue.code === 'too_big' && (origin === 'string' || origin === 'array');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
