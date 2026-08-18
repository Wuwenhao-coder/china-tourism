import { render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { ChannelQuoteCards } from '../../src/renderer/features/results/ChannelQuoteCards';

const rows = [
  { id: 'ctrip', name: '携程', feeRate: 0.18, prices: { CNY: 519.51, USD: 71.17, JPY: 10131, KRW: 98370 } },
  { id: 'trip', name: 'Trip.com', feeRate: 0.15, prices: { CNY: 501.18, USD: 68.65, JPY: 9773, KRW: 94898 } }
];

const currencies = [
  { code: 'USD' },
  { code: 'JPY' },
  { code: 'KRW' }
];

it('shows channel price, fee, and every enabled currency code', () => {
  render(<ChannelQuoteCards rows={rows} currencies={currencies} />);

  const ctrip = screen.getByRole('article', { name: '携程渠道报价' });
  expect(within(ctrip).getByText('费率18.00%')).toBeVisible();
  expect(within(ctrip).getByText('CNY 519.51')).toBeVisible();
  expect(within(ctrip).getByText('USD 71.17')).toHaveClass('is-usd');
  expect(within(ctrip).getByText('JPY 10,131.00')).toHaveClass('is-jpy');
  expect(within(ctrip).getByText('KRW 98,370.00')).toHaveClass('is-krw');
  expect(ctrip).not.toHaveTextContent(/[¥$₩]/);
});

it('uses a neutral tone for a custom currency and handles unavailable quotes', () => {
  render(
    <ChannelQuoteCards
      rows={[{ id: 'direct', name: '线下直销', feeRate: 0, prices: { CNY: 426, EUR: Number.NaN } }]}
      currencies={[{ code: 'EUR' }]}
    />
  );

  expect(screen.getByText(/EUR 报价不可用/)).toHaveClass('is-neutral');
});

it('shows the existing empty state when no platform is enabled', () => {
  render(<ChannelQuoteCards rows={[]} currencies={currencies} />);
  expect(screen.getByRole('status')).toHaveTextContent('暂无启用的平台');
});
