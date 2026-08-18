import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { ProfitOverview } from '../../src/renderer/features/results/ProfitOverview';

const result = {
  maxSellable: 43,
  benchmarkUnitCost: 426,
  netUnitQuote: 532.5,
  breakEvenPax: 15,
  tiers: [
    { pax: 10, totalCost: 6442, unitCost: 644.2, netRevenue: 4260, profit: -2182, status: 'loss' as const },
    { pax: 15, totalCost: 6390, unitCost: 426, netRevenue: 6390, profit: 0, status: 'breakEven' as const },
    { pax: 20, totalCost: 7080, unitCost: 354, netRevenue: 8520, profit: 1440, status: 'profit' as const },
    { pax: 43, totalCost: 12356, unitCost: 287.35, netRevenue: 18318, profit: 5962, status: 'profit' as const }
  ],
  platforms: []
};

it('shows the four linked profit indicators and the trend', () => {
  render(<ProfitOverview result={result} benchmarkPax={20} />);

  expect(screen.getByText('首次保本').parentElement).toHaveTextContent('首次保本15人');
  expect(screen.getByText('基准档利润').parentElement).toHaveTextContent('基准档利润¥1,440');
  expect(screen.getByText('满载人数').parentElement).toHaveTextContent('满载人数43人');
  expect(screen.getByText('满载利润').parentElement).toHaveTextContent('满载利润¥5,962');
  expect(screen.getByRole('img', { name: /逐档盈亏趋势/ })).toBeVisible();
});

it('shows an unavailable benchmark profit without inventing a value', () => {
  render(<ProfitOverview result={{ ...result, tiers: result.tiers.filter(({ pax }) => pax !== 20) }} benchmarkPax={20} />);

  expect(screen.getByText('暂不可用')).toBeVisible();
});
