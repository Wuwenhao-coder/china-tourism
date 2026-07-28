import { useCallback, useEffect, useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { masterDataRepository } from '../../db/masterDataRepository';
import type { CostTemplateRecord, CurrencyRecord, PlatformRecord, VehicleRecord } from '../../db/database';
import { calculatePricing, type PricingResult } from '../../domain/pricing/calculator';
import type { Season } from '../../domain/pricing/types';
import { PLAN_PACKAGE_V1_LIMITS } from '../../domain/library/schemas';
import { migrateLegacyPricingCurrencies } from '../../domain/pricing/currency';
import { resolveVehicleDefaultMaxSellable } from '../../domain/library/vehicleSnapshot';
import { PlatformCurrencyTable } from '../results/PlatformCurrencyTable';
import { SeasonComparison } from '../results/SeasonComparison';
import { TierResultsTable } from '../results/TierResultsTable';
import { CostEditor } from './CostEditor';
import { createDefaultDraft, usePricingDraft, type PricingDraft } from './usePricingDraft';

interface WorkbenchRepository {
  listVehicles(): PromiseLike<VehicleRecord[]>;
  listCostTemplates(): PromiseLike<CostTemplateRecord[]>;
  listPlatforms(): PromiseLike<PlatformRecord[]>;
  listCurrencies(): PromiseLike<CurrencyRecord[]>;
}

interface WorkbenchPageProps {
  repository?: WorkbenchRepository;
  onDraftChange?(draft: PricingDraft): void;
  draft?: PricingDraft;
  setDraft?: Dispatch<SetStateAction<PricingDraft>>;
  preserveLoadedDraft?: boolean;
  headerActions?: ReactNode;
}
type PricingModeKind = 'markup' | 'fixed';
type SeasonResultView = 'single' | 'comparison';
type PlatformResultView = 'single' | 'all';
type LoadSource = 'vehicles' | 'costs' | 'platforms' | 'currencies';

const seasons: Array<{ value: Season; label: string }> = [
  { value: 'low', label: '淡季' }, { value: 'peak', label: '旺季' }, { value: 'superPeak', label: '超旺季' }
];
const sourceLabels: Record<LoadSource, string> = { vehicles: '车型', costs: '成本项目', platforms: '平台费率', currencies: '币种汇率' };
const allSources: LoadSource[] = ['vehicles', 'costs', 'platforms', 'currencies'];

export function WorkbenchPage(props: WorkbenchPageProps) {
  if (props.draft && props.setDraft) return <ControlledWorkbench {...props} draft={props.draft} setDraft={props.setDraft} />;
  return <StandaloneWorkbench {...props} />;
}

function StandaloneWorkbench(props: WorkbenchPageProps) {
  const { draft, setDraft, result, calculationError } = usePricingDraft(createDefaultDraft());
  useEffect(() => { props.onDraftChange?.(draft); }, [draft, props.onDraftChange]);
  return <WorkbenchContent {...props} draft={draft} setDraft={setDraft} result={result} calculationError={calculationError} />;
}

function ControlledWorkbench(props: WorkbenchPageProps & { draft: PricingDraft; setDraft: Dispatch<SetStateAction<PricingDraft>> }) {
  const calculation = useMemo(() => calculateDraft(props.draft), [props.draft]);
  useEffect(() => { props.onDraftChange?.(props.draft); }, [props.draft, props.onDraftChange]);
  return <WorkbenchContent {...props} result={calculation.result} calculationError={calculation.calculationError} />;
}

interface WorkbenchContentProps extends WorkbenchPageProps {
  draft: PricingDraft;
  setDraft: Dispatch<SetStateAction<PricingDraft>>;
  result: PricingResult | null;
  calculationError: string | null;
}

function WorkbenchContent({ repository = masterDataRepository, draft, setDraft, result, calculationError, preserveLoadedDraft = false, headerActions }: WorkbenchContentProps) {
  const [vehicles, setVehicles] = useState<VehicleRecord[]>([]);
  const [selectedVehicleId, setSelectedVehicleId] = useState(draft.vehicleSnapshot?.id === 'legacy-manual' ? '' : draft.vehicleSnapshot?.id ?? '');
  const [capacityText, setCapacityText] = useState(String(draft.capacity));
  const [maxSellableText, setMaxSellableText] = useState(String(draft.customMaxSellable ?? draft.capacity - 2));
  const [capacityError, setCapacityError] = useState<string | null>(null);
  const initialMaxSellable = draft.customMaxSellable ?? draft.capacity - 2;
  const [maxSellableError, setMaxSellableError] = useState<string | null>(initialMaxSellable > PLAN_PACKAGE_V1_LIMITS.maxTiersPerVersion ? `最大可售人数必须在1到${PLAN_PACKAGE_V1_LIMITS.maxTiersPerVersion}之间` : null);
  const [selectedMode, setSelectedMode] = useState<PricingModeKind>(draft.pricingMode.kind);
  const [modeTexts, setModeTexts] = useState({ markup: draft.pricingMode.kind === 'markup' ? String(draft.pricingMode.rate * 100) : '20', fixed: draft.pricingMode.kind === 'fixed' ? String(draft.pricingMode.netUnitQuote) : '' });
  const [modeErrors, setModeErrors] = useState<Partial<Record<PricingModeKind, string>>>({});
  const [seasonResultView, setSeasonResultView] = useState<SeasonResultView>('single');
  const [platformResultView, setPlatformResultView] = useState<PlatformResultView>('all');
  const [selectedPlatformId, setSelectedPlatformId] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadErrors, setLoadErrors] = useState<Partial<Record<LoadSource, string>>>({});

  const loadMasterData = useCallback(async (sources: LoadSource[]) => {
    setLoading(true);
    const [vehicleResult, costResult, platformResult, currencyResult] = await Promise.all([
      sources.includes('vehicles') ? settle(() => repository.listVehicles()) : null,
      sources.includes('costs') ? settle(() => repository.listCostTemplates()) : null,
      sources.includes('platforms') ? settle(() => repository.listPlatforms()) : null,
      sources.includes('currencies') ? settle(() => repository.listCurrencies()) : null
    ]);
    if (vehicleResult?.ok) setVehicles(vehicleResult.value.filter((item) => item.enabled));
    setDraft((current) => ({
      ...current,
      costs: !preserveLoadedDraft && costResult?.ok ? addMissingCostTemplates(current.costs, costResult.value) : current.costs,
      platforms: !preserveLoadedDraft && platformResult?.ok ? platformResult.value.filter((item) => item.enabled).map(({ id, name, feeRate }) => ({ id, name, feeRate })) : current.platforms,
      currencies: !preserveLoadedDraft && currencyResult?.ok ? migrateLegacyPricingCurrencies(currencyResult.value.filter((item) => item.enabled).map(({ code, symbol, cnyPerUnit }) => ({ code, symbol, cnyPerUnit }))) : current.currencies
    }));
    setLoadErrors((current) => {
      const next = { ...current };
      updateLoadError(next, 'vehicles', vehicleResult);
      updateLoadError(next, 'costs', costResult);
      updateLoadError(next, 'platforms', platformResult);
      updateLoadError(next, 'currencies', currencyResult);
      return next;
    });
    setLoading(false);
  }, [preserveLoadedDraft, repository, setDraft]);

  useEffect(() => { void loadMasterData(allSources); }, [loadMasterData]);

  const maxSellable = draft.customMaxSellable ?? draft.capacity - 2;
  const vehicleCost = draft.costs.find((item) => item.id === 'vehicle-cost');
  const vehicleSnapshot = draft.vehicleSnapshot;
  const hasVehicleOverride = Boolean(vehicleSnapshot && (
    (vehicleCost && seasons.some(({ value }) => vehicleCost.prices[value] !== vehicleSnapshot.prices[value])) ||
    maxSellable < vehicleSnapshot.defaultMaxSellable
  ));
  const benchmarkOptions = useMemo(() => Array.from({ length: maxSellable }, (_, index) => index + 1), [maxSellable]);
  const quoteRows = result?.platforms.map((platform) => ({
    id: platform.id,
    name: platform.name,
    feeRate: platform.feeRate,
    prices: { ...platform.currencyPrices, CNY: platform.cnyPrice }
  })) ?? [];
  const effectivePlatformId = selectedPlatformId || quoteRows[0]?.id || '';
  const visibleQuoteRows = platformResultView === 'single' ? quoteRows.filter((row) => row.id === effectivePlatformId) : quoteRows;

  const selectVehicle = (id: string) => {
    setSelectedVehicleId(id);
    const vehicle = vehicles.find((item) => item.id === id);
    if (!vehicle) return;
    const limit = resolveVehicleDefaultMaxSellable(vehicle.capacity);
    setCapacityText(String(vehicle.capacity)); setMaxSellableText(String(limit)); setCapacityError(null); setMaxSellableError(null);
    setDraft((current) => ({
      ...current,
      capacity: vehicle.capacity,
      customMaxSellable: limit,
      vehicleSnapshot: {
        id: vehicle.id,
        name: vehicle.name,
        capacity: vehicle.capacity,
        defaultMaxSellable: limit,
        prices: { ...vehicle.prices }
      },
      benchmarkPax: Math.min(current.benchmarkPax, limit),
      costs: [{
        id: 'vehicle-cost',
        name: '车辆费用',
        category: '车辆费',
        note: '',
        billingRule: 'fixed',
        quantity: 1,
        prices: { ...vehicle.prices }
      }, ...current.costs.filter((item) => item.id !== 'vehicle-cost')]
    }));
  };

  const updateCapacity = (value: string) => {
    setCapacityText(value); setSelectedVehicleId('');
    const parsed = parseInteger(value);
    if (parsed === null || parsed <= 2) {
      setCapacityError('核载人数必须是大于2的整数');
      setDraft((current) => ({ ...current, capacity: parsed ?? Number.NaN, vehicleSnapshot: undefined }));
      return;
    }
    setCapacityError(null);
    const limit = resolveVehicleDefaultMaxSellable(parsed);
    setMaxSellableText(String(limit)); setMaxSellableError(null);
    setDraft((current) => ({ ...current, capacity: parsed, customMaxSellable: limit, vehicleSnapshot: undefined, benchmarkPax: Math.min(current.benchmarkPax, limit) }));
  };

  const updateMax = (value: string) => {
    setMaxSellableText(value);
    const parsed = parseInteger(value);
    const highest = Math.min(draft.capacity - 2, PLAN_PACKAGE_V1_LIMITS.maxTiersPerVersion);
    if (parsed === null || parsed < 1 || parsed > highest) {
      setMaxSellableError(`最大可售人数必须在1到${highest}之间`);
      setDraft((current) => ({ ...current, customMaxSellable: parsed ?? Number.NaN }));
      return;
    }
    setMaxSellableError(null);
    setDraft((current) => ({ ...current, customMaxSellable: parsed, benchmarkPax: Math.min(current.benchmarkPax, parsed) }));
  };

  const validateMode = (kind: PricingModeKind, value: string): string | null => {
    const parsed = parseFinite(value);
    if (kind === 'fixed') return parsed === null || parsed <= 0 ? '请输入大于0的平台前净价' : null;
    return parsed === null ? '请输入成本加价率' : parsed < 0 ? '成本加价率不能小于0' : null;
  };

  const commitMode = (kind: PricingModeKind, value: string) => {
    const message = validateMode(kind, value);
    setModeErrors((current) => ({ ...current, [kind]: message ?? undefined }));
    const parsed = parseFinite(value) ?? Number.NaN;
    setDraft((current) => ({ ...current, pricingMode: kind === 'markup' ? { kind, rate: parsed / 100 } : { kind, netUnitQuote: parsed } }));
  };

  const selectMode = (kind: PricingModeKind) => { setSelectedMode(kind); commitMode(kind, modeTexts[kind]); };
  const updateModeText = (kind: PricingModeKind, value: string) => {
    setModeTexts((current) => ({ ...current, [kind]: value }));
    commitMode(kind, value);
  };

  return (
    <section className="page workbench-page">
      <header className="page-header"><div><p className="eyebrow">报价准备</p><h1>核价工作台</h1><p>先确认人数和成本，再选择定价方式。输入有误时会在当前字段提示。</p></div>{headerActions}</header>
      {loading && <p className="loading-notice" role="status">正在加载基础资料…</p>}
      {Object.keys(loadErrors).length > 0 && <div className="load-error" role="alert"><strong>{Object.keys(loadErrors).length === 4 ? '基础资料加载失败' : '部分基础资料加载失败'}</strong>{(Object.keys(loadErrors) as LoadSource[]).map((source) => <span key={source}>{sourceLabels[source]}加载失败</span>)}<button type="button" onClick={() => void loadMasterData(Object.keys(loadErrors) as LoadSource[])}>重试加载</button></div>}
      {calculationError && <p className="field-error calculation-error" role="alert">核价计算暂不可用：{calculationError}</p>}

      <div className="card form-section">
        <div className="section-heading"><div><h2>行程与人数</h2><p>系统默认预留司机、导游2个座位，最大可售人数可继续向下调整。</p></div></div>
        <div className="form-grid">
          <label>选择车型<select aria-label="选择车型" value={selectedVehicleId} onChange={(event) => selectVehicle(event.target.value)}><option value="">手动输入</option>{vehicles.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.name}</option>)}</select></label>
          <label>车型核载人数<input aria-label="车型核载人数" inputMode="numeric" value={capacityText} onChange={(event) => updateCapacity(event.target.value)} />{capacityError && <span className="field-error" role="alert">{capacityError}</span>}</label>
          <label>最大可售人数<span className="capacity-control-row"><input aria-label="最大可售人数" inputMode="numeric" value={maxSellableText} onChange={(event) => updateMax(event.target.value)} /><span className="field-help capacity-range">{capacityError || maxSellableError ? '计算范围：—' : `计算范围：1～${maxSellable}人`}</span></span>{maxSellableError && <span className="field-error" role="alert">{maxSellableError}</span>}</label>
          <label>定价基准人数<select aria-label="定价基准人数" value={draft.benchmarkPax} onChange={(event) => setDraft((current) => ({ ...current, benchmarkPax: Number(event.target.value) }))}>{benchmarkOptions.map((pax) => <option key={pax} value={pax}>{pax}人</option>)}</select></label>
        </div>
      </div>

      <div className="card season-card"><div><h2>核价季节</h2><p>当前季节用于本次核价，三季成本仍会完整保留。</p></div><div className="segmented" aria-label="核价季节">{seasons.map((season) => <button key={season.value} type="button" aria-pressed={draft.season === season.value} onClick={() => setDraft((current) => ({ ...current, season: season.value }))}>{season.label}</button>)}</div></div>
      <div className="card">{hasVehicleOverride && <p className="status-badge">本商品专用设置</p>}<CostEditor key={selectedVehicleId || 'manual'} items={draft.costs} onChange={(costs) => setDraft((current) => ({ ...current, costs }))} /></div>

      <div className="card form-section">
        <div className="section-heading"><div><h2>定价方式</h2><p>二选一：按成本加价，或直接输入平台扣费前的人均净价。</p></div></div>
        <div className="pricing-mode-grid"><label className="choice-card"><input type="radio" name="pricing-mode" checked={selectedMode === 'markup'} onChange={() => selectMode('markup')} />按成本加价</label><label className="choice-card"><input type="radio" name="pricing-mode" checked={selectedMode === 'fixed'} onChange={() => selectMode('fixed')} />固定平台前净价</label></div>
        {selectedMode === 'markup' ? <label className="single-field">成本加价率（%）<input aria-label="成本加价率（%）" inputMode="decimal" value={modeTexts.markup} onChange={(event) => updateModeText('markup', event.target.value)} /></label> : <label className="single-field">平台前净价（元/人）<input aria-label="平台前净价（元/人）" inputMode="decimal" value={modeTexts.fixed} onChange={(event) => updateModeText('fixed', event.target.value)} /></label>}
        {modeErrors[selectedMode] && <p className="field-error" role="alert">{modeErrors[selectedMode]}</p>}
      </div>

      <div className="card result-section">
        <div className="section-heading">
          <div><p className="eyebrow">SECTION 3</p><h2>第3区｜逐档盈亏</h2><p>查看当前季节的逐档明细，或并排比较三季的基准档与满载档。</p></div>
          <div className="segmented" aria-label="季节结果视图">
            <button type="button" aria-pressed={seasonResultView === 'single'} onClick={() => setSeasonResultView('single')}>当前季节</button>
            <button type="button" aria-pressed={seasonResultView === 'comparison'} onClick={() => setSeasonResultView('comparison')}>三季对比</button>
          </div>
        </div>
        {!result ? <p className="result-empty" role="status">计算有误，逐档结果暂不可用</p> : seasonResultView === 'single' ? <TierResultsTable result={result} benchmarkPax={draft.benchmarkPax} /> : <SeasonComparison input={draft} />}
      </div>

      <div className="card result-section">
        <div className="section-heading">
          <div><p className="eyebrow">SECTION 4</p><h2>第4区｜平台与币种报价</h2><p>同时查看启用平台与币种的含佣报价，金额统一显示两位小数。</p></div>
          <div className="segmented" aria-label="平台报价视图">
            <button type="button" aria-pressed={platformResultView === 'single'} onClick={() => setPlatformResultView('single')}>单平台</button>
            <button type="button" aria-pressed={platformResultView === 'all'} onClick={() => setPlatformResultView('all')}>多平台</button>
          </div>
        </div>
        {platformResultView === 'single' && quoteRows.length > 0 && <label className="single-field platform-picker">选择报价平台<select aria-label="选择报价平台" value={effectivePlatformId} onChange={(event) => setSelectedPlatformId(event.target.value)}>{quoteRows.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>}
        {!result ? <p className="result-empty" role="status">计算有误，平台报价暂不可用</p> : <PlatformCurrencyTable rows={visibleQuoteRows} currencies={draft.currencies.filter(({ code }) => code.trim().toUpperCase() !== 'CNY').map(({ code, symbol }) => ({ code: code.trim().toUpperCase(), symbol }))} />}
      </div>
    </section>
  );
}

function templateToCost(template: CostTemplateRecord) {
  return { id: template.id, name: template.name, category: template.category ?? '', note: template.note ?? '', billingRule: template.defaultRule, quantity: 1, prices: { low: 0, peak: 0, superPeak: 0 } };
}

function addMissingCostTemplates(current: PricingDraft['costs'], templates: CostTemplateRecord[]): PricingDraft['costs'] {
  const existingIds = new Set(current.map((item) => item.id));
  return [...current, ...templates.filter((template) => template.enabled && !existingIds.has(template.id)).map(templateToCost)];
}

function updateLoadError(
  errors: Partial<Record<LoadSource, string>>,
  source: LoadSource,
  result: { ok: true; value: unknown } | { ok: false; message: string } | null
) {
  if (!result) return;
  if (result.ok) delete errors[source];
  else errors[source] = result.message;
}

async function settle<T>(load: () => PromiseLike<T>): Promise<{ ok: true; value: T } | { ok: false; message: string }> {
  try { return { ok: true, value: await load() }; } catch (error) { return { ok: false, message: error instanceof Error ? error.message : '读取失败' }; }
}

function parseFinite(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseInteger(value: string): number | null {
  const parsed = parseFinite(value);
  return parsed !== null && Number.isInteger(parsed) ? parsed : null;
}

function calculateDraft(draft: PricingDraft): { result: PricingResult | null; calculationError: string | null } {
  try {
    return { result: calculatePricing(draft), calculationError: null };
  } catch (caught) {
    return { result: null, calculationError: caught instanceof Error ? caught.message : '输入内容有误' };
  }
}
