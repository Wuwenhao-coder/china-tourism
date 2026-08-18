import {
  reservedSeatsFor,
  resolveStaffingMaxSellable,
  type StaffingMode
} from './staffing';

export function resolveMaxSellable(
  capacity: number,
  staffingMode: StaffingMode,
  customMax?: number
): number {
  const reservedSeats = reservedSeatsFor(staffingMode);
  if (!Number.isInteger(capacity) || capacity <= reservedSeats) {
    throw new Error(`车型核载人数必须大于${reservedSeats}人`);
  }

  const defaultMax = resolveStaffingMaxSellable(capacity, staffingMode);
  const resolved = customMax ?? defaultMax;

  if (!Number.isInteger(resolved) || resolved < 1) {
    throw new Error('最大可售人数必须是正整数');
  }

  if (resolved > defaultMax) {
    throw new Error(`最大可售人数不能超过${defaultMax}人`);
  }

  return resolved;
}
