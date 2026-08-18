import type { PricingInput } from '../pricing/calculator';
import { resolveStaffingMaxSellable } from '../pricing/staffing';
import { PLAN_PACKAGE_V1_LIMITS } from './schemas';

export const VEHICLE_SNAPSHOT_INTEGRITY_MESSAGE = '车型快照与核价参数不一致';

/**
 * Vehicle defaults reserve two seats and are capped only by the v1 audit-tier
 * safety limit. A product-specific custom maximum may be lower, but it does not
 * rewrite this immutable vehicle default.
 */
export function resolveVehicleDefaultMaxSellable(capacity: number): number {
  return Math.min(capacity - 2, PLAN_PACKAGE_V1_LIMITS.maxTiersPerVersion);
}

/**
 * Master prices belong exclusively to the immutable snapshot. They are not
 * compared with cost rows because a saved product may override vehicle cost.
 */
export function hasConsistentVehicleSnapshot(input: PricingInput): boolean {
  const snapshot = input.vehicleSnapshot;
  if (!snapshot) return true;

  const expectedDefault = resolveVehicleDefaultMaxSellable(input.capacity);
  const productMax = input.customMaxSellable ?? expectedDefault;
  const safeMax = Math.min(
    resolveStaffingMaxSellable(input.capacity, input.staffingMode),
    PLAN_PACKAGE_V1_LIMITS.maxTiersPerVersion
  );
  return snapshot.capacity === input.capacity &&
    snapshot.defaultMaxSellable === expectedDefault &&
    productMax <= safeMax;
}
