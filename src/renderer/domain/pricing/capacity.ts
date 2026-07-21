export function resolveMaxSellable(capacity: number, customMax?: number): number {
  if (!Number.isInteger(capacity) || capacity <= 2) {
    throw new Error('车型核载人数必须大于2人');
  }

  const defaultMax = capacity - 2;
  const resolved = customMax ?? defaultMax;

  if (!Number.isInteger(resolved) || resolved < 1) {
    throw new Error('最大可售人数必须是正整数');
  }

  if (resolved > defaultMax) {
    throw new Error(`最大可售人数不能超过${defaultMax}人`);
  }

  return resolved;
}
