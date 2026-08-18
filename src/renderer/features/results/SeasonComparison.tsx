import { calculatePricing, type PricingInput, type PricingResult } from '../../domain/pricing/calculator';
import { formatTierCny } from '../../domain/pricing/format';
import type { Season } from '../../domain/pricing/types';

const seasons: Array<{ value: Season; label: string }> = [
  { value: 'low', label: '淡季' },
  { value: 'peak', label: '旺季' },
  { value: 'superPeak', label: '超旺季' }
];

interface SeasonSummary {
  season: Season;
  label: string;
  result: PricingResult;
}

export function SeasonComparison({ input }: { input: PricingInput }) {
  let summaries: SeasonSummary[];
  try {
    summaries = seasons.map(({ value, label }) => ({
      season: value,
      label,
      result: calculatePricing({ ...input, season: value })
    }));
  } catch (error) {
    const detail = error instanceof Error ? error.message : '计算输入有误';
    return <p className="result-empty" role="alert">三季对比暂不可用：{detail}</p>;
  }

  const chartLabel = summaries.map(({ label, result }) => {
    const benchmark = result.tiers.find((tier) => tier.pax === input.benchmarkPax);
    const full = result.tiers.find((tier) => tier.pax === result.maxSellable);
    return `${label}基准档利润${formatTierCny(benchmark?.profit ?? 0)}，满载档利润${formatTierCny(full?.profit ?? 0)}`;
  }).join('；');

  return (
    <section className="season-comparison" aria-label="三季核价对比">
      <div className="season-comparison-grid">
        {summaries.map(({ season, label, result }) => {
          const benchmark = result.tiers.find((tier) => tier.pax === input.benchmarkPax);
          const full = result.tiers.find((tier) => tier.pax === result.maxSellable);
          return (
            <article className="season-summary" key={season}>
              <h3>{label}</h3>
              <p>基准档：{input.benchmarkPax}人</p>
              <strong>{formatTierCny(benchmark?.profit ?? 0)} 利润</strong>
              <p>满载档：{result.maxSellable}人</p>
              <strong>{formatTierCny(full?.profit ?? 0)} 利润</strong>
              <p className="break-even-copy">{result.breakEvenPax === null ? '当前卖价无保本点' : `保本点：${result.breakEvenPax}人`}</p>
            </article>
          );
        })}
      </div>
      <div className="season-profit-chart" role="img" aria-label={`三季利润对比图：${chartLabel}`}>
        {summaries.map(({ season, label, result }) => {
          const benchmarkProfit = result.tiers.find((tier) => tier.pax === input.benchmarkPax)?.profit ?? 0;
          const fullProfit = result.tiers.find((tier) => tier.pax === result.maxSellable)?.profit ?? 0;
          return <div className="season-chart-row" key={season}><strong>{label}</strong><span>基准档 {formatTierCny(benchmarkProfit)}</span><span>满载档 {formatTierCny(fullProfit)}</span></div>;
        })}
      </div>
    </section>
  );
}
