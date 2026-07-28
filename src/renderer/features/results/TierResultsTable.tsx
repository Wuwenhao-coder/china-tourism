import type { PricingResult } from '../../domain/pricing/calculator';
import { formatTierCny } from '../../domain/pricing/format';

interface TierResultsTableProps {
  result: PricingResult;
  benchmarkPax: number;
}

const statusLabels = { loss: '亏损', breakEven: '保本', profit: '盈利' } as const;
const trendStatusLabels = { loss: '亏', breakEven: '保本', profit: '盈' } as const;

export function TierResultsTable({ result, benchmarkPax }: TierResultsTableProps) {
  const breakEvenLabel = result.breakEvenPax === null ? '无保本点' : `保本点为${result.breakEvenPax}人`;

  return (
    <section className="tier-results" aria-labelledby="tier-results-title">
      <div className="section-heading result-heading">
        <div>
          <h3 id="tier-results-title">1～{result.maxSellable}人逐档盈亏</h3>
          <p>表内人民币按整数显示，盈亏计算保留完整精度。</p>
        </div>
        <div className="result-legend" aria-label="结果标记说明">
          <span className="legend-benchmark">◆ 基准档 {benchmarkPax}人</span>
          <span className="legend-break-even">● {result.breakEvenPax === null ? '无保本点' : `保本点 ${result.breakEvenPax}人`}</span>
        </div>
      </div>

      {result.breakEvenPax === null && <p className="result-empty" role="alert">该车型在当前卖价下无法保本</p>}
      {result.tiers.length === 0 ? (
        <p className="result-empty" role="status">暂无可展示的逐档结果</p>
      ) : (
        <>
          <ProfitTrend result={result} benchmarkPax={benchmarkPax} label={breakEvenLabel} />
          <div className="table-scroll">
            <table>
              <thead><tr><th>游客数</th><th>总成本</th><th>人均成本</th><th>扣平台后总收入</th><th>总利润</th><th>状态</th><th>标记</th></tr></thead>
              <tbody>{result.tiers.map((row) => {
                const isBreakEven = row.pax === result.breakEvenPax;
                const isBenchmark = row.pax === benchmarkPax;
                return (
                  <tr key={row.pax} className={[row.status === 'breakEven' ? 'break-even-status' : row.status, isBreakEven ? 'break-even' : '', isBenchmark ? 'benchmark' : '', row.pax === result.maxSellable ? 'full-capacity' : ''].join(' ')}>
                    <td>{row.pax}</td>
                    <td>{formatTierCny(row.totalCost)}</td>
                    <td>{formatTierCny(row.unitCost)}</td>
                    <td>{formatTierCny(row.netRevenue)}</td>
                    <td>{formatTierCny(row.profit)}</td>
                    <td><span className={`profit-state is-${row.status === 'breakEven' ? 'break-even' : row.status}`}>{statusLabels[row.status]}</span></td>
                    <td><span className="row-markers">{isBenchmark && <span>基准档</span>}{isBreakEven && <span>保本点</span>}{row.pax === result.maxSellable && <span>满载档</span>}</span></td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

function ProfitTrend({ result, benchmarkPax, label }: { result: PricingResult; benchmarkPax: number; label: string }) {
  const maxMagnitude = Math.max(1, ...result.tiers.map((tier) => Math.abs(tier.profit)));
  return (
    <div className="profit-trend" role="img" aria-label={`逐档盈亏趋势，${label}，基准档为${benchmarkPax}人`}>
      {result.tiers.map((tier) => (
        <div className="profit-trend-item" key={tier.pax}>
          <span className="trend-pax">{tier.pax}人</span>
          <span className={`trend-track is-${tier.status === 'breakEven' ? 'break-even' : tier.status}`}>
            <span className="trend-bar" style={{ width: `${Math.max(4, Math.abs(tier.profit) / maxMagnitude * 100)}%` }} />
          </span>
          <span className="trend-value">{trendStatusLabels[tier.status]} {formatTierCny(Math.abs(tier.profit))}{tier.pax === result.breakEvenPax ? ' · 保本点' : ''}{tier.pax === benchmarkPax ? ' · 基准档' : ''}</span>
        </div>
      ))}
    </div>
  );
}
