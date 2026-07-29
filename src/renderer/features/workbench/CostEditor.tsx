import { useEffect, useState } from 'react';
import type { CostItem, SeasonalPrices } from '../../domain/pricing/types';

interface CostEditorProps {
  items: CostItem[];
  onChange(items: CostItem[]): void;
}

type SeasonKey = keyof SeasonalPrices;
type CostTextFields = Record<'quantity' | SeasonKey, string>;
type CostFieldErrors = Partial<Record<'name' | 'quantity' | SeasonKey, string>>;

const seasonFields: Array<{ key: SeasonKey; label: string }> = [
  { key: 'low', label: '淡季' },
  { key: 'peak', label: '旺季' },
  { key: 'superPeak', label: '超旺季' }
];

export function CostEditor({ items, onChange }: CostEditorProps) {
  const [texts, setTexts] = useState<Record<string, CostTextFields>>({});
  const [errors, setErrors] = useState<Record<string, CostFieldErrors>>({});

  useEffect(() => {
    setTexts((current) => {
      const next = { ...current };
      for (const item of items) {
        next[item.id] ??= toTextFields(item);
      }
      return next;
    });
  }, [items]);

  const patchItem = (id: string, change: Partial<CostItem>) => {
    onChange(items.map((item) => item.id === id ? { ...item, ...change } : item));
  };

  const setFieldError = (id: string, field: keyof CostFieldErrors, message?: string) => {
    setErrors((current) => ({
      ...current,
      [id]: { ...current[id], [field]: message }
    }));
  };

  const updateName = (item: CostItem, name: string) => {
    setFieldError(item.id, 'name', name.trim() ? undefined : '成本名称不能为空');
    patchItem(item.id, { name });
  };

  const updateQuantity = (item: CostItem, value: string) => {
    setTexts((current) => ({ ...current, [item.id]: { ...(current[item.id] ?? toTextFields(item)), quantity: value } }));
    const parsed = parseInteger(value);
    const message = parsed === null || parsed <= 0 ? '数量必须是大于0的整数' : undefined;
    setFieldError(item.id, 'quantity', message);
    patchItem(item.id, { quantity: parsed ?? Number.NaN });
  };

  const updatePrice = (item: CostItem, season: SeasonKey, value: string) => {
    setTexts((current) => ({ ...current, [item.id]: { ...(current[item.id] ?? toTextFields(item)), [season]: value } }));
    const parsed = parseFinite(value);
    const label = seasonFields.find((field) => field.key === season)?.label ?? '';
    const message = parsed === null || parsed < 0 ? `${label}单价必须是大于或等于0的数字` : undefined;
    setFieldError(item.id, season, message);
    patchItem(item.id, { prices: { ...item.prices, [season]: parsed ?? Number.NaN } });
  };

  const addItem = () => {
    const id = `cost-${Date.now()}-${items.length}`;
    onChange([...items, { id, name: '新成本项目', category: '', note: '', billingRule: 'fixed', quantity: 1, prices: { low: 0, peak: 0, superPeak: 0 } }]);
  };

  const removeItem = (item: CostItem) => {
    setTexts((current) => {
      const next = { ...current };
      delete next[item.id];
      return next;
    });
    setErrors((current) => {
      const next = { ...current };
      delete next[item.id];
      return next;
    });
    onChange(items.filter(({ id }) => id !== item.id));
  };

  return (
    <div className="cost-editor">
      <div className="section-heading">
        <div><h2 id="cost-editor-stage-title">成本项目</h2><p>三季价格分别维护，计费方式决定费用是否随人数变化。</p></div>
        <button type="button" className="secondary-button" onClick={addItem}>新增成本项目</button>
      </div>
      <div className="table-scroll cost-table-scroll" role="region" aria-label="成本项目明细" tabIndex={0}>
        <table className="cost-table" aria-label="成本项目明细表">
          <thead><tr><th>成本项目</th><th>分类</th><th>备注</th><th>计费方式</th><th>数量</th><th>淡季单价</th><th>旺季单价</th><th>超旺季单价</th><th>操作</th></tr></thead>
          <tbody>
            {items.length === 0 && <tr><td colSpan={9} className="empty-cell">还没有成本项目，请先新增。</td></tr>}
            {items.map((item) => {
              const text = texts[item.id] ?? toTextFields(item);
              const itemErrors = errors[item.id] ?? {};
              return (
                <tr key={item.id}>
                  <td>{item.id === 'vehicle-cost'
                    ? <input
                        aria-label="车辆费用名称（只读）"
                        className="cost-name-readonly"
                        value={item.name}
                        readOnly
                        tabIndex={-1}
                      />
                    : <><input aria-label={item.name ? `${item.name}名称` : '成本项目名称'} value={item.name} onChange={(event) => updateName(item, event.target.value)} />{itemErrors.name && <span className="row-error" role="alert">{itemErrors.name}</span>}</>}</td>
                  <td><input aria-label={`${item.name || '成本项目'}分类`} value={item.category ?? ''} onChange={(event) => patchItem(item.id, { category: event.target.value })} /></td>
                  <td><input aria-label={`${item.name || '成本项目'}备注`} value={item.note ?? ''} onChange={(event) => patchItem(item.id, { note: event.target.value })} /></td>
                  <td><select aria-label={`${item.name}计费方式`} value={item.billingRule} onChange={(event) => patchItem(item.id, { billingRule: event.target.value as CostItem['billingRule'] })}><option value="fixed">固定费用</option><option value="perTraveler">按游客人数</option></select></td>
                  <td><input aria-label={`${item.name}数量`} inputMode="numeric" value={text.quantity} onChange={(event) => updateQuantity(item, event.target.value)} />{itemErrors.quantity && <span className="row-error" role="alert">{itemErrors.quantity}</span>}</td>
                  {seasonFields.map(({ key, label }) => <td key={key}><input aria-label={`${item.name}${label}单价`} inputMode="decimal" value={text[key]} onChange={(event) => updatePrice(item, key, event.target.value)} />{itemErrors[key] && <span className="row-error" role="alert">{itemErrors[key]}</span>}</td>)}
                  <td><button className="text-button danger" type="button" aria-label={`移除 ${item.name || '成本项目'}`} onClick={() => removeItem(item)}>移除</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function toTextFields(item: CostItem): CostTextFields {
  return { quantity: String(item.quantity), low: String(item.prices.low), peak: String(item.prices.peak), superPeak: String(item.prices.superPeak) };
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
