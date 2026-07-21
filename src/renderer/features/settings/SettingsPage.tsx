import { useEffect, useState } from 'react';
import { masterDataRepository } from '../../db/masterDataRepository';
import type { CostTemplateRecord, CurrencyRecord, PlatformRecord, VehicleRecord } from '../../db/database';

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
  const [currencies, setCurrencies] = useState<CurrencyRecord[]>([]);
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
        setVehicles(vehicleRows);
        setCosts(costRows);
        setPlatforms(platformRows);
        setCurrencies(currencyRows);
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
      <div className="settings-tabs" role="tablist" aria-label="基础资料分类">
        {tabs.map((tab) => <button key={tab.id} type="button" role="tab" aria-selected={activeTab === tab.id} onClick={() => { setActiveTab(tab.id); setNotice(''); }}>{tab.label}</button>)}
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
            onDisable={async (row) => { await repository.disableCurrency(row.code); setCurrencies((current) => disableRow(current, row.code, 'code')); }} />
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
    if (!message) await runSave(key, onError, () => onSave(row));
  };
  const add = () => onRows([...rows, { id: `vehicle-${Date.now()}`, name: '新车型', capacity: 22, prices: { low: 0, peak: 0, superPeak: 0 }, enabled: true }]);
  return <><EditorHeader title="车型" hint="核载人数会自动预留2个司导座位。" onAdd={add} addLabel="新增车型" /><div className="table-scroll"><table><thead><tr><th>车型名称</th><th>核载人数</th><th>淡季包车价</th><th>旺季包车价</th><th>超旺季包车价</th><th>操作</th></tr></thead><tbody>{rows.map((row) => <tr key={row.id}><td><input aria-label={`${row.name}车型名称`} value={row.name} onChange={(event) => patch(row.id, { name: event.target.value })} /></td><td><input aria-label={`${row.name}核载人数`} type="number" value={row.capacity} onChange={(event) => patch(row.id, { capacity: Number(event.target.value) })} /></td>{(['low', 'peak', 'superPeak'] as const).map((season) => <td key={season}><input aria-label={`${row.name}${season}价格`} type="number" min="0" value={row.prices[season]} onChange={(event) => patchPrice(row, season, event.target.value)} /></td>)}<td><RowActions row={row} onSave={() => save(row)} onDisable={() => onDisable(row)} />{errors[`vehicle:${row.id}`] && <span className="row-error" role="alert">{errors[`vehicle:${row.id}`]}</span>}</td></tr>)}</tbody></table></div></>;
}

function CostTemplateEditor({ rows, errors, onRows, onError, onSave, onDisable }: EditorProps<CostTemplateRecord>) {
  const patch = (id: string, change: Partial<CostTemplateRecord>) => onRows(rows.map((row) => row.id === id ? { ...row, ...change } : row));
  const save = async (row: CostTemplateRecord) => {
    const key = `cost:${row.id}`;
    const message = row.name.trim() ? undefined : '请输入成本项目名称';
    onError(key, message);
    if (!message) await runSave(key, onError, () => onSave(row));
  };
  const add = () => onRows([...rows, { id: `cost-${Date.now()}`, name: '新成本项目', defaultRule: 'fixed', enabled: true }]);
  return <><EditorHeader title="成本项目" hint="预设计费方式可在每次核价时继续调整。" onAdd={add} addLabel="新增成本项目" /><div className="table-scroll"><table><thead><tr><th>项目名称</th><th>默认计费方式</th><th>操作</th></tr></thead><tbody>{rows.map((row) => <tr key={row.id}><td><input aria-label={`${row.name}成本项目名称`} value={row.name} onChange={(event) => patch(row.id, { name: event.target.value })} /></td><td><select aria-label={`${row.name}默认计费方式`} value={row.defaultRule} onChange={(event) => patch(row.id, { defaultRule: event.target.value as CostTemplateRecord['defaultRule'] })}><option value="fixed">固定费用</option><option value="perTraveler">按游客人数</option></select></td><td><RowActions row={row} onSave={() => save(row)} onDisable={() => onDisable(row)} />{errors[`cost:${row.id}`] && <span className="row-error" role="alert">{errors[`cost:${row.id}`]}</span>}</td></tr>)}</tbody></table></div></>;
}

function PlatformEditor({ rows, errors, onRows, onError, onSave, onDisable }: EditorProps<PlatformRecord>) {
  const patch = (id: string, change: Partial<PlatformRecord>) => onRows(rows.map((row) => row.id === id ? { ...row, ...change } : row));
  const save = async (row: PlatformRecord) => {
    const key = `platform:${row.id}`;
    const message = !row.name.trim() ? '请输入平台名称' : !Number.isFinite(row.feeRate) || row.feeRate < 0 ? '平台费率不能小于0' : row.feeRate >= 1 ? '平台费率必须小于100%' : undefined;
    onError(key, message);
    if (!message) await runSave(key, onError, () => onSave(row));
  };
  const add = () => onRows([...rows, { id: `platform-${Date.now()}`, name: '新平台', feeRate: 0, enabled: true }]);
  return <><EditorHeader title="平台费率" hint="输入百分比，例如18表示平台费率18%。" onAdd={add} addLabel="新增平台" /><div className="table-scroll"><table><thead><tr><th>平台名称</th><th>平台费率（%）</th><th>操作</th></tr></thead><tbody>{rows.map((row) => <tr key={row.id}><td><input aria-label={`${row.name}平台名称`} value={row.name} onChange={(event) => patch(row.id, { name: event.target.value })} /></td><td><input aria-label={`${row.name}平台费率（%）`} type="number" min="0" max="99.99" value={formatPercent(row.feeRate)} onChange={(event) => patch(row.id, { feeRate: Number(event.target.value) / 100 })} /></td><td><RowActions row={row} onSave={() => save(row)} onDisable={() => onDisable(row)} />{errors[`platform:${row.id}`] && <span className="row-error" role="alert">{errors[`platform:${row.id}`]}</span>}</td></tr>)}</tbody></table></div></>;
}

function CurrencyEditor({ rows, errors, onRows, onError, onSave, onDisable }: EditorProps<CurrencyRecord>) {
  const patch = (code: string, change: Partial<CurrencyRecord>) => onRows(rows.map((row) => row.code === code ? { ...row, ...change } : row));
  const save = async (row: CurrencyRecord) => {
    const key = `currency:${row.code}`;
    const message = !row.code.trim() || !row.name.trim() || !row.symbol.trim() ? '请完整填写币种信息' : !Number.isFinite(row.cnyPerUnit) || row.cnyPerUnit <= 0 ? '汇率必须是大于0的数字' : undefined;
    onError(key, message);
    if (!message) await runSave(key, onError, () => onSave(row));
  };
  const add = () => onRows([...rows, { code: `NEW${Date.now()}`, name: '新币种', symbol: '¤', cnyPerUnit: 1, enabled: true }]);
  return <><EditorHeader title="币种汇率" hint="汇率含义：1单位外币可兑换多少人民币。" onAdd={add} addLabel="新增币种" /><div className="table-scroll"><table><thead><tr><th>代码</th><th>币种名称</th><th>符号</th><th>人民币/单位</th><th>操作</th></tr></thead><tbody>{rows.map((row) => <tr key={row.code}><td><input aria-label={`${row.name}代码`} value={row.code} readOnly /></td><td><input aria-label={`${row.code}币种名称`} value={row.name} onChange={(event) => patch(row.code, { name: event.target.value })} /></td><td><input aria-label={`${row.name}符号`} value={row.symbol} onChange={(event) => patch(row.code, { symbol: event.target.value })} /></td><td><input aria-label={`${row.name}人民币汇率`} type="number" min="0.000001" step="any" value={row.cnyPerUnit} onChange={(event) => patch(row.code, { cnyPerUnit: Number(event.target.value) })} /></td><td><RowActions row={row} onSave={() => save(row)} onDisable={() => onDisable(row)} />{errors[`currency:${row.code}`] && <span className="row-error" role="alert">{errors[`currency:${row.code}`]}</span>}</td></tr>)}</tbody></table></div></>;
}

function EditorHeader({ title, hint, onAdd, addLabel }: { title: string; hint: string; onAdd(): void; addLabel: string }) {
  return <div className="section-heading"><div><h2>{title}</h2><p>{hint}</p></div><button type="button" className="primary-button" onClick={onAdd}>{addLabel}</button></div>;
}

function RowActions<T extends { enabled: boolean }>({ row, onSave, onDisable }: { row: T; onSave(): void; onDisable(): void }) {
  return <div className="row-actions"><button type="button" onClick={onSave}>保存</button>{row.enabled ? <button type="button" className="text-button danger" onClick={onDisable}>停用</button> : <span className="disabled-badge">已停用</span>}</div>;
}

async function runSave(key: string, onError: (key: string, message?: string) => void, save: () => Promise<void>) {
  try { await save(); } catch (error) { onError(key, error instanceof Error ? error.message : '保存失败，请检查输入'); }
}

function disableRow<T extends { enabled: boolean }>(rows: T[], id: string, key: keyof T = 'id' as keyof T): T[] {
  return rows.map((row) => row[key] === id ? { ...row, enabled: false } : row);
}

function formatPercent(rate: number): number {
  return Number.isFinite(rate) ? Number((rate * 100).toFixed(6)) : 0;
}
