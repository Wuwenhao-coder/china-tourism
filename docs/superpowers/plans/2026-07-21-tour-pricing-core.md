# Tour Pricing Core Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the offline Windows pricing workbench that maintains master data and calculates seasonal cost, platform pricing, multi-currency quotes, tier profit, and break-even headcount.

**Architecture:** Package a browser-style React interface inside Electron with a narrow preload bridge and no external server. Keep all pricing formulas in pure TypeScript modules, persist master data with Dexie/IndexedDB, and make the renderer consume typed repository interfaces rather than database internals.

**Tech Stack:** Node.js 24.16.0, npm 11.13.0, Electron 43.1.1, React/React DOM 19.2.7, TypeScript 7.0.2, Vite 8.1.5, Vitest 4.1.10, Dexie 4.4.4, Zod 4.4.3, Playwright 1.61.1.

## Global Constraints

- Windows local single-user application; no server, login, cloud sync, or required network connection.
- One-day round trips only; no accommodation, room, night, group-date, or order settlement features.
- Internal cost, profit, and break-even calculations use CNY with full precision.
- Default maximum sellable headcount is vehicle capacity minus one driver and one guide.
- Product-level maximum sellable headcount may be any integer from 1 through the default maximum, but never higher.
- Cost seasons are exactly `low`, `peak`, and `superPeak`, displayed as 淡季、旺季、极旺季.
- Cost billing rules are exactly `fixed` and `perTraveler`; per-traveler cost counts tourists only.
- Section 3 CNY values display as rounded whole yuan; Section 4 CNY and foreign-currency prices display two decimals.
- Platform price is grossed up with `netUnitQuote / (1 - feeRate)`.
- Use `npm.cmd` in PowerShell commands because `npm.ps1` is blocked by local execution policy.

---

## File Structure

- `package.json`: dependency pins and development/test/package scripts.
- `vite.config.ts`: renderer and Electron bundle configuration.
- `tsconfig.json`: strict TypeScript settings.
- `src/main/main.ts`: Electron window lifecycle and secure web preferences.
- `src/preload/index.ts`: narrow typed bridge exposed as `window.appApi`.
- `src/shared/contracts.ts`: main/preload/renderer message contracts.
- `index.html`, `src/renderer/main.tsx`, `src/renderer/App.tsx`: renderer entry and navigation shell.
- `src/renderer/domain/pricing/types.ts`: canonical pricing types.
- `src/renderer/domain/pricing/capacity.ts`: capacity and sellable-headcount rules.
- `src/renderer/domain/pricing/costs.ts`: seasonal fixed and per-traveler cost calculations.
- `src/renderer/domain/pricing/calculator.ts`: quote, platform, currency, profit, and break-even engine.
- `src/renderer/domain/pricing/format.ts`: display-only rounding and currency formatting.
- `src/renderer/domain/pricing/validation.ts`: Zod schemas and Chinese validation messages.
- `src/renderer/db/database.ts`: Dexie schema and default-data population.
- `src/renderer/db/masterDataRepository.ts`: typed vehicle, cost-template, platform, and currency operations.
- `src/renderer/features/settings/SettingsPage.tsx`: master-data maintenance.
- `src/renderer/features/workbench/WorkbenchPage.tsx`: input orchestration.
- `src/renderer/features/workbench/usePricingDraft.ts`: draft state and recalculation.
- `src/renderer/features/results/TierResultsTable.tsx`: Section 3 tier results.
- `src/renderer/features/results/PlatformCurrencyTable.tsx`: Section 4 multi-platform/multi-currency quotes.
- `src/renderer/features/results/SeasonComparison.tsx`: three-season comparison.
- `src/renderer/styles/app.css`: shared visual system.
- `tests/unit/pricing/*.test.ts`: pure pricing tests.
- `tests/component/*.test.tsx`: renderer component tests.
- `tests/e2e/core-workbench.spec.ts`: Electron workbench flow.

### Task 1: Secure Electron and React Test Shell

**Files:**
- Create: `package.json`
- Create: `vite.config.ts`
- Create: `tsconfig.json`
- Create: `src/main/main.ts`
- Create: `src/preload/index.ts`
- Create: `src/shared/contracts.ts`
- Create: `index.html`
- Create: `src/renderer/main.tsx`
- Create: `src/renderer/App.tsx`
- Create: `src/renderer/styles/app.css`
- Create: `tests/component/App.test.tsx`
- Create: `tests/setup.ts`

**Interfaces:**
- Consumes: none.
- Produces: `window.appApi.getAppVersion(): Promise<string>` and a renderer shell with page keys `workbench` and `settings`.

- [ ] **Step 1: Create the dependency manifest and failing shell test**

```json
{
  "name": "china-tourism-pricing",
  "version": "0.1.0",
  "private": true,
  "main": "dist-electron/main.js",
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "test": "vitest run",
    "test:watch": "vitest",
    "test:e2e": "playwright test",
    "check": "tsc -b && vitest run"
  },
  "dependencies": {
    "dexie": "4.4.4",
    "react": "19.2.7",
    "react-dom": "19.2.7",
    "zod": "4.4.3"
  },
  "devDependencies": {
    "@playwright/test": "1.61.1",
    "@testing-library/jest-dom": "7.0.0",
    "@testing-library/react": "16.3.2",
    "@types/node": "24.13.3",
    "@types/react": "19.2.17",
    "@types/react-dom": "19.2.3",
    "@vitejs/plugin-react": "6.0.3",
    "electron": "43.1.1",
    "jsdom": "29.1.1",
    "typescript": "7.0.2",
    "vite": "8.1.5",
    "vite-plugin-electron": "1.1.0",
    "vitest": "4.1.10"
  }
}
```

```tsx
// tests/component/App.test.tsx
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { App } from '../../src/renderer/App';

it('opens on the pricing workbench', () => {
  render(<App />);
  expect(screen.getByRole('heading', { name: '核价工作台' })).toBeVisible();
});
```

- [ ] **Step 2: Install and run the shell test to verify failure**

Run: `npm.cmd install && npm.cmd test -- tests/component/App.test.tsx`

Expected: FAIL because `src/renderer/App.tsx` does not exist.

- [ ] **Step 3: Add the minimal secure shell**

```ts
// vite.config.ts
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import electron from 'vite-plugin-electron/simple';
export default defineConfig({
  plugins: [react(), electron({ main: { entry: 'src/main/main.ts' }, preload: { input: 'src/preload/index.ts' } })],
  test: { environment: 'jsdom', setupFiles: ['./tests/setup.ts'] }
});
```

```json
// tsconfig.json
{
  "compilerOptions": {
    "target": "ES2022", "module": "ESNext", "moduleResolution": "Bundler",
    "jsx": "react-jsx", "strict": true, "noUncheckedIndexedAccess": true,
    "esModuleInterop": true, "skipLibCheck": true, "types": ["node", "vitest/globals"]
  },
  "include": ["src", "tests", "vite.config.ts"]
}
```

```html
<!-- index.html -->
<div id="root"></div><script type="module" src="/src/renderer/main.tsx"></script>
```

```tsx
// src/renderer/main.tsx
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
```

```ts
// tests/setup.ts
import '@testing-library/jest-dom/vitest';
```

```ts
// src/shared/contracts.ts
export interface AppApi {
  getAppVersion(): Promise<string>;
}

declare global {
  interface Window { appApi: AppApi }
}
```

```ts
// src/preload/index.ts
import { contextBridge, ipcRenderer } from 'electron';
import type { AppApi } from '../shared/contracts';

const api: AppApi = { getAppVersion: () => ipcRenderer.invoke('app:get-version') };
contextBridge.exposeInMainWorld('appApi', api);
```

```ts
// src/main/main.ts
import { app, BrowserWindow, ipcMain } from 'electron';
import path from 'node:path';
ipcMain.handle('app:get-version', () => app.getVersion());

app.whenReady().then(() => {
  const win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1080,
    minHeight: 720,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  if (process.env.VITE_DEV_SERVER_URL) void win.loadURL(process.env.VITE_DEV_SERVER_URL);
  else void win.loadFile(path.join(__dirname, '../dist/index.html'));
});
```

```tsx
// src/renderer/App.tsx
import { useState } from 'react';
import './styles/app.css';

export function App() {
  const [page, setPage] = useState<'workbench' | 'settings'>('workbench');
  return <div className="app-shell">
    <aside>
      <button onClick={() => setPage('workbench')}>核价工作台</button>
      <button onClick={() => setPage('settings')}>基础资料</button>
    </aside>
    <main><h1>{page === 'workbench' ? '核价工作台' : '基础资料'}</h1></main>
  </div>;
}
```

```css
/* src/renderer/styles/app.css */
:root { font-family: "Microsoft YaHei UI", system-ui, sans-serif; color: #172033; background: #f4f6fa; }
* { box-sizing: border-box; }
body { margin: 0; }
button, input, select, textarea { font: inherit; }
.app-shell { min-height: 100vh; display: grid; grid-template-columns: 180px 1fr; }
.app-shell aside { background: #172033; padding: 20px 12px; }
.app-shell aside button { display: block; width: 100%; margin-bottom: 8px; padding: 10px; }
.app-shell main { padding: 24px; }
```

- [ ] **Step 4: Run shell checks**

Run: `npm.cmd test -- tests/component/App.test.tsx && npm.cmd build`

Expected: one passing component test and successful TypeScript/Vite build.

- [ ] **Step 5: Commit**

```powershell
git add package.json package-lock.json vite.config.ts tsconfig*.json index.html src tests
git commit -m "feat: scaffold secure pricing desktop app"
```

### Task 2: Capacity, Seasonal Cost, and Validation Domain

**Files:**
- Create: `src/renderer/domain/pricing/types.ts`
- Create: `src/renderer/domain/pricing/capacity.ts`
- Create: `src/renderer/domain/pricing/costs.ts`
- Create: `src/renderer/domain/pricing/validation.ts`
- Create: `tests/unit/pricing/capacity.test.ts`
- Create: `tests/unit/pricing/costs.test.ts`

**Interfaces:**
- Consumes: none.
- Produces: `resolveMaxSellable(capacity, customMax?)`, `calculateCost(items, season, pax)`, `pricingBoundsSchema`, and canonical cost types.

- [ ] **Step 1: Write failing boundary and cost tests**

```ts
// tests/unit/pricing/capacity.test.ts
import { describe, expect, it } from 'vitest';
import { resolveMaxSellable } from '../../../src/renderer/domain/pricing/capacity';

describe('resolveMaxSellable', () => {
  it('defaults a 22-seat vehicle to 20 tourists', () => expect(resolveMaxSellable(22)).toBe(20));
  it('accepts a lower product limit', () => expect(resolveMaxSellable(22, 16)).toBe(16));
  it('rejects a value above capacity minus two', () => expect(() => resolveMaxSellable(22, 21)).toThrow('最大可售人数不能超过20人'));
});
```

```ts
// tests/unit/pricing/costs.test.ts
import { expect, it } from 'vitest';
import { calculateCost } from '../../../src/renderer/domain/pricing/costs';

it('combines fixed and tourist-only costs', () => {
  const result = calculateCost([
    { id: 'vehicle', name: '车辆费', billingRule: 'fixed', quantity: 1, prices: { low: 2200, peak: 2400, superPeak: 2800 } },
    { id: 'ticket', name: '门票费', billingRule: 'perTraveler', quantity: 1, prices: { low: 80, peak: 80, superPeak: 100 } }
  ], 'peak', 10);
  expect(result).toEqual({ fixedCost: 2400, variableUnitCost: 80, totalCost: 3200, unitCost: 320 });
});
```

- [ ] **Step 2: Run tests and verify failure**

Run: `npm.cmd test -- tests/unit/pricing/capacity.test.ts tests/unit/pricing/costs.test.ts`

Expected: FAIL because the domain modules do not exist.

- [ ] **Step 3: Implement canonical types and pure calculations**

```ts
// src/renderer/domain/pricing/types.ts
export type Season = 'low' | 'peak' | 'superPeak';
export type BillingRule = 'fixed' | 'perTraveler';
export type SeasonalPrices = Record<Season, number>;
export interface CostItem { id: string; name: string; billingRule: BillingRule; quantity: number; prices: SeasonalPrices }
export interface CostBreakdown { fixedCost: number; variableUnitCost: number; totalCost: number; unitCost: number }
```

```ts
// src/renderer/domain/pricing/capacity.ts
export function resolveMaxSellable(capacity: number, customMax?: number): number {
  if (!Number.isInteger(capacity) || capacity <= 2) throw new Error('车型核载人数必须大于2人');
  const defaultMax = capacity - 2;
  const resolved = customMax ?? defaultMax;
  if (!Number.isInteger(resolved) || resolved < 1) throw new Error('最大可售人数必须是正整数');
  if (resolved > defaultMax) throw new Error(`最大可售人数不能超过${defaultMax}人`);
  return resolved;
}
```

```ts
// src/renderer/domain/pricing/costs.ts
import type { CostBreakdown, CostItem, Season } from './types';
export function calculateCost(items: CostItem[], season: Season, pax: number): CostBreakdown {
  if (!Number.isInteger(pax) || pax < 1) throw new Error('游客人数必须是正整数');
  if (items.some(item => item.quantity <= 0)) throw new Error('成本数量必须大于0');
  if (items.some(item => Object.values(item.prices).some(price => price < 0))) throw new Error('成本单价不得为负数');
  const fixedCost = items.filter(x => x.billingRule === 'fixed').reduce((sum, x) => sum + x.prices[season] * x.quantity, 0);
  const variableUnitCost = items.filter(x => x.billingRule === 'perTraveler').reduce((sum, x) => sum + x.prices[season] * x.quantity, 0);
  const totalCost = fixedCost + variableUnitCost * pax;
  return { fixedCost, variableUnitCost, totalCost, unitCost: totalCost / pax };
}
```

```ts
// src/renderer/domain/pricing/validation.ts
import { z } from 'zod';
export const pricingBoundsSchema = z.object({
  capacity: z.number().int('车型核载人数必须是整数').min(3, '车型核载人数必须大于2人'),
  customMaxSellable: z.number().int('最大可售人数必须是整数').min(1, '最大可售人数必须大于0'),
  benchmarkPax: z.number().int('基准人数必须是整数').min(1, '基准人数必须大于0'),
  markupRate: z.number().min(0, '成本加价率不得为负数').optional(),
  fixedQuote: z.number().positive('固定人均报价必须大于0').optional(),
  platformFeeRate: z.number().min(0, '平台费率不得为负数').max(0.9999, '平台费率不得达到或超过100%'),
  exchangeRate: z.number().positive('核价汇率必须大于0')
});
```

- [ ] **Step 4: Run domain tests**

Run: `npm.cmd test -- tests/unit/pricing/capacity.test.ts tests/unit/pricing/costs.test.ts`

Expected: six assertions pass, including 22→20 and custom 16.

- [ ] **Step 5: Commit**

```powershell
git add src/renderer/domain/pricing tests/unit/pricing
git commit -m "feat: add capacity and seasonal cost rules"
```

### Task 3: Pricing, Platform, Currency, and Break-Even Engine

**Files:**
- Create: `src/renderer/domain/pricing/calculator.ts`
- Create: `src/renderer/domain/pricing/format.ts`
- Create: `tests/unit/pricing/calculator.test.ts`
- Create: `tests/unit/pricing/format.test.ts`

**Interfaces:**
- Consumes: `CostItem`, `Season`, `calculateCost`, `resolveMaxSellable`.
- Produces: `calculatePricing(input): PricingResult`, `formatTierCny(value)`, and `formatQuote(value)`.

- [ ] **Step 1: Write the approved 10-person example as a failing test**

```ts
// tests/unit/pricing/calculator.test.ts
import { expect, it } from 'vitest';
import { calculatePricing } from '../../../src/renderer/domain/pricing/calculator';

it('prices the approved example and finds eight-person break-even', () => {
  const result = calculatePricing({
    capacity: 22,
    season: 'peak',
    benchmarkPax: 10,
    pricingMode: { kind: 'markup', rate: 0.20 },
    costs: [
      { id: 'fixed', name: '固定成本', billingRule: 'fixed', quantity: 1, prices: { low: 3000, peak: 3000, superPeak: 3000 } },
      { id: 'variable', name: '人均成本', billingRule: 'perTraveler', quantity: 1, prices: { low: 255, peak: 255, superPeak: 255 } }
    ],
    platforms: [{ id: 'klook', name: 'Klook', feeRate: 0.18 }],
    currencies: [{ code: 'USD', symbol: '$', cnyPerUnit: 7.30 }]
  });
  expect(result.benchmarkUnitCost).toBe(555);
  expect(result.netUnitQuote).toBe(666);
  expect(result.platforms[0].cnyPrice).toBeCloseTo(812.19512195);
  expect(result.breakEvenPax).toBe(8);
  expect(result.tiers.find(x => x.pax === 7)?.profit).toBe(-123);
  expect(result.tiers.find(x => x.pax === 8)?.profit).toBe(288);
});
```

- [ ] **Step 2: Run the calculator test and verify failure**

Run: `npm.cmd test -- tests/unit/pricing/calculator.test.ts`

Expected: FAIL because `calculatePricing` does not exist.

- [ ] **Step 3: Implement the complete pure engine**

```ts
// src/renderer/domain/pricing/calculator.ts
import { resolveMaxSellable } from './capacity';
import { calculateCost } from './costs';
import type { CostItem, Season } from './types';

export type PricingMode = { kind: 'markup'; rate: number } | { kind: 'fixed'; netUnitQuote: number };
export interface PlatformInput { id: string; name: string; feeRate: number }
export interface CurrencyInput { code: string; symbol: string; cnyPerUnit: number }
export interface PricingInput { capacity: number; customMaxSellable?: number; season: Season; benchmarkPax: number; pricingMode: PricingMode; costs: CostItem[]; platforms: PlatformInput[]; currencies: CurrencyInput[] }
export interface TierResult { pax: number; totalCost: number; unitCost: number; netRevenue: number; profit: number; status: 'loss' | 'breakEven' | 'profit' }
export interface PlatformResult { id: string; name: string; feeRate: number; cnyPrice: number; currencyPrices: Record<string, number> }
export interface PricingResult { maxSellable: number; benchmarkUnitCost: number; netUnitQuote: number; breakEvenPax: number | null; tiers: TierResult[]; platforms: PlatformResult[] }

export function calculatePricing(input: PricingInput): PricingResult {
  const maxSellable = resolveMaxSellable(input.capacity, input.customMaxSellable);
  if (input.benchmarkPax < 1 || input.benchmarkPax > maxSellable) throw new Error(`基准人数必须在1至${maxSellable}之间`);
  if (input.pricingMode.kind === 'markup' && input.pricingMode.rate < 0) throw new Error('成本加价率不得为负数');
  if (input.pricingMode.kind === 'fixed' && input.pricingMode.netUnitQuote <= 0) throw new Error('固定人均报价必须大于0');
  if (input.currencies.some(currency => currency.cnyPerUnit <= 0)) throw new Error('核价汇率必须大于0');
  const benchmarkUnitCost = calculateCost(input.costs, input.season, input.benchmarkPax).unitCost;
  const netUnitQuote = input.pricingMode.kind === 'markup' ? benchmarkUnitCost * (1 + input.pricingMode.rate) : input.pricingMode.netUnitQuote;
  const tiers = Array.from({ length: maxSellable }, (_, index) => {
    const pax = index + 1;
    const cost = calculateCost(input.costs, input.season, pax);
    const netRevenue = pax * netUnitQuote;
    const profit = netRevenue - cost.totalCost;
    return { pax, totalCost: cost.totalCost, unitCost: cost.unitCost, netRevenue, profit, status: profit < 0 ? 'loss' as const : profit === 0 ? 'breakEven' as const : 'profit' as const };
  });
  const breakEvenPax = tiers.find(x => x.profit >= 0)?.pax ?? null;
  const platforms = input.platforms.map(platform => {
    if (platform.feeRate < 0 || platform.feeRate >= 1) throw new Error('平台费率必须在0%至99.99%之间');
    const cnyPrice = netUnitQuote / (1 - platform.feeRate);
    return { ...platform, cnyPrice, currencyPrices: Object.fromEntries(input.currencies.map(currency => [currency.code, cnyPrice / currency.cnyPerUnit])) };
  });
  return { maxSellable, benchmarkUnitCost, netUnitQuote, breakEvenPax, tiers, platforms };
}
```

- [ ] **Step 4: Add formatting tests and run the complete pricing suite**

```ts
// src/renderer/domain/pricing/format.ts
export const formatTierCny = (value: number) => new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY', maximumFractionDigits: 0 }).format(value);
export const formatQuote = (value: number, currency: string) => new Intl.NumberFormat('zh-CN', { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
```

Run: `npm.cmd test -- tests/unit/pricing`

Expected: all capacity, cost, pricing, break-even, fee-rate, fixed-quote, and formatting tests pass.

- [ ] **Step 5: Commit**

```powershell
git add src/renderer/domain/pricing tests/unit/pricing
git commit -m "feat: add pricing and break-even engine"
```

### Task 4: Local Master-Data Database and Defaults

**Files:**
- Create: `src/renderer/db/database.ts`
- Create: `src/renderer/db/masterDataRepository.ts`
- Create: `tests/unit/db/masterDataRepository.test.ts`

**Interfaces:**
- Consumes: `SeasonalPrices`, platform and currency input shapes.
- Produces: `masterDataRepository.listVehicles()`, `saveVehicle()`, `listCostTemplates()`, `listPlatforms()`, `listCurrencies()`, and corresponding save/disable methods.

- [ ] **Step 1: Write a failing repository test using Dexie in-memory storage**

```ts
// tests/unit/db/masterDataRepository.test.ts
import 'fake-indexeddb/auto';
import { beforeEach, expect, it } from 'vitest';
import { db } from '../../../src/renderer/db/database';
import { masterDataRepository } from '../../../src/renderer/db/masterDataRepository';

beforeEach(async () => { await db.delete(); await db.open(); });
it('seeds common currencies and lets a vehicle override retain its own prices', async () => {
  expect((await masterDataRepository.listCurrencies()).map(x => x.code)).toEqual(expect.arrayContaining(['CNY', 'USD', 'JPY', 'KRW']));
  await masterDataRepository.saveVehicle({ id: 'bus22', name: '22人中巴', capacity: 22, prices: { low: 2200, peak: 2400, superPeak: 2800 }, enabled: true });
  expect((await masterDataRepository.listVehicles())[0].capacity).toBe(22);
});
```

- [ ] **Step 2: Install the test adapter and verify failure**

Run: `npm.cmd install -D fake-indexeddb@6.2.5 && npm.cmd test -- tests/unit/db/masterDataRepository.test.ts`

Expected: FAIL because the database and repository modules do not exist.

- [ ] **Step 3: Implement Dexie schema version 1 and seeded defaults**

```ts
// src/renderer/db/database.ts
import Dexie, { type Table } from 'dexie';
import type { SeasonalPrices } from '../domain/pricing/types';

export interface VehicleRecord { id: string; name: string; capacity: number; prices: SeasonalPrices; enabled: boolean }
export interface CostTemplateRecord { id: string; name: string; defaultRule: 'fixed' | 'perTraveler'; enabled: boolean }
export interface PlatformRecord { id: string; name: string; feeRate: number; enabled: boolean }
export interface CurrencyRecord { code: string; name: string; symbol: string; cnyPerUnit: number; enabled: boolean }

class PricingDatabase extends Dexie {
  vehicles!: Table<VehicleRecord, string>;
  costTemplates!: Table<CostTemplateRecord, string>;
  platforms!: Table<PlatformRecord, string>;
  currencies!: Table<CurrencyRecord, string>;
  constructor() {
    super('china-tourism-pricing');
    this.version(1).stores({ vehicles: 'id,name,enabled', costTemplates: 'id,name,enabled', platforms: 'id,name,enabled', currencies: 'code,enabled' });
    this.on('populate', tx => Promise.all([
      tx.table('costTemplates').bulkAdd(['车辆费','导游费','门票费','餐费','保险费','体验项目费','停车费','路桥费','其他费用'].map((name, i) => ({ id: `cost-${i + 1}`, name, defaultRule: ['车辆费','导游费','停车费','路桥费'].includes(name) ? 'fixed' : 'perTraveler', enabled: true }))),
      tx.table('platforms').bulkAdd([{ id: 'direct', name: '直销', feeRate: 0, enabled: true }]),
      tx.table('currencies').bulkAdd([
        { code: 'CNY', name: '人民币', symbol: '¥', cnyPerUnit: 1, enabled: true },
        { code: 'USD', name: '美元', symbol: '$', cnyPerUnit: 7.3, enabled: true },
        { code: 'JPY', name: '日元', symbol: '¥', cnyPerUnit: 0.049, enabled: true },
        { code: 'KRW', name: '韩元', symbol: '₩', cnyPerUnit: 0.0052, enabled: true }
      ])
    ]));
  }
}
export const db = new PricingDatabase();
```

```ts
// src/renderer/db/masterDataRepository.ts
import { db, type CurrencyRecord, type PlatformRecord, type VehicleRecord } from './database';
export const masterDataRepository = {
  listVehicles: () => db.vehicles.orderBy('name').toArray(),
  saveVehicle: (record: VehicleRecord) => db.vehicles.put(structuredClone(record)),
  listCostTemplates: () => db.costTemplates.orderBy('name').toArray(),
  listPlatforms: () => db.platforms.orderBy('name').toArray(),
  savePlatform: (record: PlatformRecord) => db.platforms.put(structuredClone(record)),
  listCurrencies: () => db.currencies.orderBy('code').toArray(),
  saveCurrency: (record: CurrencyRecord) => db.currencies.put(structuredClone(record))
};
```

- [ ] **Step 4: Run repository tests**

Run: `npm.cmd test -- tests/unit/db/masterDataRepository.test.ts`

Expected: seeded cost templates and four currencies are present; vehicle create/update/disable tests pass.

- [ ] **Step 5: Commit**

```powershell
git add package.json package-lock.json src/renderer/db tests/unit/db
git commit -m "feat: add local master data storage"
```

### Task 5: Settings and Pricing Workbench UI

**Files:**
- Create: `src/renderer/features/settings/SettingsPage.tsx`
- Create: `src/renderer/features/workbench/WorkbenchPage.tsx`
- Create: `src/renderer/features/workbench/usePricingDraft.ts`
- Create: `src/renderer/features/workbench/CostEditor.tsx`
- Modify: `src/renderer/App.tsx`
- Modify: `src/renderer/styles/app.css`
- Create: `tests/component/SettingsPage.test.tsx`
- Create: `tests/component/WorkbenchPage.test.tsx`

**Interfaces:**
- Consumes: `masterDataRepository`, `calculatePricing`, and `PricingInput`.
- Produces: a validated `PricingDraft`, unique vehicle-cost row, season tabs, benchmark selector, markup/fixed toggle, and `PricingResult` passed to result components.

- [ ] **Step 1: Write failing component tests for the approved controls**

```tsx
// tests/component/WorkbenchPage.test.tsx
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { WorkbenchPage } from '../../src/renderer/features/workbench/WorkbenchPage';

it('defaults 22 seats to 20 and accepts a custom limit of 16', async () => {
  render(<WorkbenchPage />);
  fireEvent.change(screen.getByLabelText('车型核载人数'), { target: { value: '22' } });
  expect(screen.getByLabelText('最大可售人数')).toHaveValue(20);
  fireEvent.change(screen.getByLabelText('最大可售人数'), { target: { value: '16' } });
  expect(await screen.findByText('计算范围：1～16人')).toBeVisible();
});
```

- [ ] **Step 2: Run component tests and verify failure**

Run: `npm.cmd test -- tests/component/SettingsPage.test.tsx tests/component/WorkbenchPage.test.tsx`

Expected: FAIL because both pages do not exist.

- [ ] **Step 3: Implement settings CRUD and reducer-backed draft controls**

```ts
// src/renderer/features/workbench/usePricingDraft.ts
import { useMemo, useState } from 'react';
import { calculatePricing, type PricingInput } from '../../domain/pricing/calculator';
export const createDefaultDraft = (): PricingInput => ({
  capacity: 22, customMaxSellable: 20, season: 'peak', benchmarkPax: 10,
  pricingMode: { kind: 'markup', rate: 0.2 }, costs: [],
  platforms: [{ id: 'direct', name: '直销', feeRate: 0 }],
  currencies: [{ code: 'USD', symbol: '$', cnyPerUnit: 7.3 }, { code: 'JPY', symbol: '¥', cnyPerUnit: 0.049 }, { code: 'KRW', symbol: '₩', cnyPerUnit: 0.0052 }]
});
export function usePricingDraft(initial: PricingInput) {
  const [draft, setDraft] = useState(initial);
  const result = useMemo(() => calculatePricing(draft), [draft]);
  return { draft, setDraft, result };
}
```

```tsx
// src/renderer/features/workbench/CostEditor.tsx
import type { CostItem } from '../../domain/pricing/types';
export function CostEditor({ items, onChange }: { items: CostItem[]; onChange(items: CostItem[]): void }) {
  const rename = (id: string, name: string) => onChange(items.map(item => item.id === id ? { ...item, name } : item));
  return <table><thead><tr><th>成本项目</th><th>计费方式</th><th>数量</th></tr></thead><tbody>
    {items.map(item => <tr key={item.id}><td><input aria-label={`${item.name}名称`} value={item.name} onChange={e => rename(item.id, e.target.value)} /></td><td>{item.billingRule}</td><td>{item.quantity}</td></tr>)}
  </tbody></table>;
}
```

```tsx
// src/renderer/features/workbench/WorkbenchPage.tsx (essential control contract)
import { CostEditor } from './CostEditor';
import { createDefaultDraft, usePricingDraft } from './usePricingDraft';
export function WorkbenchPage() {
  const { draft, setDraft, result } = usePricingDraft(createDefaultDraft());
  const updateCapacity = (capacity: number) => setDraft(current => ({ ...current, capacity, customMaxSellable: capacity - 2 }));
  return <section>
    <h1>核价工作台</h1>
    <label>车型核载人数<input aria-label="车型核载人数" type="number" value={draft.capacity} onChange={e => updateCapacity(Number(e.target.value))} /></label>
    <label>最大可售人数<input aria-label="最大可售人数" type="number" value={draft.customMaxSellable} onChange={e => setDraft(current => ({ ...current, customMaxSellable: Number(e.target.value) }))} /></label>
    <label>定价基准人数<input aria-label="定价基准人数" type="number" value={draft.benchmarkPax} onChange={e => setDraft(current => ({ ...current, benchmarkPax: Number(e.target.value) }))} /></label>
    <p>计算范围：1～{result.maxSellable}人</p>
    <CostEditor items={draft.costs} onChange={costs => setDraft(current => ({ ...current, costs }))} />
  </section>;
}
```

`SettingsPage` uses repository list/save functions for four tabs: 车型、成本项目、平台费率、币种汇率. Selecting a vehicle in the workbench must replace the row whose id is `vehicle-cost`; it must never append a second vehicle-cost row.

- [ ] **Step 4: Run components and full checks**

Run: `npm.cmd test -- tests/component && npm.cmd check`

Expected: workbench controls, master-data CRUD, vehicle override badge, invalid fee/rate messages, and the unique vehicle-cost rule pass.

- [ ] **Step 5: Commit**

```powershell
git add src/renderer/features src/renderer/App.tsx src/renderer/styles tests/component
git commit -m "feat: add pricing workbench inputs"
```

### Task 6: Tier, Season, Platform, and Currency Results

**Files:**
- Create: `src/renderer/features/results/TierResultsTable.tsx`
- Create: `src/renderer/features/results/PlatformCurrencyTable.tsx`
- Create: `src/renderer/features/results/SeasonComparison.tsx`
- Modify: `src/renderer/features/workbench/WorkbenchPage.tsx`
- Create: `tests/component/TierResultsTable.test.tsx`
- Create: `tests/component/PlatformCurrencyTable.test.tsx`
- Create: `tests/e2e/core-workbench.spec.ts`

**Interfaces:**
- Consumes: `PricingResult`, active currencies, and three `Season` calculations.
- Produces: approved Section 3 and Section 4 views plus single-season/three-season and single-platform/multi-platform switches.

- [ ] **Step 1: Write failing display tests**

```tsx
// tests/component/PlatformCurrencyTable.test.tsx
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { PlatformCurrencyTable } from '../../src/renderer/features/results/PlatformCurrencyTable';

it('shows CNY USD JPY and KRW together with two decimals', () => {
  render(<PlatformCurrencyTable rows={[{ name: 'Klook', feeRate: 0.18, prices: { CNY: 812.1951, USD: 111.2596, JPY: 16575.4102, KRW: 156192.3077 } }]} />);
  expect(screen.getByText('¥812.20')).toBeVisible();
  expect(screen.getByText('$111.26')).toBeVisible();
  expect(screen.getByText('¥16,575.41')).toBeVisible();
  expect(screen.getByText('₩156,192.31')).toBeVisible();
});
```

- [ ] **Step 2: Run result tests and verify failure**

Run: `npm.cmd test -- tests/component/TierResultsTable.test.tsx tests/component/PlatformCurrencyTable.test.tsx`

Expected: FAIL because result components do not exist.

- [ ] **Step 3: Implement accessible result tables**

```tsx
// src/renderer/features/results/TierResultsTable.tsx
import type { PricingResult } from '../../domain/pricing/calculator';
import { formatTierCny } from '../../domain/pricing/format';
export function TierResultsTable({ result, benchmarkPax }: { result: PricingResult; benchmarkPax: number }) {
  return <section><h2>1～{result.maxSellable}人逐档盈亏</h2>
    {result.breakEvenPax === null && <p role="alert">该车型在当前卖价下无法保本</p>}
    <table><thead><tr><th>游客数</th><th>总成本</th><th>人均成本</th><th>扣平台后总收入</th><th>总利润</th></tr></thead>
      <tbody>{result.tiers.map(row => <tr key={row.pax} className={[row.profit < 0 ? 'loss' : '', row.pax === result.breakEvenPax ? 'break-even' : '', row.pax === benchmarkPax ? 'benchmark' : '', row.pax === result.maxSellable ? 'full-capacity' : ''].join(' ')}>
        <td>{row.pax}</td><td>{formatTierCny(row.totalCost)}</td><td>{formatTierCny(row.unitCost)}</td><td>{formatTierCny(row.netRevenue)}</td><td>{formatTierCny(row.profit)}</td>
      </tr>)}</tbody></table>
  </section>;
}
```

```tsx
// src/renderer/features/results/PlatformCurrencyTable.tsx
import { formatQuote } from '../../domain/pricing/format';
export interface QuoteRow { name: string; feeRate: number; prices: Record<string, number> }
export function PlatformCurrencyTable({ rows, codes = ['CNY','USD','JPY','KRW'] }: { rows: QuoteRow[]; codes?: string[] }) {
  return <table><thead><tr><th>平台</th><th>费率</th>{codes.map(code => <th key={code}>{code}</th>)}</tr></thead>
    <tbody>{rows.map(row => <tr key={row.name}><td>{row.name}</td><td>{(row.feeRate * 100).toFixed(2)}%</td>{codes.map(code => <td key={code}>{formatQuote(row.prices[code] ?? 0, code)}</td>)}</tr>)}</tbody>
  </table>;
}
```

The workbench maps each `PlatformResult` to `{ prices: { CNY: cnyPrice, ...currencyPrices } }` and passes every enabled currency code to `PlatformCurrencyTable`. `SeasonComparison` calls `calculatePricing` once for each of `low`, `peak`, and `superPeak` and renders the same benchmark/max-capacity metrics side by side.

- [ ] **Step 4: Add Electron end-to-end coverage and run quality gate**

```ts
// tests/e2e/core-workbench.spec.ts
import { test, expect } from '@playwright/test';
import { _electron as electron } from 'playwright';
test('22-seat workbench defaults to twenty and accepts sixteen', async () => {
  const app = await electron.launch({ args: ['dist-electron/main.js'] });
  const page = await app.firstWindow();
  await page.getByLabel('车型核载人数').fill('22');
  await expect(page.getByText('计算范围：1～20人')).toBeVisible();
  await page.getByLabel('最大可售人数').fill('16');
  await expect(page.getByText('计算范围：1～16人')).toBeVisible();
  await app.close();
});
```

Run: `npm.cmd check && npm.cmd build && npm.cmd test:e2e`

Expected: unit/component suites pass, production bundle builds, and the core Electron flow passes.

- [ ] **Step 5: Commit**

```powershell
git add src/renderer/features/results src/renderer/features/workbench tests
git commit -m "feat: add pricing result comparisons"
```

## Phase 1 Completion Gate

Run: `npm.cmd check && npm.cmd build && npm.cmd test:e2e`

Expected: all checks pass; a user can maintain master data, calculate 1 through custom maximum headcount, identify break-even, compare three seasons and platforms, and view CNY/USD/JPY/KRW quotes offline.
