import { useCallback, useEffect, useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { masterDataRepository } from '../../db/masterDataRepository';
import type { CostTemplateRecord, CurrencyRecord, PlatformRecord, VehicleRecord } from '../../db/database';
import { calculatePricing, type PricingResult } from '../../domain/pricing/calculator';
import type { Season } from '../../domain/pricing/types';
import { PLAN_PACKAGE_V1_LIMITS } from '../../domain/library/schemas';
import { migrateLegacyPricingCurrencies } from '../../domain/pricing/currency';
import {
  reservedSeatsFor,
  resolveStaffingMaxSellable,
  type StaffingMode
} from '../../domain/pricing/staffing';
import { resolveVehicleDefaultMaxSellable } from '../../domain/library/vehicleSnapshot';
import { CostEditor } from './CostEditor';
import { ItineraryCapacityPanel } from './ItineraryCapacityPanel';
import type { PricingModeKind } from './PricingControlPanel';
import {
  PricingResultsWorkspace,
  type PlatformResultView,
  type SeasonResultView
} from './PricingResultsWorkspace';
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
  const initialSafeMaxSellable = resolveWorkbenchSafeMax(draft.capacity, draft.staffingMode);
  const [maxSellableText, setMaxSellableText] = useState(String(draft.customMaxSellable ?? initialSafeMaxSellable));
  const [capacityError, setCapacityError] = useState<string | null>(null);
  const initialMaxSellable = draft.customMaxSellable ?? initialSafeMaxSellable;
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

  const safeMaxSellable = resolveWorkbenchSafeMax(draft.capacity, draft.staffingMode);
  const maxSellable = draft.customMaxSellable ?? safeMaxSellable;
  const displayMaxSellable = Number.isFinite(maxSellable) ? maxSellable : Number.isFinite(draft.capacity)
    ? safeMaxSellable
    : 0;
  const vehicleCost = draft.costs.find((item) => item.id === 'vehicle-cost');
  const vehicleSnapshot = draft.vehicleSnapshot;
  const hasVehicleOverride = Boolean(vehicleSnapshot && (
    (vehicleCost && seasons.some(({ value }) => vehicleCost.prices[value] !== vehicleSnapshot.prices[value])) ||
    maxSellable < safeMaxSellable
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
  const displayCurrencies = draft.currencies
    .filter(({ code }) => code.trim().toUpperCase() !== 'CNY')
    .map(({ code }) => ({ code: code.trim().toUpperCase() }));

  const selectVehicle = (id: string) => {
    setSelectedVehicleId(id);
    const vehicle = vehicles.find((item) => item.id === id);
    if (!vehicle) return;
    const limit = resolveWorkbenchSafeMax(vehicle.capacity, draft.staffingMode);
    setCapacityText(String(vehicle.capacity)); setMaxSellableText(String(limit)); setCapacityError(null); setMaxSellableError(null);
    setDraft((current) => ({
      ...current,
      capacity: vehicle.capacity,
      customMaxSellable: limit,
      vehicleSnapshot: {
        id: vehicle.id,
        name: vehicle.name,
        capacity: vehicle.capacity,
        defaultMaxSellable: resolveVehicleDefaultMaxSellable(vehicle.capacity),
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
    const reservedSeats = reservedSeatsFor(draft.staffingMode);
    if (parsed === null || parsed <= reservedSeats) {
      setCapacityError(`核载人数必须是大于${reservedSeats}的整数`);
      setDraft((current) => ({ ...current, capacity: parsed ?? Number.NaN, vehicleSnapshot: undefined }));
      return;
    }
    setCapacityError(null);
    const limit = resolveWorkbenchSafeMax(parsed, draft.staffingMode);
    setMaxSellableText(String(limit)); setMaxSellableError(null);
    setDraft((current) => ({ ...current, capacity: parsed, customMaxSellable: limit, vehicleSnapshot: undefined, benchmarkPax: Math.min(current.benchmarkPax, limit) }));
  };

  const selectStaffingMode = (staffingMode: StaffingMode) => {
    const nextSafeMax = resolveWorkbenchSafeMax(draft.capacity, staffingMode);
    const nextMax = maxSellable === safeMaxSellable
      ? nextSafeMax
      : Math.min(maxSellable, nextSafeMax);
    setMaxSellableText(String(nextMax));
    setMaxSellableError(null);
    setDraft((current) => ({
      ...current,
      staffingMode,
      customMaxSellable: nextMax,
      benchmarkPax: Math.min(current.benchmarkPax, nextMax)
    }));
  };

  const updateMax = (value: string) => {
    setMaxSellableText(value);
    const parsed = parseInteger(value);
    const highest = safeMaxSellable;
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
      <header className="page-header">
        <div>
          <p className="eyebrow">报价准备</p>
          <h1>核价工作台</h1>
          <p>先确认人数和成本，再进入报价联动中心核对渠道卖价与盈亏。</p>
        </div>
        {headerActions}
      </header>
      {loading && <p className="loading-notice" role="status">正在加载基础资料…</p>}
      {Object.keys(loadErrors).length > 0 && <div className="load-error" role="alert"><strong>{Object.keys(loadErrors).length === 4 ? '基础资料加载失败' : '部分基础资料加载失败'}</strong>{(Object.keys(loadErrors) as LoadSource[]).map((source) => <span key={source}>{sourceLabels[source]}加载失败</span>)}<button type="button" onClick={() => void loadMasterData(Object.keys(loadErrors) as LoadSource[])}>重试加载</button></div>}
      {calculationError && <p className="field-error calculation-error" role="alert">核价计算暂不可用：{calculationError}</p>}

      <div className="workbench-stage workbench-stage-one" id="screen-one">
        <ItineraryCapacityPanel
          vehicles={vehicles}
          selectedVehicleId={selectedVehicleId}
          capacityText={capacityText}
          staffingMode={draft.staffingMode}
          reservedSeats={reservedSeatsFor(draft.staffingMode)}
          maxSellableText={maxSellableText}
          maxSellable={displayMaxSellable}
          benchmarkPax={draft.benchmarkPax}
          benchmarkOptions={benchmarkOptions}
          capacityError={capacityError}
          maxSellableError={maxSellableError}
          onVehicleChange={selectVehicle}
          onCapacityChange={updateCapacity}
          onStaffingModeChange={selectStaffingMode}
          onMaxSellableChange={updateMax}
          onBenchmarkChange={(benchmarkPax) => setDraft((current) => ({ ...current, benchmarkPax }))}
        />
        <section className="card cost-stage-card">
          {hasVehicleOverride && <p className="status-badge">本商品专用设置</p>}
          <CostEditor
            key={selectedVehicleId || 'manual'}
            items={draft.costs}
            onChange={(costs) => setDraft((current) => ({ ...current, costs }))}
          />
        </section>
      </div>

      <div className="workbench-stage workbench-stage-two" id="screen-two">
        <PricingResultsWorkspace
          draft={draft}
          result={result}
          calculationError={calculationError}
          selectedMode={selectedMode}
          modeTexts={modeTexts}
          modeErrors={modeErrors}
          seasonResultView={seasonResultView}
          platformResultView={platformResultView}
          selectedPlatformId={effectivePlatformId}
          quoteRows={quoteRows}
          visibleQuoteRows={visibleQuoteRows}
          displayCurrencies={displayCurrencies}
          onSeasonChange={(season) => setDraft((current) => ({ ...current, season }))}
          onModeSelect={selectMode}
          onModeTextChange={updateModeText}
          onSeasonResultViewChange={setSeasonResultView}
          onPlatformResultViewChange={setPlatformResultView}
          onPlatformChange={setSelectedPlatformId}
        />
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

function resolveWorkbenchSafeMax(capacity: number, staffingMode: StaffingMode): number {
  return Math.min(
    resolveStaffingMaxSellable(capacity, staffingMode),
    PLAN_PACKAGE_V1_LIMITS.maxTiersPerVersion
  );
}

function calculateDraft(draft: PricingDraft): { result: PricingResult | null; calculationError: string | null } {
  try {
    return { result: calculatePricing(draft), calculationError: null };
  } catch (caught) {
    return { result: null, calculationError: caught instanceof Error ? caught.message : '输入内容有误' };
  }
}
