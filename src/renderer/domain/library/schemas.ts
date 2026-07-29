import { z } from 'zod';
import { platformFeeRateSchema } from '../pricing/platformFee';
import { resolveStaffingMaxSellable } from '../pricing/staffing';

export const PLAN_PACKAGE_V1_LIMITS = Object.freeze({
  maxFileBytes: 5 * 1024 * 1024,
  maxTextCharacters: 5 * 1024 * 1024,
  maxVersions: 100,
  maxStringLength: 2_000,
  maxProductTags: 50,
  maxCostsPerVersion: 200,
  maxPlatformsPerVersion: 50,
  maxCurrenciesPerVersion: 50,
  maxTiersPerVersion: 500,
  maxResultPlatformsPerVersion: 50,
  maxCurrencyPricesPerPlatform: 50
});

export const PLAN_PACKAGE_LIMIT_ISSUE = 'PLAN_PACKAGE_V1_SAFETY_LIMIT';

const finiteNumberSchema = z.number().finite();
const positiveIntegerSchema = z.number().int().positive();
const nonNegativeNumberSchema = finiteNumberSchema.nonnegative();
const limitedStringSchema = z.string().max(PLAN_PACKAGE_V1_LIMITS.maxStringLength);
const requiredLimitedStringSchema = limitedStringSchema.min(1);
const isoDateTimeSchema = z.iso.datetime();

export const planPackageHeaderSchema = z.object({
  format: z.literal('china-tourism-plan'),
  formatVersion: z.literal(1),
  exportedAt: z.iso.datetime()
});

export const productRecordSchema = z.object({
  id: requiredLimitedStringSchema,
  code: requiredLimitedStringSchema,
  name: requiredLimitedStringSchema,
  tags: z.array(limitedStringSchema).max(PLAN_PACKAGE_V1_LIMITS.maxProductTags),
  archivedAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema
}).strict();

const seasonalPricesSchema = z.object({
  low: nonNegativeNumberSchema,
  peak: nonNegativeNumberSchema,
  superPeak: nonNegativeNumberSchema
}).strict();

const costItemSchema = z.object({
  id: requiredLimitedStringSchema,
  name: requiredLimitedStringSchema,
  category: limitedStringSchema.optional(),
  note: limitedStringSchema.optional(),
  billingRule: z.enum(['fixed', 'perTraveler']),
  quantity: positiveIntegerSchema,
  prices: seasonalPricesSchema
}).strict();

const vehicleSnapshotSchema = z.object({
  id: requiredLimitedStringSchema,
  name: requiredLimitedStringSchema,
  capacity: z.number().int().min(3),
  defaultMaxSellable: positiveIntegerSchema,
  prices: seasonalPricesSchema
}).strict();

const pricingModeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('markup'), rate: nonNegativeNumberSchema }).strict(),
  z.object({ kind: z.literal('fixed'), netUnitQuote: finiteNumberSchema.positive() }).strict()
]);

const platformInputSchema = z.object({
  id: requiredLimitedStringSchema,
  name: requiredLimitedStringSchema,
  feeRate: platformFeeRateSchema
}).strict();

const currencyInputSchema = z.object({
  code: requiredLimitedStringSchema,
  symbol: limitedStringSchema,
  cnyPerUnit: finiteNumberSchema.positive()
}).strict();

export const pricingInputSchema = z.object({
  capacity: z.number().int().min(3),
  staffingMode: z.enum(['driverGuide', 'driverOnly']).default('driverGuide'),
  customMaxSellable: positiveIntegerSchema.optional(),
  vehicleSnapshot: vehicleSnapshotSchema.optional(),
  season: z.enum(['low', 'peak', 'superPeak']),
  benchmarkPax: positiveIntegerSchema,
  pricingMode: pricingModeSchema,
  costs: z.array(costItemSchema).max(PLAN_PACKAGE_V1_LIMITS.maxCostsPerVersion),
  platforms: z.array(platformInputSchema).max(PLAN_PACKAGE_V1_LIMITS.maxPlatformsPerVersion),
  currencies: z.array(currencyInputSchema).max(PLAN_PACKAGE_V1_LIMITS.maxCurrenciesPerVersion)
}).strict().superRefine((value, context) => {
  const resolvedMax = value.customMaxSellable
    ?? resolveStaffingMaxSellable(value.capacity, value.staffingMode);
  if (resolvedMax > PLAN_PACKAGE_V1_LIMITS.maxTiersPerVersion) {
    context.addIssue({ code: 'custom', path: ['customMaxSellable'], message: PLAN_PACKAGE_LIMIT_ISSUE });
  }
});

const tierResultSchema = z.object({
  pax: positiveIntegerSchema,
  totalCost: finiteNumberSchema,
  unitCost: finiteNumberSchema,
  netRevenue: finiteNumberSchema,
  profit: finiteNumberSchema,
  status: z.enum(['loss', 'breakEven', 'profit'])
}).strict();

const platformResultSchema = z.object({
  id: requiredLimitedStringSchema,
  name: requiredLimitedStringSchema,
  feeRate: platformFeeRateSchema,
  cnyPrice: finiteNumberSchema,
  currencyPrices: z.record(requiredLimitedStringSchema, finiteNumberSchema).refine(
    (prices) => Object.keys(prices).length <= PLAN_PACKAGE_V1_LIMITS.maxCurrencyPricesPerPlatform,
    { message: PLAN_PACKAGE_LIMIT_ISSUE }
  )
}).strict();

export const pricingResultSchema = z.object({
  maxSellable: positiveIntegerSchema,
  benchmarkUnitCost: finiteNumberSchema,
  netUnitQuote: finiteNumberSchema,
  breakEvenPax: positiveIntegerSchema.nullable(),
  tiers: z.array(tierResultSchema).max(PLAN_PACKAGE_V1_LIMITS.maxTiersPerVersion),
  platforms: z.array(platformResultSchema).max(PLAN_PACKAGE_V1_LIMITS.maxResultPlatformsPerVersion)
}).strict();

export const pricingVersionRecordSchema = z.object({
  id: requiredLimitedStringSchema,
  productId: requiredLimitedStringSchema,
  versionNumber: positiveIntegerSchema,
  name: requiredLimitedStringSchema,
  description: limitedStringSchema,
  createdAt: isoDateTimeSchema,
  schemaVersion: z.literal(1),
  inputs: pricingInputSchema,
  results: pricingResultSchema
}).strict();

export const tourPlanPackageSchema = planPackageHeaderSchema.extend({
  product: productRecordSchema,
  versions: z.array(pricingVersionRecordSchema).max(PLAN_PACKAGE_V1_LIMITS.maxVersions)
}).strict().superRefine((value, context) => {
  const versionNumbers = new Set<number>();
  for (const [index, version] of value.versions.entries()) {
    if (version.productId !== value.product.id) {
      context.addIssue({ code: 'custom', path: ['versions', index, 'productId'], message: '版本不属于方案产品' });
    }
    if (versionNumbers.has(version.versionNumber)) {
      context.addIssue({ code: 'custom', path: ['versions', index, 'versionNumber'], message: '版本号重复' });
    }
    versionNumbers.add(version.versionNumber);
  }
});
