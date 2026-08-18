import type { PricingResult } from '../../domain/pricing/calculator';
import { formatTierCny } from '../../domain/pricing/format';

interface ProfitTrendProps {
  result: PricingResult;
  benchmarkPax: number;
  label?: string;
}

const statusLabels = { loss: '亏', breakEven: '保本', profit: '盈' } as const;

export function ProfitTrend({ result, benchmarkPax, label }: ProfitTrendProps) {
  const accessibleLabel = label ?? (result.breakEvenPax === null ? '无保本点' : `保本点为${result.breakEvenPax}人`);
  const maxMagnitude = Math.max(1, ...result.tiers.map((tier) => Math.abs(tier.profit)));

  return (
    <div className="profit-trend" role="img" aria-label={`逐档盈亏趋势，${accessibleLabel}，基准档为${benchmarkPax}人`}>
      {result.tiers.map((tier) => (
        <div className="profit-trend-item" key={tier.pax}>
          <span className="trend-pax">{tier.pax}人</span>
          <span className={`trend-track is-${tier.status === 'breakEven' ? 'break-even' : tier.status}`}>
            <span className="trend-bar" style={{ width: `${Math.max(4, Math.abs(tier.profit) / maxMagnitude * 100)}%` }} />
          </span>
          <span className="trend-value">
            {statusLabels[tier.status]} {formatTierCny(Math.abs(tier.profit))}
            {tier.pax === result.breakEvenPax ? ' · 保本点' : ''}
            {tier.pax === benchmarkPax ? ' · 基准档' : ''}
          </span>
        </div>
      ))}
    </div>
  );
}
