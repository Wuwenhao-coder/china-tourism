import { fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { vi } from 'vitest';
import { calculatePricing } from '../../src/renderer/domain/pricing/calculator';
import { PricingResultsWorkspace } from '../../src/renderer/features/workbench/PricingResultsWorkspace';
import type { PricingDraft } from '../../src/renderer/features/workbench/usePricingDraft';

const draft: PricingDraft = {
  capacity: 45,
  staffingMode: 'driverGuide',
  customMaxSellable: 43,
  season: 'peak',
  benchmarkPax: 10,
  pricingMode: { kind: 'markup', rate: 0.25 },
  costs: [{
    id: 'vehicle',
    name: '车辆费用',
    billingRule: 'fixed',
    quantity: 1,
    prices: { low: 3600, peak: 4260, superPeak: 5100 }
  }],
  platforms: [
    { id: 'ctrip', name: '携程', feeRate: 0.18 },
    { id: 'trip', name: 'Trip.com', feeRate: 0.15 }
  ],
  currencies: [
    { code: 'CNY', symbol: '¥', cnyPerUnit: 1 },
    { code: 'USD', symbol: '$', cnyPerUnit: 7.3 },
    { code: 'JPY', symbol: '¥', cnyPerUnit: 0.049 },
    { code: 'KRW', symbol: '₩', cnyPerUnit: 0.0052 }
  ]
};

const result = calculatePricing(draft);
const quoteRows = result.platforms.map((platform) => ({
  id: platform.id,
  name: platform.name,
  feeRate: platform.feeRate,
  prices: { ...platform.currencyPrices, CNY: platform.cnyPrice }
}));
const baseProps = {
  draft,
  result,
  calculationError: null,
  selectedMode: 'markup' as const,
  modeTexts: { markup: '25', fixed: '' },
  modeErrors: {},
  seasonResultView: 'single' as const,
  platformResultView: 'all' as const,
  selectedPlatformId: 'ctrip',
  quoteRows,
  visibleQuoteRows: quoteRows,
  displayCurrencies: [
    { code: 'USD' },
    { code: 'JPY' },
    { code: 'KRW' }
  ],
  onSeasonChange: vi.fn(),
  onModeSelect: vi.fn(),
  onModeTextChange: vi.fn(),
  onSeasonResultViewChange: vi.fn(),
  onPlatformResultViewChange: vi.fn(),
  onPlatformChange: vi.fn()
};

it('keeps pricing controls and channel quotes in the same top row', () => {
  render(<PricingResultsWorkspace {...baseProps} />);

  const workspace = screen.getByRole('region', { name: '报价联动中心' });
  const topRow = within(workspace).getByTestId('pricing-channel-row');
  expect(within(topRow).getByRole('heading', { name: '定价方式' })).toBeVisible();
  expect(within(topRow).getByRole('heading', { name: '多平台对应卖价' })).toBeVisible();
  expect(within(topRow).queryByRole('heading', { name: '不同渠道对应卖价' })).not.toBeInTheDocument();
  expect(within(topRow).getByRole('article', { name: '携程渠道报价' })).toBeVisible();
});

it('uses a compact single-platform layout while keeping every enabled currency visible', () => {
  const { container } = render(
    <PricingResultsWorkspace
      {...baseProps}
      platformResultView="single"
      visibleQuoteRows={[quoteRows[0]!]}
    />
  );

  const quotes = container.querySelector('.channel-quotes');
  expect(quotes).toHaveClass('is-single-platform');
  expect(within(quotes as HTMLElement).getByText(/^CNY /)).toBeVisible();
  expect(within(quotes as HTMLElement).getByText(/^USD /)).toBeVisible();
  expect(within(quotes as HTMLElement).getByText(/^JPY /)).toBeVisible();
  expect(within(quotes as HTMLElement).getByText(/^KRW /)).toBeVisible();
});

it('switches season and result views through explicit pressed buttons', () => {
  const onSeasonChange = vi.fn();
  const onSeasonResultViewChange = vi.fn();
  render(
    <PricingResultsWorkspace
      {...baseProps}
      onSeasonChange={onSeasonChange}
      onSeasonResultViewChange={onSeasonResultViewChange}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: '超旺季' }));
  fireEvent.click(screen.getByRole('button', { name: '三季对比' }));
  expect(onSeasonChange).toHaveBeenCalledWith('superPeak');
  expect(onSeasonResultViewChange).toHaveBeenCalledWith('comparison');
});

it('places the profit overview beside the tier results without a duplicate trend', () => {
  render(<PricingResultsWorkspace {...baseProps} />);
  expect(screen.getByRole('heading', { name: '关键盈亏与趋势' })).toBeVisible();
  expect(screen.getByRole('heading', { name: '1～43人逐档盈亏' })).toBeVisible();
  expect(screen.getAllByRole('img', { name: /逐档盈亏趋势/ })).toHaveLength(1);
});

it('keeps pricing, channel, and result panels stable when calculation is unavailable', () => {
  render(
    <PricingResultsWorkspace
      {...baseProps}
      result={null}
      calculationError="固定平台前净人均价必须是正的有限数"
    />
  );
  expect(screen.getByRole('heading', { name: '定价方式' })).toBeVisible();
  expect(screen.getByText('计算有误，渠道报价暂不可用')).toBeVisible();
  expect(screen.getByText('计算有误，盈亏结果暂不可用')).toBeVisible();
});
