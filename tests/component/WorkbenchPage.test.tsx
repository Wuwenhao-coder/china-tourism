import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { vi } from 'vitest';
import type { VehicleRecord } from '../../src/renderer/db/database';
import { WorkbenchPage } from '../../src/renderer/features/workbench/WorkbenchPage';

const vehicles: VehicleRecord[] = [
  { id: 'bus-22', name: '22座中巴', capacity: 22, prices: { low: 1600, peak: 1800, superPeak: 2200 }, enabled: true },
  { id: 'bus-35', name: '35座大巴', capacity: 35, prices: { low: 2400, peak: 2800, superPeak: 3400 }, enabled: true }
];

const repository = {
  listVehicles: vi.fn(async () => vehicles),
  listCostTemplates: vi.fn(async () => []),
  listPlatforms: vi.fn(async () => [{ id: 'direct', name: '直销', feeRate: 0, enabled: true }]),
  listCurrencies: vi.fn(async () => [{ code: 'CNY', name: '人民币', symbol: '¥', cnyPerUnit: 1, enabled: true }])
};

it('defaults 22 seats to 20 and accepts a lower custom sellable limit', async () => {
  render(<WorkbenchPage repository={repository} />);
  expect(screen.getByLabelText('车型核载人数')).toHaveValue(22);
  expect(screen.getByLabelText('最大可售人数')).toHaveValue(20);
  fireEvent.change(screen.getByLabelText('最大可售人数'), { target: { value: '16' } });
  expect(await screen.findByText('计算范围：1–16人')).toBeVisible();
  expect(screen.getByLabelText('定价基准人数')).toHaveValue('10');
});

it('replaces the unique vehicle cost row when another vehicle is selected', async () => {
  render(<WorkbenchPage repository={repository} />);
  const vehicle = await screen.findByLabelText('选择车型');
  fireEvent.change(vehicle, { target: { value: 'bus-22' } });
  fireEvent.change(vehicle, { target: { value: 'bus-35' } });
  await waitFor(() => expect(screen.getAllByText('车辆费用')).toHaveLength(1));
  expect(screen.getByLabelText('车辆费用淡季单价')).toHaveValue(2400);
  expect(screen.getByLabelText('车型核载人数')).toHaveValue(35);
  expect(screen.getByLabelText('最大可售人数')).toHaveValue(33);
});

it('edits all three seasonal prices, billing rule, and marks a vehicle override', async () => {
  render(<WorkbenchPage repository={repository} />);
  fireEvent.change(await screen.findByLabelText('选择车型'), { target: { value: 'bus-22' } });
  fireEvent.change(screen.getByLabelText('车辆费用计费方式'), { target: { value: 'perTraveler' } });
  fireEvent.change(screen.getByLabelText('车辆费用淡季单价'), { target: { value: '1700' } });
  fireEvent.change(screen.getByLabelText('车辆费用旺季单价'), { target: { value: '1900' } });
  fireEvent.change(screen.getByLabelText('车辆费用超旺季单价'), { target: { value: '2300' } });
  expect(screen.getByText('已覆盖车型价格')).toBeVisible();
  expect(screen.getByLabelText('车辆费用计费方式')).toHaveValue('perTraveler');
  expect(screen.getByLabelText('车辆费用淡季单价')).toHaveValue(1700);
  expect(screen.getByLabelText('车辆费用旺季单价')).toHaveValue(1900);
  expect(screen.getByLabelText('车辆费用超旺季单价')).toHaveValue(2300);
});

it('switches pricing modes and keeps invalid input local instead of rendering NaN', () => {
  const { container } = render(<WorkbenchPage repository={repository} />);
  fireEvent.click(screen.getByRole('radio', { name: '固定平台前净价' }));
  fireEvent.change(screen.getByLabelText('平台前净价（元/人）'), { target: { value: '' } });
  expect(screen.getByText('请输入大于0的平台前净价')).toBeVisible();
  expect(container).not.toHaveTextContent('NaN');
  fireEvent.click(screen.getByRole('radio', { name: '按成本加价' }));
  fireEvent.change(screen.getByLabelText('成本加价率（%）'), { target: { value: '-1' } });
  expect(screen.getByText('成本加价率不能小于0')).toBeVisible();
  expect(container).not.toHaveTextContent('NaN');
});

it('uses explicit season tabs and allows the benchmark tier to be selected', () => {
  render(<WorkbenchPage repository={repository} />);
  fireEvent.click(screen.getByRole('button', { name: '超旺季' }));
  expect(screen.getByRole('button', { name: '超旺季' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.change(screen.getByLabelText('定价基准人数'), { target: { value: '16' } });
  expect(screen.getByLabelText('定价基准人数')).toHaveValue('16');
});

