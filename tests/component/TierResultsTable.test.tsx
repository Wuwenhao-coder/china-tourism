import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import type { PricingInput, PricingResult } from '../../src/renderer/domain/pricing/calculator';
import { SeasonComparison } from '../../src/renderer/features/results/SeasonComparison';
import { TierResultsTable } from '../../src/renderer/features/results/TierResultsTable';

const result: PricingResult = {
  maxSellable: 3,
  benchmarkUnitCost: 600,
  netUnitQuote: 900,
  breakEvenPax: 2,
  platforms: [],
  tiers: [
    { pax: 1, totalCost: 1234.56, unitCost: 1234.56, netRevenue: 900.49, profit: -334.07, status: 'loss' },
    { pax: 2, totalCost: 1400.4, unitCost: 700.2, netRevenue: 1800.98, profit: 400.58, status: 'profit' },
    { pax: 3, totalCost: 1600.2, unitCost: 533.4, netRevenue: 2701.47, profit: 1101.27, status: 'profit' }
  ]
};

it('shows every tier as integer CNY with explicit benchmark, loss, and break-even labels', () => {
  render(<TierResultsTable result={result} benchmarkPax={1} />);

  expect(screen.getByRole('heading', { name: '1～3人逐档盈亏' })).toBeVisible();
  expect(screen.getByRole('row', { name: /1 ¥1,235 ¥1,235 ¥900 -¥334 亏损 基准档/ })).toBeVisible();
  expect(screen.getByRole('row', { name: /2 ¥1,400 ¥700 ¥1,801 ¥401 盈利 保本点/ })).toBeVisible();
  expect(screen.getByRole('img', { name: '逐档盈亏趋势，保本点为2人，基准档为1人' })).toBeVisible();
});

it('can hide the embedded trend when a parent workspace owns it', () => {
  render(<TierResultsTable result={result} benchmarkPax={1} showTrend={false} />);

  expect(screen.queryByRole('img', { name: /逐档盈亏趋势/ })).not.toBeInTheDocument();
  expect(screen.getByRole('table')).toBeVisible();
});

it('shows a Chinese empty state when the current quote cannot break even', () => {
  const allLossResult: PricingResult = {
    ...result,
    breakEvenPax: null,
    tiers: result.tiers.map((tier, index) => ({
      ...tier,
      netRevenue: tier.totalCost - (index + 1) * 300,
      profit: -(index + 1) * 300,
      status: 'loss'
    }))
  };
  render(<TierResultsTable result={allLossResult} benchmarkPax={1} />);

  expect(screen.getByRole('alert')).toHaveTextContent('该车型在当前卖价下无法保本');
  expect(screen.getByRole('row', { name: /3 .* -¥900 亏损 满载档/ })).toBeVisible();
});

it('uses the tier status to label an exact zero-profit row as break-even', () => {
  const zeroProfitResult: PricingResult = {
    ...result,
    tiers: result.tiers.map((tier) => tier.pax === 2
      ? { ...tier, netRevenue: tier.totalCost, profit: 0, status: 'breakEven' }
      : tier)
  };

  render(<TierResultsTable result={zeroProfitResult} benchmarkPax={1} />);

  expect(screen.getByRole('row', { name: /2 ¥1,400 ¥700 ¥1,400 ¥0 保本 保本点/ })).toBeVisible();
  expect(screen.getByText('保本 ¥0 · 保本点')).toBeVisible();
});

it('compares low, peak, and super-peak results at benchmark and maximum capacity', () => {
  const input: PricingInput = {
    capacity: 5,
    staffingMode: 'driverGuide',
    customMaxSellable: 3,
    season: 'peak',
    benchmarkPax: 2,
    pricingMode: { kind: 'fixed', netUnitQuote: 500 },
    costs: [{ id: 'vehicle', name: '车辆', billingRule: 'fixed', quantity: 1, prices: { low: 600, peak: 800, superPeak: 1000 } }],
    platforms: [],
    currencies: []
  };

  render(<SeasonComparison input={input} />);

  expect(screen.getByRole('heading', { name: '淡季' })).toBeVisible();
  expect(screen.getByRole('heading', { name: '旺季' })).toBeVisible();
  expect(screen.getByRole('heading', { name: '超旺季' })).toBeVisible();
  expect(screen.getAllByText('基准档：2人')).toHaveLength(3);
  expect(screen.getAllByText('满载档：3人')).toHaveLength(3);
  expect(screen.getByRole('img', { name: /三季利润对比图/ })).toBeVisible();
});

it('shows a Chinese calculation state when season comparison cannot be calculated', () => {
  const invalidInput: PricingInput = {
    capacity: 5,
    staffingMode: 'driverGuide',
    customMaxSellable: 3,
    season: 'peak',
    benchmarkPax: 8,
    pricingMode: { kind: 'fixed', netUnitQuote: 500 },
    costs: [],
    platforms: [],
    currencies: []
  };

  render(<SeasonComparison input={invalidInput} />);

  expect(screen.getByRole('alert')).toHaveTextContent('三季对比暂不可用');
});
