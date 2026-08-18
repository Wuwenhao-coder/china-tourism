export type StaffingMode = 'driverGuide' | 'driverOnly';

export function reservedSeatsFor(mode: StaffingMode): 1 | 2 {
  return mode === 'driverOnly' ? 1 : 2;
}

export function resolveStaffingMaxSellable(
  capacity: number,
  mode: StaffingMode
): number {
  return capacity - reservedSeatsFor(mode);
}
