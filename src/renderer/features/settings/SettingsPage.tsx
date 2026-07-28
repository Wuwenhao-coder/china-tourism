import { useEffect, useState } from 'react';
import { masterDataRepository } from '../../db/masterDataRepository';
import type { CostTemplateRecord, CurrencyRecord, PlatformRecord, VehicleRecord } from '../../db/database';
import { MAX_PLATFORM_FEE_RATE, isValidPlatformFeeRate } from '../../domain/pricing/platformFee';
import { CANONICAL_CNY, normalizeCurrencyCode } from '../../domain/pricing/currency';

interface SettingsRepository {
  listVehicles(): PromiseLike<VehicleRecord[]>;
  saveVehicle(record: VehicleRecord): PromiseLike<string>;
  disableVehicle(id: string): PromiseLike<number>;
  listCostTemplates(): PromiseLike<CostTemplateRecord[]>;
  saveCostTemplate(record: CostTemplateRecord): PromiseLike<string>;
  disableCostTemplate(id: string): PromiseLike<number>;
  listPlatforms(): PromiseLike<PlatformRecord[]>;
  savePlatform(record: PlatformRecord): PromiseLike<string>;
  disablePlatform(id: string): PromiseLike<number>;
  listCurrencies(): PromiseLike<CurrencyRecord[]>;
  saveCurrency(record: CurrencyRecord): PromiseLike<string>;
  disableCurrency(code: string): PromiseLike<number>;
}
type Tab = 'vehicles' | 'costs' | 'platforms' | 'currencies';
type CurrencyRow = CurrencyRecord & { clientKey: string; persisted: boolean };

interface SettingsPageProps {
  repository?: SettingsRepository;
}

const tabs: Array<{ id: Tab; label: string }> = [
  { id: 'vehicles', label: '车型' },
  { id: 'costs', label: '成本项目' },
  { id: 'platforms', label: '平台费率' },
  { id: 'currencies', label: '币种汇率' }
];

export function SettingsPage({ repository = masterDataRepository }: SettingsPageProps) {
  const [activeTab, setActiveTab] = useState<Tab>('vehicles');
  const [vehicles, setVehicles] = useState<VehicleRecord[]>([]);
  const [costs, setCosts] = useState<CostTemplateRecord[]>([]);
  const [platforms, setPlatforms] = useState<PlatformRecord[]>([]);
  const [currencies, setCurrencies] = useState<CurrencyRow[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [vehicleRows, costRows, platformRows, currencyRows] = await Promise.all([
          repository.listVehicles(), repository.listCostTemplates(), repository.listPlatforms(), repository.listCurrencies()
        ]);
        if (!active) return;
        setVehicles((current) => mergeRows(current, vehicleRows, 'id'));
        setCosts((current) => mergeRows(current, costRows, 'id'));
        setPlatforms((current) => mergeRows(current, platformRows, 'id'));
        const normalizedCurrencyRows = normalizeCurrencyRows(currencyRows);
        setCurrencies((current) => mergeRows(current, normalizedCurrencyRows.map((row) => ({ ...row, clientKey: `saved:${row.code}`, persisted: true })), 'clientKey'));
      } catch {
        if (active) setNotice('基础资料暂时无法读取，请稍后重试。');
      }
    })();
    return () => { active = false; };
  }, [repository]);

  const setError = (key: string, message?: string) => setErrors((current) => {
    const next = { ...current };
    if (message) next[key] = message;
    else delete next[key];
    return next;
  });

  const saved = (label: string) => setNotice(`${label}已保存`);

  return (
    <section className="page settings-page">
      <header className="page-header"><div><p className="eyebrow">长期维护</p><h1>基础资料设置</h1><p>在这里统一维护常用车型、成本项目、平台费率和币种汇率。</p></div></header>
      <div className="settings-tabs" aria-label="基础资料分类">
        {tabs.map((tab) => <button key={tab.id} type="button" className={activeTab === tab.id ? 'active' : ''} aria-pressed={activeTab === tab.id} onClick={() => { setActiveTab(tab.id); setNotice(''); }}>{tab.label}</button>)}
      </div>
      {notice && <p className="notice" role="status">{notice}</p>}

      <div className="card settings-panel">
        {activeTab === 'vehicles' && (
          <VehicleEditor rows={vehicles} errors={errors} onRows={setVehicles} onError={setError}
            onSave={async (row) => { await repository.saveVehicle(row); saved(row.name); }}
            onDisable={async (row) => { await repository.disableVehicle(row.id); setVehicles((current) => disableRow(current, row.id)); }} />
        )}
        {activeTab === 'costs' && (
          <CostTemplateEditor rows={costs} errors={errors} onRows={setCosts} onError={setError}
            onSave={async (row) => { await repository.saveCostTemplate(row); saved(row.name); }}
            onDisable={async (row) => { await repository.disableCostTemplate(row.id); setCosts((current) => disableRow(current, row.id)); }} />
        )}
        {activeTab === 'platforms' && (
          <PlatformEditor rows={platforms} errors={errors} onRows={setPlatforms} onError={setError}
            onSave={async (row) => { await repository.savePlatform(row); saved(row.name); }}
            onDisable={async (row) => { await repository.disablePlatform(row.id); setPlatforms((current) => disableRow(current, row.id)); }} />
        )}
        {activeTab === 'currencies' && (
          <CurrencyEditor rows={currencies} errors={errors} onRows={setCurrencies} onError={setError}
            onSave={async (row) => { await repository.saveCurrency(row); saved(row.name); }}
            onDisable={async (row) => { await repository.disableCurrency(row.code); setCurrencies((current) => disableRow(current, row.clientKey, 'clientKey')); }} />
        )}
      </div>
    </section>
  );
}

interface EditorProps<T> {
  rows: T[];
  errors: Record<string, string>;
  onRows(rows: T[]): void;
  onError(key: string, message?: string): void;
  onSave(row: T): Promise<void>;
  onDisable(row: T): Promise<void>;
}

function VehicleEditor({ rows, errors, onRows, onError, onSave, onDisable }: EditorProps<VehicleRecord>) {
  const patch = (id: string, change: Partial<VehicleRecord>) => onRows(rows.map((row) => row.id === id ? { ...row, ...change } : row));
  const patchPrice = (row: VehicleRecord, season: keyof VehicleRecord['prices'], value: string) => patch(row.id, { prices: { ...row.prices, [season]: Number(value) } });
  const save = async (row: VehicleRecord) => {
    const key = `vehicle:${row.id}`;
    const message = !row.name.trim() ? '请输入车型名称' : !Number.isInteger(row.capacity) || row.capacity <= 2 ? '核载人数必须是大于2的整数' : Object.values(row.prices).some((price) => !Number.isFinite(price) || price < 0) ? '三季价格必须是大于或等于0的数字' : undefined;
    onError(key, message);
    if (!message) await runAction(key, '保存', onError, () => onSave(row));
  };
  const disable = async (row: VehicleRecord) => runAction(`vehicle:${row.id}`, '停用', onError, () => onDisable(row));
  const add = () => onRows([...rows, { id: `vehicle-${Date.now()}`, name: '新车型', capacity: 22, prices: { low: 0, peak: 0, superPeak: 0 }, enabled: true }]);
  return <><EditorHeader title="车型" hint="核载人数会自动预留2个司导座位。" onAdd={add} addLabel="新增车型" /><div className="table-scroll"><table><thead><tr><th>车型名称</th><th>核载人数</th><th>淡季包车价</th><th>旺季包车价</th><th>超旺季包车价</th><th>操作</th></tr></thead><tbody>{rows.map((row) => <tr key={row.id}><td><input aria-label={`${row.name}车型名称`} value={row.name} onChange={(event) => patch(row.id, { name: event.target.value })} /></td><td><input aria-label={`${row.name}核载人数`} type="number" value={row.capacity} onChange={(event) => patch(row.id, { capacity: Number(event.target.value) })} /></td>{(['low', 'peak', 'superPeak'] as const).map((season) => <td key={season}><input aria-label={`${row.name}${season}价格`} type="number" min="0" value={row.prices[season]} onChange={(event) => patchPrice(row, season, event.target.value)} /></td>)}<td><RowActions row={row} onSave={() => save(row)} onDisable={() => disable(row)} />{errors[`vehicle:${row.id}`] && <span className="row-error" role="alert">{errors[`vehicle:${row.id}`]}</span>}</td></tr>)}</tbody></table></div></>;
}

function CostTemplateEditor({ rows, errors, onRows, onError, onSave, onDisable }: EditorProps<CostTemplateRecord>) {
  const patch = (id: string, change: Partial<CostTemplateRecord>) => onRows(rows.map((row) => row.id === id ? { ...row, ...change } : row));
  const save = async (row: CostTemplateRecord) => {
    const key = `cost:${row.id}`;
    const message = row.name.trim() ? undefined : '请输入成本项目名称';
    onError(key, message);
    if (!message) await runAction(key, '保存', onError, () => onSave(row));
  };
  const disable = async (row: CostTemplateRecord) => runAction(`cost:${row.id}`, '停用', onError, () => onDisable(row));
  const add = () => onRows([...rows, { id: `cost-${Date.now()}`, name: '新成本项目', category: '', note: '', defaultRule: 'fixed', enabled: true }]);
  return <><EditorHeader title="成本项目" hint="分类和备注会随核价版本保存，预设计费方式仍可在每次核价时调整。" onAdd={add} addLabel="新增成本项目" /><div className="table-scroll"><table><thead><tr><th>项目名称</th><th>分类</th><th>备注</th><th>默认计费方式</th><th>操作</th></tr></thead><tbody>{rows.map((row) => <tr key={row.id}><td><input aria-label={`${row.name}成本项目名称`} value={row.name} onChange={(event) => patch(row.id, { name: event.target.value })} /></td><td><input aria-label={`${row.name}分类`} value={row.category ?? ''} onChange={(event) => patch(row.id, { category: event.target.value })} /></td><td><input aria-label={`${row.name}备注`} value={row.note ?? ''} onChange={(event) => patch(row.id, { note: event.target.value })} /></td><td><select aria-label={`${row.name}默认计费方式`} value={row.defaultRule} onChange={(event) => patch(row.id, { defaultRule: event.target.value as CostTemplateRecord['defaultRule'] })}><option value="fixed">固定费用</option><option value="perTraveler">按游客人数</option></select></td><td><RowActions row={row} onSave={() => save(row)} onDisable={() => disable(row)} />{errors[`cost:${row.id}`] && <span className="row-error" role="alert">{errors[`cost:${row.id}`]}</span>}</td></tr>)}</tbody></table></div></>;
}

function PlatformEditor({ rows, errors, onRows, onError, onSave, onDisable }: EditorProps<PlatformRecord>) {
  const patch = (id: string, change: Partial<PlatformRecord>) => onRows(rows.map((row) => row.id === id ? { ...row, ...change } : row));
  const save = async (row: PlatformRecord) => {
    const key = `platform:${row.id}`;
    const message = !row.name.trim()
      ? '请输入平台名称'
      : !isValidPlatformFeeRate(row.feeRate)
        ? '平台费率不能超过99.99%'
        : undefined;
    onError(key, message);
    if (!message) await runAction(key, '保存', onError, () => onSave(row));
  };
  const disable = async (row: PlatformRecord) => runAction(`platform:${row.id}`, '停用', onError, () => onDisable(row));
  const add = () => onRows([...rows, { id: `platform-${Date.now()}`, name: '新平台', feeRate: 0, enabled: true }]);
  return <><EditorHeader title="平台费率" hint="输入百分比，例如18表示平台费率18%。" onAdd={add} addLabel="新增平台" /><div className="table-scroll"><table><thead><tr><th>平台名称</th><th>平台费率（%）</th><th>操作</th></tr></thead><tbody>{rows.map((row) => <tr key={row.id}><td><input aria-label={`${row.name}平台名称`} value={row.name} onChange={(event) => patch(row.id, { name: event.target.value })} /></td><td><input aria-label={`${row.name}平台费率（%）`} type="number" min="0" max={String(MAX_PLATFORM_FEE_RATE * 100)} value={formatPercent(row.feeRate)} onChange={(event) => patch(row.id, { feeRate: percentToRate(event.target.value) })} /></td><td><RowActions row={row} onSave={() => save(row)} onDisable={() => disable(row)} />{errors[`platform:${row.id}`] && <span className="row-error" role="alert">{errors[`platform:${row.id}`]}</span>}</td></tr>)}</tbody></table></div></>;
}

interface CurrencyEditorProps extends Omit<EditorProps<CurrencyRow>, 'onSave'> { onSave(row: CurrencyRecord): Promise<void> }

function CurrencyEditor({ rows, errors, onRows, onError, onSave, onDisable }: CurrencyEditorProps) {
  const patch = (clientKey: string, change: Partial<CurrencyRow>) => onRows(rows.map((row) => row.clientKey === clientKey ? { ...row, ...change } : row));
  const save = async (row: CurrencyRow) => {
    const key = `currency:${row.clientKey}`;
    const normalizedCode = normalizeCurrencyCode(row.code);
    const duplicate = rows.some((candidate) => candidate.clientKey !== row.clientKey && normalizeCurrencyCode(candidate.code) === normalizedCode);
    const message = !normalizedCode || !row.name.trim() || !row.symbol.trim() ? '请完整填写币种信息' : !/^[A-Z]{3,5}$/.test(normalizedCode) ? '币种代码请输入3到5位英文字母' : duplicate ? '币种代码已存在' : !Number.isFinite(row.cnyPerUnit) || row.cnyPerUnit <= 0 ? '汇率必须是大于0的数字' : undefined;
    onError(key, message);
    if (!message) await runAction(key, '保存', onError, async () => {
      await onSave({ code: normalizedCode, name: row.name.trim(), symbol: row.symbol.trim(), cnyPerUnit: row.cnyPerUnit, enabled: row.enabled });
      patch(row.clientKey, { code: normalizedCode, name: row.name.trim(), symbol: row.symbol.trim(), persisted: true });
    });
  };
  const disable = async (row: CurrencyRow) => runAction(`currency:${row.clientKey}`, '停用', onError, () => onDisable(row));
  const add = () => onRows([...rows, { clientKey: `new:${Date.now()}`, persisted: false, code: '', name: '新币种', symbol: '¤', cnyPerUnit: 1, enabled: true }]);
  return <><EditorHeader title="币种汇率" hint="汇率含义：1单位外币可兑换多少人民币。人民币是不可修改、不可停用的唯一基准币种。" onAdd={add} addLabel="新增币种" /><div className="table-scroll"><table><thead><tr><th>代码</th><th>币种名称</th><th>符号</th><th>人民币/单位</th><th>操作</th></tr></thead><tbody>{rows.map((row) => {
    const isCny = normalizeCurrencyCode(row.code) === CANONICAL_CNY.code;
    return <tr key={row.clientKey}><td><input aria-label={`${row.name}代码`} value={row.code} readOnly={row.persisted || isCny} onChange={(event) => patch(row.clientKey, { code: normalizeCurrencyCode(event.target.value) })} /></td><td><input aria-label={`${row.code || '新币种'}币种名称`} value={row.name} readOnly={isCny} onChange={(event) => patch(row.clientKey, { name: event.target.value })} /></td><td><input aria-label={`${row.name}符号`} value={row.symbol} readOnly={isCny} onChange={(event) => patch(row.clientKey, { symbol: event.target.value })} /></td><td><input aria-label={`${row.name}人民币汇率`} type="number" min="0.000001" step="any" value={row.cnyPerUnit} readOnly={isCny} onChange={(event) => patch(row.clientKey, { cnyPerUnit: Number(event.target.value) })} /></td><td>{isCny ? <span className="disabled-badge">基准币种</span> : <RowActions row={row} onSave={() => save(row)} onDisable={() => disable(row)} />}{errors[`currency:${row.clientKey}`] && <span className="row-error" role="alert">{errors[`currency:${row.clientKey}`]}</span>}</td></tr>;
  })}</tbody></table></div></>;
}

function EditorHeader({ title, hint, onAdd, addLabel }: { title: string; hint: string; onAdd(): void; addLabel: string }) {
  return <div className="section-heading"><div><h2>{title}</h2><p>{hint}</p></div><button type="button" className="primary-button" onClick={onAdd}>{addLabel}</button></div>;
}

function RowActions<T extends { enabled: boolean }>({ row, onSave, onDisable }: { row: T; onSave(): Promise<void>; onDisable(): Promise<void> }) {
  return <div className="row-actions"><button type="button" onClick={() => void onSave()}>保存</button>{row.enabled ? <button type="button" className="text-button danger" onClick={() => void onDisable()}>停用</button> : <span className="disabled-badge">已停用</span>}</div>;
}

async function runAction(key: string, label: '保存' | '停用', onError: (key: string, message?: string) => void, action: () => Promise<void>) {
  onError(key);
  try { await action(); } catch (error) { onError(key, `${label}失败：${error instanceof Error ? error.message : '请稍后重试'}`); }
}

function disableRow<T extends { enabled: boolean }>(rows: T[], id: string, key: keyof T = 'id' as keyof T): T[] {
  return rows.map((row) => row[key] === id ? { ...row, enabled: false } : row);
}

function formatPercent(rate: number): number {
  return Number.isFinite(rate) ? Number((rate * 100).toFixed(6)) : 0;
}

function percentToRate(value: string): number {
  return Number((Number(value) / 100).toFixed(6));
}

function mergeRows<T, K extends keyof T>(current: T[], loaded: T[], key: K): T[] {
  return [...current, ...loaded.filter((row) => !current.some((existing) => existing[key] === row[key]))];
}

function normalizeCurrencyRows(rows: CurrencyRecord[]): CurrencyRecord[] {
  const byCode = new Map<string, CurrencyRecord>();
  for (const row of rows) {
    const code = normalizeCurrencyCode(row.code);
    if (!code || byCode.has(code)) continue;
    byCode.set(code, code === CANONICAL_CNY.code ? { ...CANONICAL_CNY } : { ...row, code });
  }
  byCode.set(CANONICAL_CNY.code, { ...CANONICAL_CNY });
  return [...byCode.values()];
}
