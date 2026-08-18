import type { PricingResult } from '../../domain/pricing/calculator';
import type { Season } from '../../domain/pricing/types';
import { ChannelQuoteCards } from '../results/ChannelQuoteCards';
import { ProfitOverview } from '../results/ProfitOverview';
import type { DisplayCurrency, QuoteRow } from '../results/quoteDisplay';
import { SeasonComparison } from '../results/SeasonComparison';
import { TierResultsTable } from '../results/TierResultsTable';
import { PricingControlPanel, type PricingModeKind } from './PricingControlPanel';
import type { PricingDraft } from './usePricingDraft';

export type SeasonResultView = 'single' | 'comparison';
export type PlatformResultView = 'single' | 'all';

interface PricingResultsWorkspaceProps {
  draft: PricingDraft;
  result: PricingResult | null;
  calculationError: string | null;
  selectedMode: PricingModeKind;
  modeTexts: Record<PricingModeKind, string>;
  modeErrors: Partial<Record<PricingModeKind, string>>;
  seasonResultView: SeasonResultView;
  platformResultView: PlatformResultView;
  selectedPlatformId: string;
  quoteRows: QuoteRow[];
  visibleQuoteRows: QuoteRow[];
  displayCurrencies: DisplayCurrency[];
  onSeasonChange(season: Season): void;
  onModeSelect(kind: PricingModeKind): void;
  onModeTextChange(kind: PricingModeKind, value: string): void;
  onSeasonResultViewChange(view: SeasonResultView): void;
  onPlatformResultViewChange(view: PlatformResultView): void;
  onPlatformChange(id: string): void;
}

const seasons: Array<{ value: Season; label: string }> = [
  { value: 'low', label: '淡季' },
  { value: 'peak', label: '旺季' },
  { value: 'superPeak', label: '超旺季' }
];

export function PricingResultsWorkspace({
  draft,
  result,
  calculationError,
  selectedMode,
  modeTexts,
  modeErrors,
  seasonResultView,
  platformResultView,
  selectedPlatformId,
  quoteRows,
  visibleQuoteRows,
  displayCurrencies,
  onSeasonChange,
  onModeSelect,
  onModeTextChange,
  onSeasonResultViewChange,
  onPlatformResultViewChange,
  onPlatformChange
}: PricingResultsWorkspaceProps) {
  const errorDescriptionId = calculationError ? 'pricing-workspace-calculation-error' : undefined;

  return (
    <section
      className="card pricing-workspace"
      aria-labelledby="pricing-workspace-title"
      aria-describedby={errorDescriptionId}
    >
      <header className="pricing-workspace-header">
        <div>
          <p className="eyebrow">报价联动</p>
          <h2 id="pricing-workspace-title">报价联动中心</h2>
          <p>修改季节或定价，渠道卖价和盈亏数字同时更新。</p>
        </div>
        <div className="pricing-workspace-switches">
          <div className="segmented" aria-label="核价季节">
            {seasons.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                aria-pressed={draft.season === value}
                onClick={() => onSeasonChange(value)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="segmented" aria-label="季节结果视图">
            <button
              type="button"
              aria-pressed={seasonResultView === 'single'}
              onClick={() => onSeasonResultViewChange('single')}
            >
              当前季节
            </button>
            <button
              type="button"
              aria-pressed={seasonResultView === 'comparison'}
              onClick={() => onSeasonResultViewChange('comparison')}
            >
              三季对比
            </button>
          </div>
        </div>
      </header>

      {calculationError && (
        <p id={errorDescriptionId} className="visually-hidden">
          计算错误详情：{calculationError}
        </p>
      )}

      <div className="pricing-channel-row" data-testid="pricing-channel-row">
        <PricingControlPanel
          selectedMode={selectedMode}
          modeTexts={modeTexts}
          modeErrors={modeErrors}
          netUnitQuote={result?.netUnitQuote ?? null}
          onModeSelect={onModeSelect}
          onModeTextChange={onModeTextChange}
        />
        <section
          className={`channel-quotes${platformResultView === 'single' ? ' is-single-platform' : ''}`}
          aria-labelledby="channel-quotes-title"
        >
          <div className="section-heading">
            <h3 id="channel-quotes-title">多平台对应卖价</h3>
            <div className="segmented" aria-label="平台报价视图">
              <button
                type="button"
                aria-pressed={platformResultView === 'single'}
                onClick={() => onPlatformResultViewChange('single')}
              >
                单平台
              </button>
              <button
                type="button"
                aria-pressed={platformResultView === 'all'}
                onClick={() => onPlatformResultViewChange('all')}
              >
                多平台
              </button>
            </div>
          </div>
          {platformResultView === 'single' && quoteRows.length > 0 && (
            <label className="single-field platform-picker">
              选择报价平台
              <select
                aria-label="选择报价平台"
                value={selectedPlatformId || quoteRows[0]?.id || ''}
                onChange={(event) => onPlatformChange(event.target.value)}
              >
                {quoteRows.map((row) => (
                  <option key={row.id ?? row.name} value={row.id}>{row.name}</option>
                ))}
              </select>
            </label>
          )}
          {result ? (
            <ChannelQuoteCards rows={visibleQuoteRows} currencies={displayCurrencies} />
          ) : (
            <p className="result-empty" role="status">计算有误，渠道报价暂不可用</p>
          )}
        </section>
      </div>

      <div className="pricing-result-row">
        {result ? (
          <ProfitOverview result={result} benchmarkPax={draft.benchmarkPax} />
        ) : (
          <p className="result-empty" role="status">计算有误，盈亏结果暂不可用</p>
        )}
        <section className="tier-result-panel">
          {result && seasonResultView === 'single' ? (
            <TierResultsTable result={result} benchmarkPax={draft.benchmarkPax} showTrend={false} />
          ) : result ? (
            <SeasonComparison input={draft} />
          ) : (
            <p className="result-empty" role="status">计算有误，逐档结果暂不可用</p>
          )}
        </section>
      </div>
    </section>
  );
}
