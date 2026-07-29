# Tour Pricing Workbench V2 Layout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:executing-plans` to implement this plan task by task. Use `superpowers:test-driven-development` for every production-code change and `superpowers:verification-before-completion` before reporting completion.

**Goal:** Recompose the pricing workbench into two continuous work stages so itinerary/capacity and the full-width cost editor form stage one, while season, pricing controls, channel quotes, profit overview, and tier results remain visible together in stage two.

**Architecture:** Keep `WorkbenchPage` as the only state and repository orchestration boundary. Extract presentational panels that receive values, errors, and callbacks; do not move pricing calculations or persistence into UI components. Preserve the existing product-detail result tables by adding backward-compatible props and shared quote-display helpers instead of replacing their behavior.

**Tech Stack:** React 19, TypeScript, Vite, Vitest, Testing Library, Playwright Electron, CSS, Electron Builder.

## Global Constraints

- Work in `E:\codex项目\入境游\.worktrees\tour-pricing-implementation` on branch `agent/tour-pricing-implementation`.
- Treat `docs/superpowers/specs/2026-07-29-tour-pricing-workbench-v2-layout-design.md` as the source of truth for layout, copy, typography, responsive behavior, and acceptance.
- Preserve pricing formulas, internal precision, currency conversions, platform-fee logic, vehicle snapshots, capacity limits, draft persistence, and database schemas.
- Preserve `ProductDetailPage` behavior: its `TierResultsTable` continues to show the trend, and its `PlatformCurrencyTable` continues to render a table.
- Keep CNY first, even when the CNY master record is missing, disabled, or misconfigured.
- Keep invalid-input behavior: the visible draft value is retained, results become unavailable, errors stay beside their controls, and `NaN` is never rendered.
- Keep the workbench as one document with two vertically consecutive stages; do not add a wizard, modal, or route change.
- Keep all visible workbench text at 12px or larger. Body and table text should normally be 13–15px.
- Keep primary controls at least 44px high and buttons at least 40px high; major actions remain 44–48px high.
- Keep currency colors supplementary: every quote displays its currency code and value.
- Do not bump `package.json` version. “V2” identifies this layout revision; release versioning requires a separate decision.
- Do not push to GitHub. Commit locally after each task.
- Use `npm.cmd` and `npx.cmd` on Windows.
- Before editing a file, inspect current uncommitted changes and preserve unrelated user work.
- After every production change, run the narrow failing test first, then the related component suite.
- Final acceptance must separate source/Electron test results from the known unsigned-package Code Integrity 3077/3033 policy blocker.

---

## Task 1: Extract the compact itinerary and capacity panel

**Files:**

- Create: `src/renderer/features/workbench/ItineraryCapacityPanel.tsx`
- Create: `tests/component/ItineraryCapacityPanel.test.tsx`
- Modify: `src/renderer/features/workbench/WorkbenchPage.tsx`
- Modify: `tests/component/WorkbenchPage.test.tsx`

**Consumes:**

- `VehicleRecord[]`
- selected vehicle id
- visible capacity and maximum-sellable text
- current benchmark and benchmark options
- current validation messages
- change callbacks owned by `WorkbenchPage`

**Produces:**

- the compact “行程与人数” panel
- the inline reservation rule
- the visible capacity relation
- no new business state

### Step 1: Write the focused component tests

Create `tests/component/ItineraryCapacityPanel.test.tsx` with tests for the approved copy and structure:

```tsx
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { vi } from 'vitest';
import { ItineraryCapacityPanel } from '../../src/renderer/features/workbench/ItineraryCapacityPanel';

const baseProps = {
  vehicles: [{ id: 'bus-45', name: '45座旅游巴士', capacity: 45, prices: { low: 3200, peak: 3800, superPeak: 4500 }, enabled: true }],
  selectedVehicleId: 'bus-45',
  capacityText: '45',
  maxSellableText: '43',
  maxSellable: 43,
  benchmarkPax: 20,
  benchmarkOptions: [1, 20, 43],
  capacityError: null,
  maxSellableError: null,
  onVehicleChange: vi.fn(),
  onCapacityChange: vi.fn(),
  onMaxSellableChange: vi.fn(),
  onBenchmarkChange: vi.fn()
};

it('shows the reservation rule and capacity relation without a calculation-range summary', () => {
  render(<ItineraryCapacityPanel {...baseProps} />);

  expect(screen.getByText('默认预留：司机1座＋导游1座')).toBeVisible();
  expect(screen.getByText('45 核载')).toBeVisible();
  expect(screen.getByText('2 预留座位')).toBeVisible();
  expect(screen.getByText('43 最大可售')).toBeVisible();
  expect(screen.getByText('上限 43')).toBeVisible();
  expect(screen.queryByText(/本方案计算范围|计算范围：/)).not.toBeInTheDocument();
});

it('forwards visible field edits to the workbench callbacks', () => {
  const onMaxSellableChange = vi.fn();
  render(<ItineraryCapacityPanel {...baseProps} onMaxSellableChange={onMaxSellableChange} />);

  fireEvent.change(screen.getByLabelText('最大可售人数'), { target: { value: '40' } });
  expect(onMaxSellableChange).toHaveBeenCalledWith('40');
});

it('uses an unavailable relation when capacity data is invalid', () => {
  render(<ItineraryCapacityPanel {...baseProps} capacityText="" capacityError="核载人数必须是大于2的整数" />);

  expect(screen.getByText('容量关系暂不可用')).toBeVisible();
  expect(screen.getByRole('alert')).toHaveTextContent('核载人数必须是大于2的整数');
});
```

### Step 2: Run the test and confirm the missing component failure

Run:

```powershell
npx.cmd vitest run tests/component/ItineraryCapacityPanel.test.tsx
```

Expected: FAIL because `ItineraryCapacityPanel.tsx` does not exist.

### Step 3: Implement the presentational panel

Create `ItineraryCapacityPanel.tsx` with this public interface:

```tsx
import type { VehicleRecord } from '../../db/database';

interface ItineraryCapacityPanelProps {
  vehicles: VehicleRecord[];
  selectedVehicleId: string;
  capacityText: string;
  maxSellableText: string;
  maxSellable: number;
  benchmarkPax: number;
  benchmarkOptions: number[];
  capacityError: string | null;
  maxSellableError: string | null;
  onVehicleChange(id: string): void;
  onCapacityChange(value: string): void;
  onMaxSellableChange(value: string): void;
  onBenchmarkChange(pax: number): void;
}

export function ItineraryCapacityPanel(props: ItineraryCapacityPanelProps) {
  const relationAvailable = !props.capacityError && !props.maxSellableError;

  return (
    <section className="card form-section itinerary-panel" aria-labelledby="itinerary-title">
      <div className="section-heading itinerary-heading">
        <div>
          <h2 id="itinerary-title">行程与人数</h2>
          <p>车型决定安全容量，系统默认预留司机与导游座位。</p>
        </div>
        <span className="reservation-badge">默认预留：司机1座＋导游1座</span>
      </div>
      <div className="itinerary-control-grid">
        <label className="itinerary-field is-vehicle">
          选择车型
          <select aria-label="选择车型" value={props.selectedVehicleId} onChange={(event) => props.onVehicleChange(event.target.value)}>
            <option value="">手动输入</option>
            {props.vehicles.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.name}</option>)}
          </select>
        </label>
        <label className="itinerary-field is-capacity">
          车型核载人数
          <span className="input-with-unit">
            <input aria-label="车型核载人数" inputMode="numeric" value={props.capacityText} onChange={(event) => props.onCapacityChange(event.target.value)} />
            <span>人</span>
          </span>
          {props.capacityError && <span className="field-error" role="alert">{props.capacityError}</span>}
        </label>
        <label className="itinerary-field is-sellable">
          <span className="field-label-row"><span>最大可售人数</span><span className="field-limit">上限 {props.maxSellable}</span></span>
          <span className="input-with-unit">
            <input aria-label="最大可售人数" inputMode="numeric" value={props.maxSellableText} onChange={(event) => props.onMaxSellableChange(event.target.value)} />
            <span>人</span>
          </span>
          {props.maxSellableError && <span className="field-error" role="alert">{props.maxSellableError}</span>}
        </label>
        <label className="itinerary-field is-benchmark">
          定价基准人数
          <select aria-label="定价基准人数" value={props.benchmarkPax} onChange={(event) => props.onBenchmarkChange(Number(event.target.value))}>
            {props.benchmarkOptions.map((pax) => <option key={pax} value={pax}>{pax}人</option>)}
          </select>
        </label>
      </div>
      <div className="capacity-relation" aria-live="polite">
        {relationAvailable ? (
          <>
            <strong>{props.capacityText} 核载</strong>
            <span aria-hidden="true">−</span>
            <strong>2 预留座位</strong>
            <span aria-hidden="true">=</span>
            <strong>{props.maxSellableText} 最大可售</strong>
          </>
        ) : <span>容量关系暂不可用</span>}
      </div>
    </section>
  );
}
```

Implement all four controls in the component, retaining these accessible names exactly:

- `选择车型`
- `车型核载人数`
- `最大可售人数`
- `定价基准人数`

Place `上限 ${maxSellable}` inside the maximum-sellable field group. Render field errors beside their existing fields with `role="alert"`.

### Step 4: Run the focused component test

Run:

```powershell
npx.cmd vitest run tests/component/ItineraryCapacityPanel.test.tsx
```

Expected: PASS.

### Step 5: Replace the inline workbench markup

In `WorkbenchPage.tsx`:

- import `ItineraryCapacityPanel`;
- replace only the existing “行程与人数” JSX block;
- pass the existing local state and handlers;
- keep `selectVehicle`, `updateCapacity`, `updateMax`, benchmark clamping, package tier caps, and vehicle-override calculations unchanged.

Use:

```tsx
<ItineraryCapacityPanel
  vehicles={vehicles}
  selectedVehicleId={selectedVehicleId}
  capacityText={capacityText}
  maxSellableText={maxSellableText}
  maxSellable={maxSellable}
  benchmarkPax={draft.benchmarkPax}
  benchmarkOptions={benchmarkOptions}
  capacityError={capacityError}
  maxSellableError={maxSellableError}
  onVehicleChange={selectVehicle}
  onCapacityChange={updateCapacity}
  onMaxSellableChange={updateMax}
  onBenchmarkChange={(benchmarkPax) => setDraft((current) => ({ ...current, benchmarkPax }))}
/>
```

Update `WorkbenchPage.test.tsx` assertions:

```tsx
expect(await screen.findByText('16 最大可售')).toBeVisible();
expect(screen.getByText('上限 16')).toBeVisible();
expect(screen.queryByText(/计算范围：/)).not.toBeInTheDocument();
```

For invalid capacity or maximum sellable, assert `容量关系暂不可用`. For the package cap, assert `上限 ${PLAN_PACKAGE_V1_LIMITS.maxTiersPerVersion}`.

### Step 6: Run the workbench regression tests

Run:

```powershell
npx.cmd vitest run tests/component/ItineraryCapacityPanel.test.tsx tests/component/WorkbenchPage.test.tsx
```

Expected: PASS; capacity rules and vehicle-cost replacement remain unchanged.

### Step 7: Commit

```powershell
git add src/renderer/features/workbench/ItineraryCapacityPanel.tsx src/renderer/features/workbench/WorkbenchPage.tsx tests/component/ItineraryCapacityPanel.test.tsx tests/component/WorkbenchPage.test.tsx
git commit -m "feat: compact itinerary capacity controls"
```

---

## Task 2: Make the cost editor fill the workbench content width

**Files:**

- Create: `tests/component/CostEditor.test.tsx`
- Modify: `src/renderer/features/workbench/CostEditor.tsx`
- Modify: `src/renderer/features/workbench/WorkbenchPage.tsx`
- Modify: `src/renderer/styles/app.css`

**Consumes:**

- existing `CostItem[]`
- existing `onChange(items)` callback

**Produces:**

- a named cost table wrapper for layout and tests
- full-width behavior in the workbench
- internal horizontal scroll only below the table’s readable minimum width

### Step 1: Add a structural regression test

Create `tests/component/CostEditor.test.tsx`:

```tsx
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { vi } from 'vitest';
import { CostEditor } from '../../src/renderer/features/workbench/CostEditor';

const vehicleCost = {
  id: 'vehicle-cost',
  name: '车辆费用',
  category: '车辆费',
  note: '45座包车',
  billingRule: 'fixed' as const,
  quantity: 1,
  prices: { low: 3200, peak: 3800, superPeak: 4500 }
};

it('renders the complete nine-column cost table in its own scroll region', () => {
  render(<CostEditor items={[vehicleCost]} onChange={vi.fn()} />);

  const region = screen.getByRole('region', { name: '成本项目明细' });
  expect(region).toHaveClass('cost-table-scroll');
  expect(screen.getAllByRole('columnheader')).toHaveLength(9);
  expect(screen.getByRole('table', { name: '成本项目明细表' })).toHaveClass('cost-table');
});

it('keeps existing editing behavior', () => {
  const onChange = vi.fn();
  render(<CostEditor items={[vehicleCost]} onChange={onChange} />);
  fireEvent.change(screen.getByLabelText('车辆费用旺季单价'), { target: { value: '4000' } });
  expect(onChange).toHaveBeenCalledWith([
    expect.objectContaining({ prices: expect.objectContaining({ peak: 4000 }) })
  ]);
});
```

### Step 2: Run the test and confirm the missing semantics

Run:

```powershell
npx.cmd vitest run tests/component/CostEditor.test.tsx
```

Expected: FAIL because the current wrapper has no named region and the table has no accessible name or workbench-specific class.

### Step 3: Add structural hooks without changing editing logic

Change the table wrapper in `CostEditor.tsx`:

```tsx
<div className="table-scroll cost-table-scroll" role="region" aria-label="成本项目明细" tabIndex={0}>
  <table className="cost-table" aria-label="成本项目明细表">
```

Do not change the columns, cost-row state, validation, add/remove actions, or seasonal input handling.

Wrap the editor in `WorkbenchPage.tsx`:

```tsx
<section className="card workbench-stage-card cost-stage-card" aria-labelledby="cost-editor-stage-title">
  {hasVehicleOverride && <p className="status-badge">本商品专用设置</p>}
  <CostEditor
    key={selectedVehicleId || 'manual'}
    items={draft.costs}
    onChange={(costs) => setDraft((current) => ({ ...current, costs }))}
  />
</section>
```

Use the existing `成本项目` heading as the region label target; do not duplicate a visible heading.

### Step 4: Add full-width workbench CSS

Add workbench-scoped rules to `app.css`:

```css
.workbench-page {
  width: 100%;
  max-width: none;
}

.workbench-stage {
  width: 100%;
}

.cost-stage-card,
.cost-editor,
.cost-table-scroll {
  width: 100%;
  min-width: 0;
}

.cost-table {
  width: 100%;
  min-width: 1180px;
  table-layout: fixed;
}

.cost-table-scroll {
  overflow-x: auto;
  scrollbar-gutter: stable;
}
```

Define explicit widths so the three price columns and action column stay compact, while name, category, and note receive the remaining width:

```css
.cost-table th:nth-child(1) { width: 13%; }
.cost-table th:nth-child(2) { width: 11%; }
.cost-table th:nth-child(3) { width: 15%; }
.cost-table th:nth-child(4) { width: 12%; }
.cost-table th:nth-child(5) { width: 7%; }
.cost-table th:nth-child(6),
.cost-table th:nth-child(7),
.cost-table th:nth-child(8) { width: 11%; }
.cost-table th:nth-child(9) { width: 9%; }
```

Keep every input usable at the 1180px table minimum.

### Step 5: Run focused and workbench tests

Run:

```powershell
npx.cmd vitest run tests/component/CostEditor.test.tsx tests/component/WorkbenchPage.test.tsx
```

Expected: PASS.

### Step 6: Commit

```powershell
git add src/renderer/features/workbench/CostEditor.tsx src/renderer/features/workbench/WorkbenchPage.tsx src/renderer/styles/app.css tests/component/CostEditor.test.tsx
git commit -m "fix: stretch workbench cost table"
```

---

## Task 3: Add channel quote cards with distinct currency tones

**Files:**

- Create: `src/renderer/features/results/quoteDisplay.ts`
- Create: `src/renderer/features/results/ChannelQuoteCards.tsx`
- Create: `tests/component/ChannelQuoteCards.test.tsx`
- Modify: `src/renderer/features/results/PlatformCurrencyTable.tsx`
- Verify unchanged: `tests/component/PlatformCurrencyTable.test.tsx`

**Consumes:**

- platform `QuoteRow[]`
- enabled `DisplayCurrency[]`

**Produces:**

- normalized currency ordering shared by table and cards
- deterministic tone classes for USD, JPY, KRW, and custom currencies
- vertically stretchable channel cards for the workbench

### Step 1: Write quote-card behavior tests

Create `tests/component/ChannelQuoteCards.test.tsx`:

```tsx
import { render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { ChannelQuoteCards } from '../../src/renderer/features/results/ChannelQuoteCards';

const rows = [
  { id: 'ctrip', name: '携程', feeRate: 0.18, prices: { CNY: 519.51, USD: 71.17, JPY: 10131, KRW: 98370 } },
  { id: 'trip', name: 'Trip.com', feeRate: 0.15, prices: { CNY: 501.18, USD: 68.65, JPY: 9773, KRW: 94898 } }
];

const currencies = [
  { code: 'USD', symbol: '$' },
  { code: 'JPY', symbol: 'JPY' },
  { code: 'KRW', symbol: 'KRW' }
];

it('shows channel price, fee, and every enabled currency code', () => {
  render(<ChannelQuoteCards rows={rows} currencies={currencies} />);

  const ctrip = screen.getByRole('article', { name: '携程渠道报价' });
  expect(within(ctrip).getByText('费率18.00%')).toBeVisible();
  expect(within(ctrip).getByText(/CNY/)).toBeVisible();
  expect(within(ctrip).getByText(/USD/)).toHaveClass('is-usd');
  expect(within(ctrip).getByText(/JPY/)).toHaveClass('is-jpy');
  expect(within(ctrip).getByText(/KRW/)).toHaveClass('is-krw');
});

it('uses a neutral tone for a custom currency and handles unavailable quotes', () => {
  render(
    <ChannelQuoteCards
      rows={[{ id: 'direct', name: '线下直销', feeRate: 0, prices: { CNY: 426, EUR: Number.NaN } }]}
      currencies={[{ code: 'EUR', symbol: '€' }]}
    />
  );

  expect(screen.getByText(/EUR 报价不可用/)).toHaveClass('is-neutral');
});

it('shows the existing empty state when no platform is enabled', () => {
  render(<ChannelQuoteCards rows={[]} currencies={currencies} />);
  expect(screen.getByRole('status')).toHaveTextContent('暂无启用的平台');
});
```

### Step 2: Run the new test and confirm the missing component failure

Run:

```powershell
npx.cmd vitest run tests/component/ChannelQuoteCards.test.tsx
```

Expected: FAIL because `ChannelQuoteCards.tsx` does not exist.

### Step 3: Extract shared quote normalization

Create `quoteDisplay.ts`:

```ts
export interface QuoteRow {
  id?: string;
  name: string;
  feeRate: number;
  prices: Record<string, number>;
}

export interface DisplayCurrency {
  code: string;
  symbol: string;
}

export type CurrencyTone = 'cny' | 'usd' | 'jpy' | 'krw' | 'neutral';

export const defaultCurrencies: DisplayCurrency[] = [
  { code: 'CNY', symbol: '¥' },
  { code: 'USD', symbol: '$' },
  { code: 'JPY', symbol: 'JPY' },
  { code: 'KRW', symbol: 'KRW' }
];

export function normalizeDisplayCurrencies(currencies: DisplayCurrency[]): DisplayCurrency[] {
  const normalized = currencies
    .map(({ code, symbol }) => ({ code: code.trim().toUpperCase(), symbol }))
    .filter(({ code }, index, all) => code && all.findIndex((item) => item.code === code) === index);
  return [{ code: 'CNY', symbol: '¥' }, ...normalized.filter(({ code }) => code !== 'CNY')];
}

export function currencyTone(code: string): CurrencyTone {
  const canonical = code.trim().toUpperCase();
  if (canonical === 'CNY' || canonical === 'USD' || canonical === 'JPY' || canonical === 'KRW') {
    return canonical.toLowerCase() as CurrencyTone;
  }
  return 'neutral';
}
```

Update `PlatformCurrencyTable.tsx` to import and re-export the shared interfaces:

```ts
import {
  defaultCurrencies,
  normalizeDisplayCurrencies,
  type DisplayCurrency,
  type QuoteRow
} from './quoteDisplay';

export type { DisplayCurrency, QuoteRow } from './quoteDisplay';
```

Replace its local ordering code with:

```ts
const enabledCurrencies = normalizeDisplayCurrencies(configuredCurrencies);
```

Preserve its current HTML table, empty state, formatting, and `codes` compatibility.

### Step 4: Implement the quote cards

Create `ChannelQuoteCards.tsx` with:

```tsx
import { formatQuote } from '../../domain/pricing/format';
import {
  currencyTone,
  normalizeDisplayCurrencies,
  type DisplayCurrency,
  type QuoteRow
} from './quoteDisplay';

interface ChannelQuoteCardsProps {
  rows: QuoteRow[];
  currencies: DisplayCurrency[];
}

export function ChannelQuoteCards({ rows, currencies }: ChannelQuoteCardsProps) {
  const enabledCurrencies = normalizeDisplayCurrencies(currencies);
  if (rows.length === 0) return <p className="result-empty" role="status">暂无启用的平台</p>;

  return (
    <div className="channel-quote-grid">
      {rows.map((row) => (
        <article className="channel-quote-card" aria-label={`${row.name}渠道报价`} key={row.id ?? row.name}>
          <header>
            <h3>{row.name}</h3>
            <span>{Number.isFinite(row.feeRate) ? `费率${(row.feeRate * 100).toFixed(2)}%` : '费率不可用'}</span>
          </header>
          <strong className="channel-cny-price">
            {Number.isFinite(row.prices.CNY) ? `CNY ${formatQuote(row.prices.CNY, 'CNY', '¥')}` : 'CNY 报价不可用'}
          </strong>
          <div className="channel-currency-list">
            {enabledCurrencies.filter(({ code }) => code !== 'CNY').map(({ code, symbol }) => {
              const value = row.prices[code];
              const text = Number.isFinite(value) ? `${code} ${formatQuote(value, code, symbol)}` : `${code} 报价不可用`;
              return <span className={`currency-chip is-${currencyTone(code)}`} key={code}>{text}</span>;
            })}
          </div>
        </article>
      ))}
    </div>
  );
}
```

### Step 5: Run quote tests and preserve table behavior

Run:

```powershell
npx.cmd vitest run tests/component/ChannelQuoteCards.test.tsx tests/component/PlatformCurrencyTable.test.tsx
```

Expected: PASS. Existing table tests confirm ProductDetailPage-compatible currency ordering and formatting.

### Step 6: Commit

```powershell
git add src/renderer/features/results/quoteDisplay.ts src/renderer/features/results/ChannelQuoteCards.tsx src/renderer/features/results/PlatformCurrencyTable.tsx tests/component/ChannelQuoteCards.test.tsx
git commit -m "feat: add channel quote cards"
```

---

## Task 4: Separate the profit trend and add the KPI overview

**Files:**

- Create: `src/renderer/features/results/ProfitTrend.tsx`
- Create: `src/renderer/features/results/ProfitOverview.tsx`
- Create: `tests/component/ProfitOverview.test.tsx`
- Modify: `src/renderer/features/results/TierResultsTable.tsx`
- Modify: `tests/component/TierResultsTable.test.tsx`
- Verify unchanged: `src/renderer/features/products/ProductDetailPage.tsx`

**Consumes:**

- `PricingResult`
- benchmark passenger count

**Produces:**

- reusable trend presentation
- first-break-even, benchmark-profit, capacity, and full-load-profit KPIs
- an opt-out prop allowing the workbench to place the trend beside the tier table

### Step 1: Write KPI and trend-placement tests

Create `tests/component/ProfitOverview.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { ProfitOverview } from '../../src/renderer/features/results/ProfitOverview';

const result = {
  maxSellable: 43,
  benchmarkUnitCost: 426,
  netUnitQuote: 532.5,
  breakEvenPax: 15,
  tiers: [
    { pax: 10, totalCost: 6442, unitCost: 644.2, netRevenue: 4260, profit: -2182, status: 'loss' as const },
    { pax: 15, totalCost: 6390, unitCost: 426, netRevenue: 6390, profit: 0, status: 'breakEven' as const },
    { pax: 20, totalCost: 7080, unitCost: 354, netRevenue: 8520, profit: 1440, status: 'profit' as const },
    { pax: 43, totalCost: 12356, unitCost: 287.35, netRevenue: 18318, profit: 5962, status: 'profit' as const }
  ],
  platforms: []
};

it('shows the four linked profit indicators and the trend', () => {
  render(<ProfitOverview result={result} benchmarkPax={20} />);

  expect(screen.getByText('15人')).toBeVisible();
  expect(screen.getByText('¥1,440')).toBeVisible();
  expect(screen.getByText('43人')).toBeVisible();
  expect(screen.getByText('¥5,962')).toBeVisible();
  expect(screen.getByRole('img', { name: /逐档盈亏趋势/ })).toBeVisible();
});

it('shows an unavailable benchmark profit without inventing a value', () => {
  render(<ProfitOverview result={{ ...result, tiers: result.tiers.filter(({ pax }) => pax !== 20) }} benchmarkPax={20} />);
  expect(screen.getByText('暂不可用')).toBeVisible();
});
```

Add to `TierResultsTable.test.tsx`:

```tsx
it('can hide the embedded trend when a parent workspace owns it', () => {
  render(<TierResultsTable result={result} benchmarkPax={10} showTrend={false} />);
  expect(screen.queryByRole('img', { name: /逐档盈亏趋势/ })).not.toBeInTheDocument();
  expect(screen.getByRole('table')).toBeVisible();
});
```

### Step 2: Run tests and confirm failures

Run:

```powershell
npx.cmd vitest run tests/component/ProfitOverview.test.tsx tests/component/TierResultsTable.test.tsx
```

Expected: FAIL because `ProfitOverview` and the `showTrend` prop do not exist.

### Step 3: Extract `ProfitTrend`

Move the current internal `ProfitTrend` function and `trendStatusLabels` constant from `TierResultsTable.tsx` into `ProfitTrend.tsx`.

Export this interface:

```tsx
interface ProfitTrendProps {
  result: PricingResult;
  benchmarkPax: number;
  label?: string;
}

export function ProfitTrend({ result, benchmarkPax, label }: ProfitTrendProps) {
  const accessibleLabel = label ?? (
    result.breakEvenPax === null ? '无保本点' : `保本点为${result.breakEvenPax}人`
  );
  const maxMagnitude = Math.max(1, ...result.tiers.map((tier) => Math.abs(tier.profit)));
  const statusLabels = { loss: '亏', breakEven: '保本', profit: '盈' } as const;

  return (
    <div className="profit-trend" role="img" aria-label={`逐档盈亏趋势，${accessibleLabel}，基准档为${benchmarkPax}人`}>
      {result.tiers.map((tier) => (
        <div className="profit-trend-item" key={tier.pax}>
          <span className="trend-pax">{tier.pax}人</span>
          <span className={`trend-track is-${tier.status === 'breakEven' ? 'break-even' : tier.status}`}>
            <span className="trend-bar" style={{ width: `${Math.max(4, Math.abs(tier.profit) / maxMagnitude * 100)}%` }} />
          </span>
          <span className="trend-value">
            {statusLabels[tier.status]} {formatTierCny(Math.abs(tier.profit))}
            {tier.pax === result.breakEvenPax ? ' · 保本点' : ''}
            {tier.pax === benchmarkPax ? ' · 基准档' : ''}
          </span>
        </div>
      ))}
    </div>
  );
}
```

Do not change profit-bar calculations or integer CNY formatting.

### Step 4: Add `ProfitOverview`

Implement:

```tsx
import type { PricingResult } from '../../domain/pricing/calculator';
import { formatTierCny } from '../../domain/pricing/format';
import { ProfitTrend } from './ProfitTrend';

export function ProfitOverview({ result, benchmarkPax }: { result: PricingResult; benchmarkPax: number }) {
  const benchmark = result.tiers.find(({ pax }) => pax === benchmarkPax);
  const fullLoad = result.tiers.find(({ pax }) => pax === result.maxSellable);
  const metrics = [
    ['首次保本', result.breakEvenPax === null ? '无法保本' : `${result.breakEvenPax}人`],
    ['基准档利润', benchmark ? formatTierCny(benchmark.profit) : '暂不可用'],
    ['满载人数', `${result.maxSellable}人`],
    ['满载利润', fullLoad ? formatTierCny(fullLoad.profit) : '暂不可用']
  ];

  return (
    <section className="profit-overview" aria-labelledby="profit-overview-title">
      <div className="section-heading">
        <h3 id="profit-overview-title">关键盈亏与趋势</h3>
        <span>{`基准档${benchmarkPax}人`}</span>
      </div>
      <dl className="profit-metrics">
        {metrics.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      <ProfitTrend result={result} benchmarkPax={benchmarkPax} />
    </section>
  );
}
```

### Step 5: Add backward-compatible table behavior

Change `TierResultsTableProps`:

```tsx
interface TierResultsTableProps {
  result: PricingResult;
  benchmarkPax: number;
  showTrend?: boolean;
}

export function TierResultsTable({ result, benchmarkPax, showTrend = true }: TierResultsTableProps) {
```

Render the extracted trend only when `showTrend` is true:

```tsx
{showTrend && <ProfitTrend result={result} benchmarkPax={benchmarkPax} label={breakEvenLabel} />}
```

Keep the default true so `ProductDetailPage.tsx` requires no change.

### Step 6: Run the result component suite

Run:

```powershell
npx.cmd vitest run tests/component/ProfitOverview.test.tsx tests/component/TierResultsTable.test.tsx tests/component/ProductDetailPage.test.tsx
```

Expected: PASS; product detail still displays its embedded trend.

### Step 7: Commit

```powershell
git add src/renderer/features/results/ProfitTrend.tsx src/renderer/features/results/ProfitOverview.tsx src/renderer/features/results/TierResultsTable.tsx tests/component/ProfitOverview.test.tsx tests/component/TierResultsTable.test.tsx
git commit -m "feat: add profit overview panel"
```

---

## Task 5: Compose the second-screen pricing results workspace

**Files:**

- Create: `src/renderer/features/workbench/PricingControlPanel.tsx`
- Create: `src/renderer/features/workbench/PricingResultsWorkspace.tsx`
- Create: `tests/component/PricingResultsWorkspace.test.tsx`
- Modify: `src/renderer/features/workbench/WorkbenchPage.tsx`
- Modify: `tests/component/WorkbenchPage.test.tsx`
- Modify: `src/renderer/styles/app.css`

**Consumes:**

- season and season-result view
- pricing mode values and validation
- platform-result view and selected platform
- `PricingResult | null`
- current `PricingDraft`
- prepared `QuoteRow[]`
- existing change callbacks

**Produces:**

- one “报价联动中心” framework
- season selection merged into the framework header
- pricing controls on the left and channel quote cards on the right
- profit overview on the lower left and tier/season results on the lower right

### Step 1: Write integration tests for the new framework

Create `tests/component/PricingResultsWorkspace.test.tsx` with a minimal valid result and callbacks:

```tsx
it('keeps pricing controls and channel quotes in the same top row', () => {
  render(<PricingResultsWorkspace {...baseProps} />);

  const workspace = screen.getByRole('region', { name: '报价联动中心' });
  const topRow = within(workspace).getByTestId('pricing-channel-row');
  expect(within(topRow).getByRole('heading', { name: '定价方式' })).toBeVisible();
  expect(within(topRow).getByRole('heading', { name: '不同渠道对应卖价' })).toBeVisible();
  expect(within(topRow).getByRole('article', { name: '携程渠道报价' })).toBeVisible();
});

it('switches season and result views through explicit pressed buttons', () => {
  const onSeasonChange = vi.fn();
  const onSeasonResultViewChange = vi.fn();
  render(
    <PricingResultsWorkspace
      {...baseProps}
      onSeasonChange={onSeasonChange}
      onSeasonResultViewChange={onSeasonResultViewChange}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: '超旺季' }));
  fireEvent.click(screen.getByRole('button', { name: '三季对比' }));
  expect(onSeasonChange).toHaveBeenCalledWith('superPeak');
  expect(onSeasonResultViewChange).toHaveBeenCalledWith('comparison');
});

it('places the profit overview beside the tier results without a duplicate trend', () => {
  render(<PricingResultsWorkspace {...baseProps} />);
  expect(screen.getByRole('heading', { name: '关键盈亏与趋势' })).toBeVisible();
  expect(screen.getByRole('heading', { name: '1～43人逐档盈亏' })).toBeVisible();
  expect(screen.getAllByRole('img', { name: /逐档盈亏趋势/ })).toHaveLength(1);
});

it('keeps pricing, channel, and result panels stable when calculation is unavailable', () => {
  render(<PricingResultsWorkspace {...baseProps} result={null} calculationError="固定平台前净人均价必须是正的有限数" />);
  expect(screen.getByRole('heading', { name: '定价方式' })).toBeVisible();
  expect(screen.getByText('计算有误，渠道报价暂不可用')).toBeVisible();
  expect(screen.getByText('计算有误，盈亏结果暂不可用')).toBeVisible();
});
```

Provide concrete `baseProps` in the test using:

- season `peak`;
- result view `single`;
- platform view `all`;
- pricing kind `markup`;
- pricing text `25`;
- two platform quote rows;
- USD, JPY, KRW display currencies;
- a 43-tier `PricingResult` fixture generated with `calculatePricing`, not a manually incomplete object.

### Step 2: Run the integration test and confirm the missing component failure

Run:

```powershell
npx.cmd vitest run tests/component/PricingResultsWorkspace.test.tsx
```

Expected: FAIL because `PricingResultsWorkspace.tsx` does not exist.

### Step 3: Extract the pricing controls

Create `PricingControlPanel.tsx` with:

```tsx
export type PricingModeKind = 'markup' | 'fixed';

interface PricingControlPanelProps {
  selectedMode: PricingModeKind;
  modeTexts: Record<PricingModeKind, string>;
  modeErrors: Partial<Record<PricingModeKind, string>>;
  netUnitQuote: number | null;
  onModeSelect(kind: PricingModeKind): void;
  onModeTextChange(kind: PricingModeKind, value: string): void;
}
```

Move the current two radio cards, active numeric input, and field error into this panel. Add the approved summary row:

```tsx
<div className="pricing-net-summary">
  <span>平台扣费前统一人均净价</span>
  <strong>{netUnitQuote === null ? '暂不可用' : formatTierCny(netUnitQuote)}</strong>
</div>
```

Keep the existing accessible labels and validation callbacks unchanged.

### Step 4: Implement `PricingResultsWorkspace`

Use these exported view types so `WorkbenchPage` and the workspace share one definition:

```tsx
export type SeasonResultView = 'single' | 'comparison';
export type PlatformResultView = 'single' | 'all';
```

The component interface must accept all current view state and callbacks rather than creating duplicate state:

```tsx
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
```

Render this structure:

```tsx
<section className="card pricing-workspace" aria-labelledby="pricing-workspace-title">
  <header className="pricing-workspace-header">
    <div>
      <p className="eyebrow">报价联动</p>
      <h2 id="pricing-workspace-title">报价联动中心</h2>
      <p>修改季节或定价，渠道卖价和盈亏数字同时更新。</p>
    </div>
    <div className="pricing-workspace-switches">
      <div className="segmented" aria-label="核价季节">
        {([
          ['low', '淡季'],
          ['peak', '旺季'],
          ['superPeak', '超旺季']
        ] as const).map(([value, label]) => (
          <button key={value} type="button" aria-pressed={draft.season === value} onClick={() => onSeasonChange(value)}>{label}</button>
        ))}
      </div>
      <div className="segmented" aria-label="季节结果视图">
        <button type="button" aria-pressed={seasonResultView === 'single'} onClick={() => onSeasonResultViewChange('single')}>当前季节</button>
        <button type="button" aria-pressed={seasonResultView === 'comparison'} onClick={() => onSeasonResultViewChange('comparison')}>三季对比</button>
      </div>
    </div>
  </header>

  <div className="pricing-channel-row" data-testid="pricing-channel-row">
    <PricingControlPanel
      selectedMode={selectedMode}
      modeTexts={modeTexts}
      modeErrors={modeErrors}
      netUnitQuote={result?.netUnitQuote ?? null}
      onModeSelect={onModeSelect}
      onModeTextChange={onModeTextChange}
    />
    <section className="channel-quotes" aria-labelledby="channel-quotes-title">
      <div className="section-heading">
        <h3 id="channel-quotes-title">不同渠道对应卖价</h3>
        <div className="segmented" aria-label="平台报价视图">
          <button type="button" aria-pressed={platformResultView === 'single'} onClick={() => onPlatformResultViewChange('single')}>单平台</button>
          <button type="button" aria-pressed={platformResultView === 'all'} onClick={() => onPlatformResultViewChange('all')}>多平台</button>
        </div>
      </div>
      {platformResultView === 'single' && quoteRows.length > 0 && (
        <label className="single-field platform-picker">
          选择报价平台
          <select aria-label="选择报价平台" value={selectedPlatformId || quoteRows[0]?.id || ''} onChange={(event) => onPlatformChange(event.target.value)}>
            {quoteRows.map((row) => <option key={row.id ?? row.name} value={row.id}>{row.name}</option>)}
          </select>
        </label>
      )}
      {result
        ? <ChannelQuoteCards rows={visibleQuoteRows} currencies={displayCurrencies} />
        : <p className="result-empty" role="status">计算有误，渠道报价暂不可用</p>}
    </section>
  </div>

  <div className="pricing-result-row">
    {result
      ? <ProfitOverview result={result} benchmarkPax={draft.benchmarkPax} />
      : <p className="result-empty" role="status">计算有误，盈亏结果暂不可用</p>}
    <section className="tier-result-panel">
      {result && seasonResultView === 'single'
        ? <TierResultsTable result={result} benchmarkPax={draft.benchmarkPax} showTrend={false} />
        : result
          ? <SeasonComparison input={draft} />
          : <p className="result-empty" role="status">计算有误，逐档结果暂不可用</p>}
    </section>
  </div>
</section>
```

Use `calculationError` only to make the error region’s accessible description specific; do not repeat a long error in every panel.

### Step 5: Recompose `WorkbenchPage`

Remove the standalone:

- `核价季节` card;
- `定价方式` card;
- `SECTION 3` card;
- `SECTION 4` card.

Render:

```tsx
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
  {calculationError && <p className="field-error calculation-error" role="alert">核价计算暂不可用：{calculationError}</p>}
  <div className="workbench-stage workbench-stage-one" id="screen-one">
    <ItineraryCapacityPanel
      vehicles={vehicles}
      selectedVehicleId={selectedVehicleId}
      capacityText={capacityText}
      maxSellableText={maxSellableText}
      maxSellable={maxSellable}
      benchmarkPax={draft.benchmarkPax}
      benchmarkOptions={benchmarkOptions}
      capacityError={capacityError}
      maxSellableError={maxSellableError}
      onVehicleChange={selectVehicle}
      onCapacityChange={updateCapacity}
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
```

Keep all state in `WorkbenchContent`. Keep the existing `quoteRows`, `effectivePlatformId`, and `visibleQuoteRows` derivations. Convert draft currencies once:

```tsx
const displayCurrencies = draft.currencies
  .filter(({ code }) => code.trim().toUpperCase() !== 'CNY')
  .map(({ code, symbol }) => ({ code: code.trim().toUpperCase(), symbol }));
```

Update the main result-view test in `WorkbenchPage.test.tsx`:

```tsx
expect(await screen.findByRole('heading', { name: '报价联动中心' })).toBeVisible();
expect(screen.getByRole('heading', { name: '不同渠道对应卖价' })).toBeVisible();
expect(screen.getByRole('heading', { name: '关键盈亏与趋势' })).toBeVisible();
expect(screen.getByRole('heading', { name: '1～20人逐档盈亏' })).toBeVisible();
expect(screen.queryByText('SECTION 3')).not.toBeInTheDocument();
expect(screen.queryByText('SECTION 4')).not.toBeInTheDocument();
```

For single-platform mode, assert the selected channel article is visible and the other channel article is absent.

Add a linked-number regression test to `WorkbenchPage.test.tsx`:

```tsx
it('updates the channel quote and profit indicators from the same pricing change', async () => {
  render(<WorkbenchPage repository={repository} />);
  fireEvent.change(await screen.findByLabelText('选择车型'), { target: { value: 'bus-22' } });

  const directQuote = screen.getByRole('article', { name: '直销渠道报价' });
  expect(within(directQuote).getByText('CNY ¥216.00')).toBeVisible();
  expect(screen.getByText('¥360')).toBeVisible();

  fireEvent.change(screen.getByLabelText('成本加价率（%）'), { target: { value: '25' } });
  expect(within(directQuote).getByText('CNY ¥225.00')).toBeVisible();
  expect(screen.getByText('¥450')).toBeVisible();

  fireEvent.click(screen.getByRole('radio', { name: '固定平台前净价' }));
  fireEvent.change(screen.getByLabelText('平台前净价（元/人）'), { target: { value: '680' } });
  expect(within(directQuote).getByText('CNY ¥680.00')).toBeVisible();
  expect(screen.getByText('¥5,000')).toBeVisible();
});
```

This fixture uses the 22-seat vehicle’s peak fixed cost of ¥1,800, benchmark 10, and direct fee 0%, so each expected value is deterministic. It proves that markup and fixed-price paths update both related displays from the same `PricingResult`.

### Step 6: Add the two-row desktop layout CSS

Add:

```css
.pricing-workspace {
  padding: 28px;
}

.pricing-workspace-header,
.pricing-channel-row,
.pricing-result-row {
  display: grid;
  gap: 20px;
}

.pricing-workspace-header {
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
}

.pricing-channel-row {
  grid-template-columns: minmax(330px, .72fr) minmax(0, 1.28fr);
  align-items: stretch;
}

.pricing-result-row {
  grid-template-columns: minmax(360px, .72fr) minmax(0, 1.28fr);
  align-items: stretch;
}

.pricing-control-panel,
.channel-quotes,
.profit-overview,
.tier-result-panel {
  min-width: 0;
  border: 1px solid #dbe3ee;
  border-radius: 14px;
  padding: 20px;
  background: #fff;
}

.channel-quote-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  align-items: stretch;
  gap: 12px;
  height: calc(100% - 48px);
}

.channel-quote-card {
  display: flex;
  min-height: 184px;
  flex-direction: column;
}

.currency-chip.is-usd { background: #eaf4ff; }
.currency-chip.is-jpy { background: #fff3df; }
.currency-chip.is-krw { background: #f2edff; }
.currency-chip.is-neutral { background: #f2f5f8; }
```

Choose colors with sufficient text contrast and retain visible currency codes.

### Step 7: Run the composed workbench tests

Run:

```powershell
npx.cmd vitest run tests/component/PricingResultsWorkspace.test.tsx tests/component/WorkbenchPage.test.tsx tests/component/TierResultsTable.test.tsx tests/component/PlatformCurrencyTable.test.tsx
```

Expected: PASS.

### Step 8: Commit

```powershell
git add src/renderer/features/workbench/PricingControlPanel.tsx src/renderer/features/workbench/PricingResultsWorkspace.tsx src/renderer/features/workbench/WorkbenchPage.tsx src/renderer/styles/app.css tests/component/PricingResultsWorkspace.test.tsx tests/component/WorkbenchPage.test.tsx
git commit -m "feat: compose workbench pricing results"
```

---

## Task 6: Apply responsive typography and prove the two-stage layout

**Files:**

- Create: `tests/e2e/workbench-layout.spec.ts`
- Modify: `src/renderer/styles/app.css`
- Modify: `tests/e2e/core-workbench.spec.ts`
- Modify: `design-qa.md`
- Create: `artifacts/design-qa/workbench-v2-1280x720.png`
- Create: `artifacts/design-qa/workbench-v2-1600.png`
- Create: `artifacts/design-qa/workbench-v2-1920.png`
- Create: `artifacts/design-qa/workbench-v2-chrome-2048x921.png`
- Create: `artifacts/design-qa/workbench-v2-chrome-125-percent.png`
- Create: `artifacts/design-qa/workbench-v2-chrome-150-percent.png`

**Consumes:**

- final component structure
- Electron workbench seeded data
- approved viewport matrix

**Produces:**

- readable typography and responsive layout rules
- browser/Electron evidence at four widths and two Chrome zoom levels
- automated checks for overflow, font minimums, and linked updates

### Step 1: Update the core workbench flow test

Change `tests/e2e/core-workbench.spec.ts`:

```ts
await page.getByLabel('车型核载人数').fill('22');
await expect(page.getByText('22 核载')).toBeVisible();
await expect(page.getByText('20 最大可售')).toBeVisible();
await expect(page.getByText('上限 20')).toBeVisible();
await expect(page.getByRole('heading', { name: '报价联动中心' })).toBeVisible();
await expect(page.getByRole('heading', { name: '1～20人逐档盈亏' })).toBeVisible();

await page.getByLabel('最大可售人数').fill('16');
await expect(page.getByText('16 最大可售')).toBeVisible();
await expect(page.getByRole('heading', { name: '1～16人逐档盈亏' })).toBeVisible();
await expect(page.getByRole('heading', { name: '不同渠道对应卖价' })).toBeVisible();
```

### Step 2: Add responsive and font-size tests

Create `tests/e2e/workbench-layout.spec.ts`. Launch Electron using the same isolated `user-data-dir` and `--no-sandbox` test-only pattern as `core-workbench.spec.ts`.

For Electron viewports 1280×720, 1600×900, and 1920×1080:

```ts
for (const viewport of viewports) {
  await page.setViewportSize(viewport);
  await page.locator('#screen-one').scrollIntoViewIfNeeded();

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);

  const costBounds = await page.getByRole('region', { name: '成本项目明细' }).boundingBox();
  const stageBounds = await page.locator('#screen-one').boundingBox();
  expect(costBounds).not.toBeNull();
  expect(stageBounds).not.toBeNull();
  expect(Math.abs((costBounds!.x + costBounds!.width) - (stageBounds!.x + stageBounds!.width))).toBeLessThanOrEqual(32);

  const smallText = await page.locator('.workbench-page *').evaluateAll((elements) =>
    elements
      .filter((element) => {
        const style = getComputedStyle(element);
        return style.visibility !== 'hidden' && style.display !== 'none' && element.textContent?.trim();
      })
      .map((element) => ({ text: element.textContent?.trim().slice(0, 40), size: Number.parseFloat(getComputedStyle(element).fontSize) }))
      .filter(({ size }) => size < 12)
  );
  expect(smallText).toEqual([]);
}
```

At 1600px and wider, additionally assert `pricing-channel-row` has two distinct columns by comparing the pricing-control and channel-quote bounding boxes. At 1280px, accept either two columns or a stacked layout according to the final breakpoint, but require both panels to remain fully visible without document-level horizontal overflow.

### Step 3: Run the new E2E test and capture its initial failures

Run:

```powershell
npm.cmd run build
npx.cmd playwright test tests/e2e/workbench-layout.spec.ts tests/e2e/core-workbench.spec.ts
```

Expected before CSS completion: at least one assertion fails for width usage, typography, or responsive panel placement.

### Step 4: Complete the typography and breakpoint rules

In `app.css`, add workbench-scoped design tokens:

```css
.workbench-page {
  --wb-font-help: 12px;
  --wb-font-body: 14px;
  --wb-font-control: 15px;
  --wb-font-region: 17px;
  --wb-font-card: 21px;
  --wb-font-page: 31px;
}

.workbench-page h1 { font-size: var(--wb-font-page); }
.workbench-page h2 { font-size: var(--wb-font-card); }
.workbench-page h3 { font-size: var(--wb-font-region); }
.workbench-page p,
.workbench-page td,
.workbench-page th { font-size: var(--wb-font-body); }
.workbench-page .field-help,
.workbench-page .status-badge,
.workbench-page .currency-chip,
.workbench-page .result-legend { font-size: var(--wb-font-help); }
.workbench-page input,
.workbench-page select { min-height: 44px; font-size: var(--wb-font-control); }
.workbench-page button { min-height: 40px; font-size: 14px; }
```

Use breakpoints:

```css
@media (max-width: 1440px) {
  .pricing-channel-row,
  .pricing-result-row {
    grid-template-columns: minmax(300px, .8fr) minmax(0, 1.2fr);
  }
}

@media (max-width: 1180px) {
  .pricing-workspace-header,
  .pricing-channel-row,
  .pricing-result-row {
    grid-template-columns: 1fr;
  }

  .pricing-workspace-switches {
    justify-self: start;
  }
}
```

For the itinerary grid, use a desktop template that gives the vehicle selector the largest fraction and the numeric controls compact widths. Collapse to two columns only when needed; do not reduce font size to avoid wrapping.

Ensure:

- the cost table’s horizontal scrollbar belongs to `.cost-table-scroll`;
- the tier table’s scrollbar belongs to its existing `.table-scroll`;
- the document itself has no new horizontal scrollbar;
- focus rings remain visible;
- error messages reserve enough space to avoid large layout jumps.

### Step 5: Rerun E2E and take Electron evidence screenshots

Run:

```powershell
npm.cmd run build
npx.cmd playwright test tests/e2e/workbench-layout.spec.ts tests/e2e/core-workbench.spec.ts
```

Expected: PASS.

Capture deterministic screenshots from the same test data and state:

- `artifacts/design-qa/workbench-v2-1280x720.png`
- `artifacts/design-qa/workbench-v2-1600.png`
- `artifacts/design-qa/workbench-v2-1920.png`

Use the state:

- 45-seat tourism bus;
- capacity 45;
- maximum sellable 43;
- benchmark 20;
- peak season;
- cost-plus pricing at 25%;
- all enabled platforms;
- current-season tier results.

### Step 6: Verify the real page in Google Chrome

Start the Vite page:

```powershell
npm.cmd run dev -- --host 127.0.0.1
```

Use `chrome:control-chrome` to open the reported local URL in Google Chrome. Do not use the standalone visual mockup for this check.

At a 2048×921 browser viewport and 100% zoom:

- select the 45-seat bus;
- set maximum sellable to 43 and benchmark to 20;
- choose peak season, cost-plus 25%, multiple platforms, and current-season results;
- compare the right edge of the “成本项目明细” region with the right edge of `#screen-one`;
- require the difference to be no more than 32 CSS pixels;
- confirm the document has no horizontal scrollbar;
- confirm each of the three price rows displays its currency code;
- confirm USD, JPY, and KRW have three different computed background colors;
- confirm the pricing panel and channel panel have equal computed heights within 2 CSS pixels;
- confirm the profit overview is left of the tier table.

Capture:

- `artifacts/design-qa/workbench-v2-chrome-2048x921.png`

Then use Google Chrome’s actual zoom control:

1. Set zoom to 125%, reload, and inspect both stages.
2. Set zoom to 150%, reload, and inspect both stages.
3. At each zoom, require no overlapping visible text, clipped controls, or document-level horizontal overflow; internal cost/tier table scrolling is allowed.

Capture:

- `artifacts/design-qa/workbench-v2-chrome-125-percent.png`
- `artifacts/design-qa/workbench-v2-chrome-150-percent.png`

Return Chrome to 100% before closing the check. Stop the Vite process after screenshots and DOM measurements are recorded.

### Step 7: Update the design QA record

Replace the title and current-result sections of `design-qa.md` so it no longer describes the previous equal-width capacity controls as the final design.

Record:

- approved visual source: `E:\codex项目\入境游\.superpowers\brainstorm\100-1785310937\content\workbench-final-readable-v7.html`;
- screenshot paths and viewport sizes;
- cost-table right-edge measurements;
- channel-card height relationship;
- currency tone classes and visible codes;
- computed font audit result showing no visible workbench text below 12px;
- Google Chrome results at 2048×921, 125% zoom, and 150% zoom;
- console warnings/errors;
- the intentional internal table scroll behavior at narrow widths.

Keep the earlier evidence in a dated “Previous capacity-row baseline” section so history is not lost.

### Step 8: Commit

```powershell
git add src/renderer/styles/app.css tests/e2e/core-workbench.spec.ts tests/e2e/workbench-layout.spec.ts design-qa.md artifacts/design-qa/workbench-v2-1280x720.png artifacts/design-qa/workbench-v2-1600.png artifacts/design-qa/workbench-v2-1920.png artifacts/design-qa/workbench-v2-chrome-2048x921.png artifacts/design-qa/workbench-v2-chrome-125-percent.png artifacts/design-qa/workbench-v2-chrome-150-percent.png
git commit -m "test: verify workbench v2 responsive layout"
```

---

## Task 7: Run full regression, build, packaging, and record acceptance

**Files:**

- Modify: `docs/acceptance/2026-07-21-acceptance-checklist.md`
- Verify: `README.md`
- Verify: `package.json`
- Verify: packaged output generated by `npm.cmd run dist:win`

**Consumes:**

- all implementation commits
- existing acceptance history
- current package-verification scripts

**Produces:**

- complete source and Electron regression evidence
- fresh Windows packages
- an appended V2 acceptance addendum
- a calibrated statement of the enterprise Code Integrity limitation

### Step 1: Check the diff scope

Run:

```powershell
git status --short
git diff --stat HEAD~6..HEAD
git diff --check
```

Expected:

- only workbench V2, tests, QA evidence, and acceptance documentation changed;
- no whitespace errors;
- no database schema, pricing formula, import/export, backup, or release-version changes.

### Step 2: Run the complete type and component suite

Run:

```powershell
npm.cmd run check
```

Expected: PASS with every TypeScript project and Vitest test passing.

Record the exact number of test files and tests in the acceptance addendum; do not copy the previous 262-test count unless the new output still reports it.

### Step 3: Run the production build

Run:

```powershell
npm.cmd run build
```

Expected: PASS and fresh `dist` plus `dist-electron` outputs.

### Step 4: Run the Electron workflow tests

Run:

```powershell
npx.cmd playwright test
```

Expected:

- source Electron workflows pass;
- if a packaged-app test is blocked before launch by Code Integrity, record it separately as an external policy result instead of describing source behavior as failed.

### Step 5: Build Windows deliverables

Run:

```powershell
npm.cmd run dist:win
```

Expected: Electron Builder produces fresh Setup, Portable, and unpacked artifacts.

Verify package contents with the repository’s existing package-verification workflow:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/verify-package.ps1
```

Expected: PASS for artifact existence, size, and packaged application resources.

Inspect the packaged `app.asar` using the existing acceptance process and confirm the V2 component/CSS output is included. The presence of an EXE alone is not sufficient proof.

### Step 6: Update the acceptance record

Append a dated section titled:

```markdown
## 2026-07-29 核价工作台 V2 布局验收补充
```

Include:

- source commit range;
- exact `npm.cmd run check` result;
- exact build result;
- exact Electron test result;
- screenshot paths at 1280×720, 1600×900, 1920×1080, and Google Chrome 2048×921;
- Google Chrome 125% and 150% zoom results;
- confirmation that the cost table reaches the content edge in wide Chrome/Electron layouts;
- confirmation that the two-stage workbench contains all prior tasks;
- confirmation that season, pricing, channel prices, profit indicators, and tier results are linked in stage two;
- confirmation that USD, JPY, and KRW have distinct backgrounds while codes remain visible;
- confirmation that the computed visible-font audit contains no values below 12px;
- package names, sizes, timestamps, hashes, and `app.asar` evidence;
- the exact Code Integrity outcome.

If Code Integrity still blocks the unsigned packaged app, use:

```markdown
本轮源码、组件、构建和源码 Electron 流程已通过。新生成的 Windows 产物已完成文件与 app.asar 内容校验；本机企业 Code Integrity 3077/3033 仍在窗口启动前阻止未签名载荷，因此独立普通 Windows 启动保持“外部策略阻塞”，未关闭或绕过安全策略。
```

Do not rewrite the historical 2026-07-22/26 acceptance evidence.

### Step 7: Rerun documentation-sensitive checks

Run:

```powershell
git diff --check
npm.cmd run check
git status --short
```

Expected: PASS; only the acceptance documentation remains unstaged.

### Step 8: Commit the acceptance record

```powershell
git add docs/acceptance/2026-07-21-acceptance-checklist.md
git commit -m "docs: record workbench v2 acceptance"
```

### Step 9: Final verification

Run:

```powershell
git status --short
git log -7 --oneline
```

Expected:

- clean worktree;
- seven focused implementation/verification commits after the plan commit;
- no GitHub push.

Report:

- final source commit;
- exact test/build/Electron results;
- package verification result;
- screenshot evidence paths;
- any external Code Integrity limitation;
- confirmation that application version remains `0.1.0`.
