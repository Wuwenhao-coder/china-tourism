import type { CostItem, SeasonalPrices } from '../../domain/pricing/types';

interface CostEditorProps {
  items: CostItem[];
  onChange(items: CostItem[]): void;
}

const seasonFields: Array<{ key: keyof SeasonalPrices; label: string }> = [
  { key: 'low', label: '淡季' },
  { key: 'peak', label: '旺季' },
  { key: 'superPeak', label: '超旺季' }
];

export function CostEditor({ items, onChange }: CostEditorProps) {
  const patchItem = (id: string, patch: Partial<CostItem>) => {
    onChange(items.map((item) => item.id === id ? { ...item, ...patch } : item));
  };

  const patchPrice = (item: CostItem, season: keyof SeasonalPrices, value: string) => {
    const price = Number(value);
    patchItem(item.id, {
      prices: { ...item.prices, [season]: Number.isFinite(price) ? price : 0 }
    });
  };

  const addItem = () => {
    const id = `cost-${Date.now()}-${items.length}`;
    onChange([
      ...items,
      { id, name: '新成本项目', billingRule: 'fixed', quantity: 1, prices: { low: 0, peak: 0, superPeak: 0 } }
    ]);
  };

  return (
    <div className="cost-editor">
      <div className="section-heading">
        <div>
          <h2>成本项目</h2>
          <p>三季价格分别维护，计费方式决定费用是否随人数变化。</p>
        </div>
        <button type="button" className="secondary-button" onClick={addItem}>新增成本项目</button>
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr><th>成本项目</th><th>计费方式</th><th>数量</th><th>淡季单价</th><th>旺季单价</th><th>超旺季单价</th></tr>
          </thead>
          <tbody>
            {items.length === 0 && <tr><td colSpan={6} className="empty-cell">还没有成本项目，请先新增。</td></tr>}
            {items.map((item) => (
              <tr key={item.id}>
                <td>
                  {item.id === 'vehicle-cost' ? <span>{item.name}</span> : (
                    <input aria-label={`${item.name}名称`} value={item.name} onChange={(event) => patchItem(item.id, { name: event.target.value })} />
                  )}
                </td>
                <td>
                  <select aria-label={`${item.name}计费方式`} value={item.billingRule} onChange={(event) => patchItem(item.id, { billingRule: event.target.value as CostItem['billingRule'] })}>
                    <option value="fixed">固定费用</option>
                    <option value="perTraveler">按游客人数</option>
                  </select>
                </td>
                <td><input aria-label={`${item.name}数量`} type="number" min="1" value={item.quantity} onChange={(event) => patchItem(item.id, { quantity: Number(event.target.value) })} /></td>
                {seasonFields.map(({ key, label }) => (
                  <td key={key}><input aria-label={`${item.name}${label}单价`} type="number" min="0" value={item.prices[key]} onChange={(event) => patchPrice(item, key, event.target.value)} /></td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

