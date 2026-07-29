import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { vi } from 'vitest';
import { CostEditor } from '../../src/renderer/features/workbench/CostEditor';

const vehicleCost = {
  id: 'vehicle-cost',
  name: '车辆费用',
  category: '车辆费',
  note: '45座包车',
  billingRule: 'fixed' as const,
  quantity: 1,
  prices: { low: 3200, peak: 3800, superPeak: 4500 }
};

it('renders the complete nine-column cost table in its own scroll region', () => {
  render(<CostEditor items={[vehicleCost]} onChange={vi.fn()} />);

  const region = screen.getByRole('region', { name: '成本项目明细' });
  expect(region).toHaveClass('cost-table-scroll');
  expect(screen.getAllByRole('columnheader')).toHaveLength(9);
  expect(screen.getByRole('table', { name: '成本项目明细表' })).toHaveClass('cost-table');
});

it('renders the vehicle cost name as a visually unified readonly field', () => {
  const onChange = vi.fn();
  render(<CostEditor items={[vehicleCost]} onChange={onChange} />);

  const field = screen.getByRole('textbox', { name: '车辆费用名称（只读）' });
  expect(field).toHaveValue('车辆费用');
  expect(field).toHaveAttribute('readonly');
  expect(field).toHaveAttribute('tabindex', '-1');
  expect(field).toHaveClass('cost-name-readonly');

  fireEvent.change(field, { target: { value: '其他费用' } });
  expect(onChange).not.toHaveBeenCalled();
});

it('keeps existing editing behavior', () => {
  const onChange = vi.fn();
  render(<CostEditor items={[vehicleCost]} onChange={onChange} />);
  fireEvent.change(screen.getByLabelText('车辆费用旺季单价'), { target: { value: '4000' } });
  expect(onChange).toHaveBeenCalledWith([
    expect.objectContaining({ prices: expect.objectContaining({ peak: 4000 }) })
  ]);
});
