import { useEffect, useMemo, useState } from 'react';
import { masterDataRepository } from '../../db/masterDataRepository';
import type { CostTemplateRecord, CurrencyRecord, PlatformRecord, VehicleRecord } from '../../db/database';
import type { Season } from '../../domain/pricing/types';
import { CostEditor } from './CostEditor';
import { createDefaultDraft, usePricingDraft } from './usePricingDraft';

interface WorkbenchRepository {
  listVehicles(): PromiseLike<VehicleRecord[]>;
  listCostTemplates(): PromiseLike<CostTemplateRecord[]>;
  listPlatforms(): PromiseLike<PlatformRecord[]>;
  listCurrencies(): PromiseLike<CurrencyRecord[]>;
}

interface WorkbenchPageProps {
  repository?: WorkbenchRepository;
}

const seasons: Array<{ value: Season; label: string }> = [
  { value: 'low', label: '淡季' },
  { value: 'peak', label: '旺季' },
  { value: 'superPeak', label: '超旺季' }
];

export function WorkbenchPage({ repository = masterDataRepository }: WorkbenchPageProps) {
  const { draft, setDraft } = usePricingDraft(createDefaultDraft());
  const [vehicles, setVehicles] = useState<VehicleRecord[]>([]);
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [fixedQuoteText, setFixedQuoteText] = useState('0');
  const [markupText, setMarkupText] = useState('20');
  const [pricingError, setPricingError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [vehicleRows, templates, platforms, currencies] = await Promise.all([
          repository.listVehicles(), repository.listCostTemplates(), repository.listPlatforms(), repository.listCurrencies()
        ]);
        if (!active) return;
        setVehicles(vehicleRows.filter((item) => item.enabled));
        setDraft((current) => ({
          ...current,
          costs: current.costs.length > 0 ? current.costs : templates.filter((item) => item.enabled).map(templateToCost),
          platforms: platforms.filter((item) => item.enabled).map(({ id, name, feeRate }) => ({ id, name, feeRate })),
          currencies: currencies.filter((item) => item.enabled).map(({ code, symbol, cnyPerUnit }) => ({ code, symbol, cnyPerUnit }))
        }));
      } catch {
        // Defaults remain usable when local storage is temporarily unavailable.
      }
    })();
    return () => { active = false; };
  }, [repository, setDraft]);

  const maxSellable = Number.isInteger(draft.capacity) && draft.capacity > 2
    ? Math.max(1, Math.min(draft.customMaxSellable ?? draft.capacity - 2, draft.capacity - 2))
    : 1;
  const selectedVehicle = vehicles.find((vehicle) => vehicle.id === selectedVehicleId);
  const vehicleCost = draft.costs.find((item) => item.id === 'vehicle-cost');
  const hasVehicleOverride = Boolean(selectedVehicle && vehicleCost && seasons.some(({ value }) => vehicleCost.prices[value] !== selectedVehicle.prices[value]));
  const benchmarkOptions = useMemo(() => Array.from({ length: maxSellable }, (_, index) => index + 1), [maxSellable]);

  const selectVehicle = (id: string) => {
    setSelectedVehicleId(id);
    const vehicle = vehicles.find((item) => item.id === id);
    if (!vehicle) return;
    setDraft((current) => ({
      ...current,
      capacity: vehicle.capacity,
      customMaxSellable: vehicle.capacity - 2,
      benchmarkPax: Math.min(current.benchmarkPax, vehicle.capacity - 2),
      costs: [
        {
          id: 'vehicle-cost',
          name: '车辆费用',
          billingRule: 'fixed',
          quantity: 1,
          prices: { ...vehicle.prices }
        },
        ...current.costs.filter((item) => item.id !== 'vehicle-cost')
      ]
    }));
  };

  const updateCapacity = (value: string) => {
    const capacity = Number(value);
    const defaultMax = Math.max(1, capacity - 2);
    setSelectedVehicleId('');
    setDraft((current) => ({ ...current, capacity, customMaxSellable: defaultMax, benchmarkPax: Math.min(current.benchmarkPax, defaultMax) }));
  };

  const updateMax = (value: string) => {
    const customMaxSellable = Number(value);
    setDraft((current) => ({ ...current, customMaxSellable, benchmarkPax: Math.min(current.benchmarkPax, Math.max(1, customMaxSellable)) }));
  };

  const setMode = (kind: 'markup' | 'fixed') => {
    setPricingError(null);
    setDraft((current) => ({ ...current, pricingMode: kind === 'markup' ? { kind, rate: Number(markupText) / 100 } : { kind, netUnitQuote: Number(fixedQuoteText) } }));
  };

  const updateMarkup = (value: string) => {
    setMarkupText(value);
    const number = Number(value);
    const message = value.trim() === '' ? '请输入成本加价率' : number < 0 ? '成本加价率不能小于0' : null;
    setPricingError(message);
    if (Number.isFinite(number)) setDraft((current) => ({ ...current, pricingMode: { kind: 'markup', rate: number / 100 } }));
  };

  const updateFixedQuote = (value: string) => {
    setFixedQuoteText(value);
    const number = Number(value);
    const message = value.trim() === '' || number <= 0 ? '请输入大于0的平台前净价' : null;
    setPricingError(message);
    if (Number.isFinite(number)) setDraft((current) => ({ ...current, pricingMode: { kind: 'fixed', netUnitQuote: number } }));
  };

  return (
    <section className="page workbench-page">
      <header className="page-header"><div><p className="eyebrow">报价准备</p><h1>核价工作台</h1><p>先确认人数和成本，再选择定价方式。输入有误时会在当前字段提示。</p></div></header>

      <div className="card form-section">
        <div className="section-heading"><div><h2>行程与人数</h2><p>系统默认预留司机、导游2个座位，最大可售人数可继续向下调整。</p></div></div>
        <div className="form-grid">
          <label>选择车型<select aria-label="选择车型" value={selectedVehicleId} onChange={(event) => selectVehicle(event.target.value)}><option value="">手动输入</option>{vehicles.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.name}</option>)}</select></label>
          <label>车型核载人数<input aria-label="车型核载人数" type="number" min="3" value={draft.capacity} onChange={(event) => updateCapacity(event.target.value)} /></label>
          <label>最大可售人数<input aria-label="最大可售人数" type="number" min="1" max={Math.max(1, draft.capacity - 2)} value={draft.customMaxSellable} onChange={(event) => updateMax(event.target.value)} /><span className="field-help">计算范围：1–{maxSellable}人</span></label>
          <label>定价基准人数<select aria-label="定价基准人数" value={Math.min(draft.benchmarkPax, maxSellable)} onChange={(event) => setDraft((current) => ({ ...current, benchmarkPax: Number(event.target.value) }))}>{benchmarkOptions.map((pax) => <option key={pax} value={pax}>{pax}人</option>)}</select></label>
        </div>
      </div>

      <div className="card season-card">
        <div><h2>核价季节</h2><p>当前季节用于本次核价，三季成本仍会完整保留。</p></div>
        <div className="segmented" aria-label="核价季节">{seasons.map((season) => <button key={season.value} type="button" aria-pressed={draft.season === season.value} onClick={() => setDraft((current) => ({ ...current, season: season.value }))}>{season.label}</button>)}</div>
      </div>

      <div className="card">
        {hasVehicleOverride && <p className="status-badge">已覆盖车型价格</p>}
        <CostEditor items={draft.costs} onChange={(costs) => setDraft((current) => ({ ...current, costs }))} />
      </div>

      <div className="card form-section">
        <div className="section-heading"><div><h2>定价方式</h2><p>二选一：按成本加价，或直接输入平台扣费前的人均净价。</p></div></div>
        <div className="pricing-mode-grid">
          <label className="choice-card"><input type="radio" name="pricing-mode" checked={draft.pricingMode.kind === 'markup'} onChange={() => setMode('markup')} />按成本加价</label>
          <label className="choice-card"><input type="radio" name="pricing-mode" checked={draft.pricingMode.kind === 'fixed'} onChange={() => setMode('fixed')} />固定平台前净价</label>
        </div>
        {draft.pricingMode.kind === 'markup' ? (
          <label className="single-field">成本加价率（%）<input aria-label="成本加价率（%）" type="number" min="0" value={markupText} onChange={(event) => updateMarkup(event.target.value)} /></label>
        ) : (
          <label className="single-field">平台前净价（元/人）<input aria-label="平台前净价（元/人）" type="number" min="0.01" value={fixedQuoteText} onChange={(event) => updateFixedQuote(event.target.value)} /></label>
        )}
        {pricingError && <p className="field-error" role="alert">{pricingError}</p>}
      </div>
    </section>
  );
}

function templateToCost(template: CostTemplateRecord) {
  return { id: template.id, name: template.name, billingRule: template.defaultRule, quantity: 1, prices: { low: 0, peak: 0, superPeak: 0 } };
}
