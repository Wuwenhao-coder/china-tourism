import { formatTierCny } from '../../domain/pricing/format';

export type PricingModeKind = 'markup' | 'fixed';

interface PricingControlPanelProps {
  selectedMode: PricingModeKind;
  modeTexts: Record<PricingModeKind, string>;
  modeErrors: Partial<Record<PricingModeKind, string>>;
  netUnitQuote: number | null;
  onModeSelect(kind: PricingModeKind): void;
  onModeTextChange(kind: PricingModeKind, value: string): void;
}

export function PricingControlPanel({
  selectedMode,
  modeTexts,
  modeErrors,
  netUnitQuote,
  onModeSelect,
  onModeTextChange
}: PricingControlPanelProps) {
  return (
    <section className="pricing-control-panel" aria-labelledby="pricing-control-title">
      <div className="section-heading">
        <div>
          <h3 id="pricing-control-title">定价方式</h3>
          <p>二选一：按成本加价，或直接输入平台扣费前的人均净价。</p>
        </div>
      </div>
      <div className="pricing-mode-grid">
        <label className="choice-card">
          <input
            type="radio"
            name="pricing-mode"
            checked={selectedMode === 'markup'}
            onChange={() => onModeSelect('markup')}
          />
          按成本加价
        </label>
        <label className="choice-card">
          <input
            type="radio"
            name="pricing-mode"
            checked={selectedMode === 'fixed'}
            onChange={() => onModeSelect('fixed')}
          />
          固定平台前净价
        </label>
      </div>
      {selectedMode === 'markup' ? (
        <label className="single-field">
          成本加价率（%）
          <input
            aria-label="成本加价率（%）"
            inputMode="decimal"
            value={modeTexts.markup}
            onChange={(event) => onModeTextChange('markup', event.target.value)}
          />
        </label>
      ) : (
        <label className="single-field">
          平台前净价（元/人）
          <input
            aria-label="平台前净价（元/人）"
            inputMode="decimal"
            value={modeTexts.fixed}
            onChange={(event) => onModeTextChange('fixed', event.target.value)}
          />
        </label>
      )}
      {modeErrors[selectedMode] && <p className="field-error" role="alert">{modeErrors[selectedMode]}</p>}
      <div className="pricing-net-summary">
        <span>平台扣费前统一人均净价</span>
        <strong>{netUnitQuote === null ? '暂不可用' : formatTierCny(netUnitQuote)}</strong>
      </div>
    </section>
  );
}
