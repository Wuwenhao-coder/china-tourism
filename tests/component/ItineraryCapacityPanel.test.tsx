import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { vi } from 'vitest';
import { ItineraryCapacityPanel } from '../../src/renderer/features/workbench/ItineraryCapacityPanel';

const baseProps = {
  vehicles: [{ id: 'bus-45', name: '45座旅游巴士', capacity: 45, prices: { low: 3200, peak: 3800, superPeak: 4500 }, enabled: true }],
  selectedVehicleId: 'bus-45',
  capacityText: '45',
  maxSellableText: '43',
  maxSellable: 43,
  benchmarkPax: 20,
  benchmarkOptions: [1, 20, 43],
  capacityError: null,
  maxSellableError: null,
  onVehicleChange: vi.fn(),
  onCapacityChange: vi.fn(),
  onMaxSellableChange: vi.fn(),
  onBenchmarkChange: vi.fn()
};

it('shows the reservation rule and capacity relation without a calculation-range summary', () => {
  render(<ItineraryCapacityPanel {...baseProps} />);

  expect(screen.getByText('默认预留：司机1座＋导游1座')).toBeVisible();
  expect(screen.getByText('45 核载')).toBeVisible();
  expect(screen.getByText('2 预留座位')).toBeVisible();
  expect(screen.getByText('43 最大可售')).toBeVisible();
  expect(screen.getByText('上限 43')).toBeVisible();
  expect(screen.queryByText(/本方案计算范围|计算范围：/)).not.toBeInTheDocument();
});

it('forwards visible field edits to the workbench callbacks', () => {
  const onMaxSellableChange = vi.fn();
  render(<ItineraryCapacityPanel {...baseProps} onMaxSellableChange={onMaxSellableChange} />);

  fireEvent.change(screen.getByLabelText('最大可售人数'), { target: { value: '40' } });
  expect(onMaxSellableChange).toHaveBeenCalledWith('40');
});

it('uses an unavailable relation when capacity data is invalid', () => {
  render(<ItineraryCapacityPanel {...baseProps} capacityText="" capacityError="核载人数必须是大于2的整数" />);

  expect(screen.getByText('容量关系暂不可用')).toBeVisible();
  expect(screen.getByRole('alert')).toHaveTextContent('核载人数必须是大于2的整数');
});
