import type { PricingResult } from '../../domain/pricing/calculator';
import { formatTierCny } from '../../domain/pricing/format';
import { ProfitTrend } from './ProfitTrend';

interface ProfitOverviewProps {
  result: PricingResult;
  benchmarkPax: number;
}

export function ProfitOverview({ result, benchmarkPax }: ProfitOverviewProps) {
  const benchmark = result.tiers.find(({ pax }) => pax === benchmarkPax);
  const fullLoad = result.tiers.find(({ pax }) => pax === result.maxSellable);
  const metrics = [
    ['首次保本', result.breakEvenPax === null ? '无法保本' : `${result.breakEvenPax}人`],
    ['基准档利润', benchmark ? formatTierCny(benchmark.profit) : '暂不可用'],
    ['满载人数', `${result.maxSellable}人`],
    ['满载利润', fullLoad ? formatTierCny(fullLoad.profit) : '暂不可用']
  ];

  return (
    <section className="profit-overview" aria-labelledby="profit-overview-title">
      <div className="section-heading">
        <h3 id="profit-overview-title">关键盈亏与趋势</h3>
        <span>{`基准档 ${benchmarkPax}人`}</span>
      </div>
      <dl className="profit-metrics">
        {metrics.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      <ProfitTrend result={result} benchmarkPax={benchmarkPax} />
    </section>
  );
}
