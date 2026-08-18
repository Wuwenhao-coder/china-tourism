import { z } from 'zod';
import { platformFeeRateSchema } from './platformFee';
import { resolveStaffingMaxSellable } from './staffing';

export const seasonSchema = z.enum(['low', 'peak', 'superPeak']);

export const billingRuleSchema = z.enum(['fixed', 'perTraveler']);

const finiteNonNegativeNumberSchema = z.number().finite().nonnegative();

export const seasonalPricesSchema = z.object({
  low: finiteNonNegativeNumberSchema,
  peak: finiteNonNegativeNumberSchema,
  superPeak: finiteNonNegativeNumberSchema
});

export const costItemSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1),
  billingRule: billingRuleSchema,
  quantity: z.number().finite().int().positive(),
  prices: seasonalPricesSchema
});

export const pricingBoundsSchema = z.object({
  capacity: z.number().int('车型核载人数必须是整数').min(3, '车型核载人数必须大于2人'),
  staffingMode: z.enum(['driverGuide', 'driverOnly']),
  customMaxSellable: z.number().int('最大可售人数必须是整数').min(1, '最大可售人数必须大于0'),
  benchmarkPax: z.number().int('基准人数必须是整数').min(1, '基准人数必须大于0'),
  markupRate: z.number().min(0, '成本加价率不得为负数').optional(),
  fixedQuote: z.number().positive('固定人均报价必须大于0').optional(),
  platformFeeRate: platformFeeRateSchema,
  exchangeRate: z.number().positive('核价汇率必须大于0')
}).superRefine((values, context) => {
  const safeMax = resolveStaffingMaxSellable(values.capacity, values.staffingMode);
  if (values.customMaxSellable > safeMax) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['customMaxSellable'],
      message: `最大可售人数不能超过${safeMax}人`
    });
  }
});
