import { z } from 'zod';

export const MAX_PLATFORM_FEE_RATE = 0.9999;

export const platformFeeRateSchema = z.number()
  .finite()
  .min(0)
  .max(MAX_PLATFORM_FEE_RATE);

export function isValidPlatformFeeRate(value: number): boolean {
  return platformFeeRateSchema.safeParse(value).success;
}

export function assertValidPlatformFeeRate(value: number): void {
  if (!isValidPlatformFeeRate(value)) {
    throw new Error('Platform fee rate must be between 0 and 0.9999');
  }
}
