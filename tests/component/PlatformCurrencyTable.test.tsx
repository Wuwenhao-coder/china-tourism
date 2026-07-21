import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { PlatformCurrencyTable } from '../../src/renderer/features/results/PlatformCurrencyTable';

const row = {
  name: 'Klook',
  feeRate: 0.18,
  prices: { CNY: 812.1951, USD: 111.2596, JPY: 16575.4102, KRW: 156192.3077, THB: 4059.765 }
};

it('shows CNY USD JPY and KRW together with two decimals', () => {
  render(<PlatformCurrencyTable rows={[row]} />);

  expect(screen.getByText('¥812.20')).toBeVisible();
  expect(screen.getByText('$111.26')).toBeVisible();
  expect(screen.getByText('¥16,575.41')).toBeVisible();
  expect(screen.getByText('₩156,192.31')).toBeVisible();
  expect(screen.getByText('18.00%')).toBeVisible();
});

it('shows every enabled custom currency with its configured symbol', () => {
  render(<PlatformCurrencyTable rows={[row]} currencies={[{ code: 'CNY', symbol: '¥' }, { code: 'THB', symbol: '฿' }]} />);

  expect(screen.getByRole('columnheader', { name: 'THB' })).toBeVisible();
  expect(screen.getByText('฿4,059.77')).toBeVisible();
});

it('always keeps canonical CNY before enabled foreign currencies', () => {
  render(<PlatformCurrencyTable rows={[row]} currencies={[{ code: 'USD', symbol: '$' }, { code: 'CNY', symbol: 'CN¥' }]} />);

  expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['平台', '费率', 'CNY', 'USD']);
  expect(screen.getByText('¥812.20')).toBeVisible();
  expect(screen.queryByText('CN¥812.20')).not.toBeInTheDocument();
});

it('shows Chinese empty states for missing platforms and quotes', () => {
  const { rerender } = render(<PlatformCurrencyTable rows={[]} />);
  expect(screen.getByRole('status')).toHaveTextContent('暂无启用的平台');

  rerender(<PlatformCurrencyTable rows={[{ ...row, prices: {} }]} codes={['USD']} />);
  expect(screen.getAllByText('报价不可用')).toHaveLength(2);
});
