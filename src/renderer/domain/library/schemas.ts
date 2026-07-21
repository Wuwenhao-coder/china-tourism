import { z } from 'zod';

const finiteNumberSchema = z.number().finite();
const positiveIntegerSchema = z.number().int().positive();
const nonNegativeNumberSchema = finiteNumberSchema.nonnegative();

export const planPackageHeaderSchema = z.object({
  format: z.literal('china-tourism-plan'),
  formatVersion: z.literal(1),
  exportedAt: z.iso.datetime()
});

export const productRecordSchema = z.object({
  id: z.string().min(1),
  code: z.string().min(1),
  name: z.string().min(1),
  tags: z.array(z.string()),
  archivedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string()
}).strict();

const seasonalPricesSchema = z.object({
  low: nonNegativeNumberSchema,
  peak: nonNegativeNumberSchema,
  superPeak: nonNegativeNumberSchema
}).strict();

const costItemSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  billingRule: z.enum(['fixed', 'perTraveler']),
  quantity: nonNegativeNumberSchema,
  prices: seasonalPricesSchema
}).strict();

const pricingModeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('markup'), rate: nonNegativeNumberSchema }).strict(),
  z.object({ kind: z.literal('fixed'), netUnitQuote: finiteNumberSchema.positive() }).strict()
]);

const platformInputSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  feeRate: finiteNumberSchema.min(0).lt(1)
}).strict();

const currencyInputSchema = z.object({
  code: z.string().min(1),
  symbol: z.string(),
  cnyPerUnit: finiteNumberSchema.positive()
}).strict();

export const pricingInputSchema = z.object({
  capacity: positiveIntegerSchema,
  customMaxSellable: positiveIntegerSchema.optional(),
  season: z.enum(['low', 'peak', 'superPeak']),
  benchmarkPax: positiveIntegerSchema,
  pricingMode: pricingModeSchema,
  costs: z.array(costItemSchema),
  platforms: z.array(platformInputSchema),
  currencies: z.array(currencyInputSchema)
}).strict();

const tierResultSchema = z.object({
  pax: positiveIntegerSchema,
  totalCost: finiteNumberSchema,
  unitCost: finiteNumberSchema,
  netRevenue: finiteNumberSchema,
  profit: finiteNumberSchema,
  status: z.enum(['loss', 'breakEven', 'profit'])
}).strict();

const platformResultSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  feeRate: finiteNumberSchema.min(0).lt(1),
  cnyPrice: finiteNumberSchema,
  currencyPrices: z.record(z.string(), finiteNumberSchema)
}).strict();

export const pricingResultSchema = z.object({
  maxSellable: positiveIntegerSchema,
  benchmarkUnitCost: finiteNumberSchema,
  netUnitQuote: finiteNumberSchema,
  breakEvenPax: positiveIntegerSchema.nullable(),
  tiers: z.array(tierResultSchema),
  platforms: z.array(platformResultSchema)
}).strict();

export const pricingVersionRecordSchema = z.object({
  id: z.string().min(1),
  productId: z.string().min(1),
  versionNumber: positiveIntegerSchema,
  name: z.string().min(1),
  description: z.string(),
  createdAt: z.string(),
  schemaVersion: z.literal(1),
  inputs: pricingInputSchema,
  results: pricingResultSchema
}).strict();

export const tourPlanPackageSchema = planPackageHeaderSchema.extend({
  product: productRecordSchema,
  versions: z.array(pricingVersionRecordSchema)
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
