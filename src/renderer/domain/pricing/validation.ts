import { z } from 'zod';

export const pricingBoundsSchema = z.object({
  capacity: z.number().int('车型核载人数必须是整数').min(3, '车型核载人数必须大于2人'),
  customMaxSellable: z.number().int('最大可售人数必须是整数').min(1, '最大可售人数必须大于0'),
  benchmarkPax: z.number().int('基准人数必须是整数').min(1, '基准人数必须大于0'),
  markupRate: z.number().min(0, '成本加价率不得为负数').optional(),
  fixedQuote: z.number().positive('固定人均报价必须大于0').optional(),
  platformFeeRate: z.number().min(0, '平台费率不得为负数').max(0.9999, '平台费率不得达到或超过100%'),
  exchangeRate: z.number().positive('核价汇率必须大于0')
});
