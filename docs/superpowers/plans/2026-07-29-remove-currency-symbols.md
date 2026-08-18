# Remove Currency Symbols Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove currency-symbol maintenance and platform-quote symbols from the user interface, rename the channel section to “多平台对应卖价”, and preserve compatibility with existing databases, plans, versions, and backups.

**Architecture:** Keep the persisted `symbol` property in `CurrencyRecord` and `CurrencyInput`, but remove it from the display-layer `DisplayCurrency` contract. Settings will preserve an existing internal symbol or use the normalized currency code for new rows, while quote formatting will render code plus a two-decimal number without a symbol. This avoids a database migration and keeps historical data readable.

**Tech Stack:** Electron 43, React 19, TypeScript 7, Dexie 4, Vitest, Testing Library, Playwright, electron-builder.

## Global Constraints

- Do not change vehicle-name behavior.
- Do not change exchange-rate semantics, pricing formulas, internal precision, platform fees, or displayed two-decimal quote precision.
- Keep the persisted `symbol` field for old databases, plans, versions, and backups.
- Remove the symbol column and inputs from settings and history UI.
- Display platform quotes as `CNY 426.00`, `USD 58.36`, `JPY 8,307.00`, and `KRW 80,635.00`.
- Rename every live UI/test reference from “不同渠道对应卖价” to “多平台对应卖价”.
- Keep the existing currency color tones and single-platform/multi-platform controls.
- Do not push to GitHub.

---

### Task 1: Remove Symbol Maintenance From Currency Settings

**Files:**
- Modify: `tests/component/SettingsPage.test.tsx`
- Modify: `src/renderer/features/settings/SettingsPage.tsx`

**Interfaces:**
- Consumes: existing `CurrencyRow`, `CurrencyRecord`, `normalizeCurrencyCode`, and `masterDataRepository.saveCurrency(record)`.
- Produces: a four-column currency editor and an internal compatibility symbol chosen by `row.symbol.trim() || normalizedCode`.

- [ ] **Step 1: Write the failing settings tests**

Add a focused test that asserts the visible table contract and update the existing add-currency test:

```tsx
it('removes currency-symbol maintenance while keeping the persisted compatibility value', async () => {
  const repository = createRepository();
  render(<SettingsPage repository={repository} />);
  fireEvent.click(screen.getByRole('button', { name: '币种汇率' }));
  await screen.findByDisplayValue('美元');

  expect(screen.queryByRole('columnheader', { name: '符号' })).not.toBeInTheDocument();
  expect(screen.queryByLabelText('美元符号')).not.toBeInTheDocument();
  expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
    '代码', '币种名称', '人民币/单位', '操作'
  ]);

  fireEvent.click(screen.getByRole('button', { name: '新增币种' }));
  const code = screen.getByLabelText('新币种代码');
  const row = code.closest('tr')!;
  fireEvent.change(code, { target: { value: ' eur ' } });
  fireEvent.change(within(row).getByLabelText('EUR币种名称'), { target: { value: '欧元' } });
  fireEvent.change(within(row).getByLabelText('欧元人民币汇率'), { target: { value: '8.2' } });
  fireEvent.click(within(row).getByRole('button', { name: '保存' }));

  await waitFor(() => expect(repository.saveCurrency).toHaveBeenCalledWith({
    code: 'EUR',
    name: '欧元',
    symbol: 'EUR',
    cnyPerUnit: 8.2,
    enabled: true
  }));
});
```

Update the duplicate-code flow so it no longer searches for or changes `欧元符号`.

- [ ] **Step 2: Run the settings tests and verify RED**

Run:

```powershell
npm.cmd test -- tests/component/SettingsPage.test.tsx
```

Expected: FAIL because the “符号” column and symbol inputs still exist, and new currency saving still requires a nonblank symbol.

- [ ] **Step 3: Implement the four-column editor**

In `CurrencyEditor`:

```tsx
const compatibilitySymbol = row.symbol.trim() || normalizedCode;
const message = !normalizedCode || !row.name.trim()
  ? '请完整填写币种信息'
  : !/^[A-Z]{3,5}$/.test(normalizedCode)
    ? '币种代码请输入3到5位英文字母'
    : duplicate
      ? '币种代码已存在'
      : !Number.isFinite(row.cnyPerUnit) || row.cnyPerUnit <= 0
        ? '汇率必须是大于0的数字'
        : undefined;
```

Save with:

```tsx
await onSave({
  code: normalizedCode,
  name: row.name.trim(),
  symbol: compatibilitySymbol,
  cnyPerUnit: row.cnyPerUnit,
  enabled: row.enabled
});
patch(row.clientKey, {
  code: normalizedCode,
  name: row.name.trim(),
  symbol: compatibilitySymbol,
  persisted: true
});
```

Create new rows with `symbol: ''`, and render:

```tsx
<thead>
  <tr><th>代码</th><th>币种名称</th><th>人民币/单位</th><th>操作</th></tr>
</thead>
```

Remove the symbol `<td>` from every currency row. Do not change the persisted `CurrencyRecord` type or repository validation.

- [ ] **Step 4: Run the settings tests and verify GREEN**

Run:

```powershell
npm.cmd test -- tests/component/SettingsPage.test.tsx
```

Expected: all `SettingsPage` tests pass with no symbol control in the DOM.

- [ ] **Step 5: Commit Task 1**

```powershell
git add tests/component/SettingsPage.test.tsx src/renderer/features/settings/SettingsPage.tsx
git commit -m "feat: remove currency symbol maintenance"
```

---

### Task 2: Render Platform Quotes Without Symbols and Rename the Workbench Section

**Files:**
- Modify: `tests/unit/pricing/format.test.ts`
- Modify: `tests/component/ChannelQuoteCards.test.tsx`
- Modify: `tests/component/PlatformCurrencyTable.test.tsx`
- Modify: `tests/component/PricingResultsWorkspace.test.tsx`
- Modify: `tests/component/WorkbenchPage.test.tsx`
- Modify: `tests/e2e/core-workbench.spec.ts`
- Modify: `tests/e2e/packaged-v2-smoke.spec.ts`
- Modify: `src/renderer/domain/pricing/format.ts`
- Modify: `src/renderer/features/results/quoteDisplay.ts`
- Modify: `src/renderer/features/results/ChannelQuoteCards.tsx`
- Modify: `src/renderer/features/results/PlatformCurrencyTable.tsx`
- Modify: `src/renderer/features/workbench/PricingResultsWorkspace.tsx`
- Modify: `src/renderer/features/workbench/WorkbenchPage.tsx`

**Interfaces:**
- Produces: `formatQuote(value: number): string`.
- Produces: `DisplayCurrency { code: string }`.
- Consumes: platform quote numbers already calculated at full precision.

- [ ] **Step 1: Write the failing quote-format tests**

Replace the symbol expectations with:

```ts
it.each([
  ['CNY', '1,234.50'],
  ['USD', '1,234.50'],
  ['JPY', '1,234.50'],
  ['KRW', '1,234.50']
])('formats %s platform quotes without a currency symbol', (_currency, expected) => {
  expect(formatQuote(1234.5)).toBe(expected);
});
```

For channel cards assert exact texts:

```tsx
expect(within(ctrip).getByText('CNY 519.51')).toBeVisible();
expect(within(ctrip).getByText('USD 71.17')).toHaveClass('is-usd');
expect(within(ctrip).getByText('JPY 10,131.00')).toHaveClass('is-jpy');
expect(within(ctrip).getByText('KRW 98,370.00')).toHaveClass('is-krw');
expect(ctrip).not.toHaveTextContent(/[¥$₩]/);
```

Change all `ChannelQuoteCards`, `PlatformCurrencyTable`, and `PricingResultsWorkspace`
display-currency fixtures from `{ code, symbol }` to `{ code }`. This is a display-layer
type change only; pricing-input fixtures keep their persisted `symbol`.

For `PlatformCurrencyTable` expect:

```tsx
expect(screen.getByText('812.20')).toBeVisible();
expect(screen.getByText('111.26')).toBeVisible();
expect(screen.getByText('16,575.41')).toBeVisible();
expect(screen.getByText('156,192.31')).toBeVisible();
expect(screen.queryByText(/[¥$₩฿]/)).not.toBeInTheDocument();
```

Change heading tests to:

```tsx
expect(screen.getByRole('heading', { name: '多平台对应卖价' })).toBeVisible();
expect(screen.queryByRole('heading', { name: '不同渠道对应卖价' })).not.toBeInTheDocument();
```

- [ ] **Step 2: Run the focused quote tests and verify RED**

Run:

```powershell
npm.cmd test -- tests/unit/pricing/format.test.ts tests/component/ChannelQuoteCards.test.tsx tests/component/PlatformCurrencyTable.test.tsx tests/component/PricingResultsWorkspace.test.tsx tests/component/WorkbenchPage.test.tsx
```

Expected: FAIL on current symbol-prefixed values, current `DisplayCurrency` shape, and the old heading.

- [ ] **Step 3: Implement symbol-free display contracts**

Change `formatQuote` to:

```ts
export function formatQuote(value: number): string {
  return new Intl.NumberFormat('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(value);
}
```

Change the display contract:

```ts
export interface DisplayCurrency {
  code: string;
}

export const defaultCurrencies: DisplayCurrency[] = [
  { code: 'CNY' },
  { code: 'USD' },
  { code: 'JPY' },
  { code: 'KRW' }
];
```

Normalize only `code`, always keeping canonical CNY first.

In `ChannelQuoteCards`, render:

```tsx
{`CNY ${formatQuote(cnyPrice)}`}
```

and:

```tsx
const text = typeof value === 'number' && Number.isFinite(value)
  ? `${code} ${formatQuote(value)}`
  : `${code} 报价不可用`;
```

In `PlatformCurrencyTable`, render `formatQuote(price)` with no symbol argument.

Update the workbench mapping to pass only `{ code }` into display components. Keep `symbol` in pricing inputs.

Replace the live heading with:

```tsx
<h3 id="channel-quotes-title">多平台对应卖价</h3>
```

Update the packaged smoke heading list to expect `多平台对应卖价`.

- [ ] **Step 4: Run focused tests and verify GREEN**

Run the same focused command from Step 2.

Expected: all focused tests pass, quote values retain two decimals, and currency-tone classes remain unchanged.

- [ ] **Step 5: Commit Task 2**

```powershell
git add tests/unit/pricing/format.test.ts tests/component/ChannelQuoteCards.test.tsx tests/component/PlatformCurrencyTable.test.tsx tests/component/PricingResultsWorkspace.test.tsx tests/component/WorkbenchPage.test.tsx tests/e2e/core-workbench.spec.ts tests/e2e/packaged-v2-smoke.spec.ts src/renderer/domain/pricing/format.ts src/renderer/features/results/quoteDisplay.ts src/renderer/features/results/ChannelQuoteCards.tsx src/renderer/features/results/PlatformCurrencyTable.tsx src/renderer/features/workbench/PricingResultsWorkspace.tsx src/renderer/features/workbench/WorkbenchPage.tsx
git commit -m "feat: remove symbols from platform quotes"
```

---

### Task 3: Remove Symbols From Historical Product Details

**Files:**
- Modify: `tests/component/ProductDetailPage.test.tsx`
- Modify: `src/renderer/features/products/ProductDetailPage.tsx`

**Interfaces:**
- Consumes: historical `PricingVersionRecord.inputs.currencies` with legacy `symbol` fields.
- Produces: a two-column currency snapshot table: `币种`, `每单位折合人民币`, with platform quote columns rendered by `PlatformCurrencyTable`.

- [ ] **Step 1: Write the failing historical-detail test**

Update the read-only version assertions:

```tsx
expect(within(readonly).queryByRole('columnheader', { name: '符号' })).not.toBeInTheDocument();
expect(within(readonly).getByRole('row', { name: 'EUR 8.25 CNY' })).toBeVisible();
expect(within(readonly).getByRole('row', { name: /历史 OTA 23\.00% .*107\.04/ })).toBeVisible();
expect(within(readonly)).not.toHaveTextContent('€107.04');
```

Keep the existing fixed-net-price and tier-result assertions unchanged because this task only removes symbols from currency maintenance and platform quote presentation.

- [ ] **Step 2: Run the historical-detail test and verify RED**

Run:

```powershell
npm.cmd test -- tests/component/ProductDetailPage.test.tsx
```

Expected: FAIL because the currency snapshot still renders the `符号` column and the platform table still uses configured symbols.

- [ ] **Step 3: Implement symbol-free history UI**

Render the snapshot table as:

```tsx
<table>
  <thead><tr><th>币种</th><th>每单位折合人民币</th></tr></thead>
  <tbody>
    {readonlyVersion.inputs.currencies.map((currency) => (
      <tr key={currency.code}>
        <td>{currency.code}</td>
        <td>{currency.cnyPerUnit} CNY</td>
      </tr>
    ))}
  </tbody>
</table>
```

Pass display currencies as:

```tsx
currencies={readonlyVersion.inputs.currencies
  .filter(({ code }) => code.trim().toUpperCase() !== 'CNY')
  .map(({ code }) => ({ code: code.trim().toUpperCase() }))}
```

- [ ] **Step 4: Run the historical-detail test and verify GREEN**

Run:

```powershell
npm.cmd test -- tests/component/ProductDetailPage.test.tsx
```

Expected: all product-detail tests pass and historical symbol data remains readable but hidden.

- [ ] **Step 5: Commit Task 3**

```powershell
git add tests/component/ProductDetailPage.test.tsx src/renderer/features/products/ProductDetailPage.tsx
git commit -m "feat: hide symbols in historical quotes"
```

---

### Task 4: Add Electron Visual and Interaction Acceptance

**Files:**
- Modify: `tests/e2e/workbench-layout.spec.ts`
- Modify: `design-qa.md`
- Create: `artifacts/design-qa/settings-currency-no-symbol.png`
- Modify: `artifacts/design-qa/workbench-v2-1280x720.png`
- Modify: `artifacts/design-qa/workbench-v2-1600.png`
- Modify: `artifacts/design-qa/workbench-v2-1920.png`

**Interfaces:**
- Consumes: real Settings and Workbench routes in the Electron renderer.
- Produces: DOM measurements, console evidence, and screenshots at the existing acceptance viewports.

- [ ] **Step 1: Add failing Electron assertions**

Before returning from settings to the workbench, open the currency tab and assert:

```ts
await page.getByRole('button', { name: '币种汇率' }).click();
const currencyTable = page.getByRole('table');
await expect(currencyTable.getByRole('columnheader')).toHaveCount(4);
await expect(currencyTable.getByRole('columnheader', { name: '符号' })).toHaveCount(0);
await expect(page.getByLabel('美元符号')).toHaveCount(0);
```

In the 1280px workbench state assert:

```ts
await expect(page.getByRole('heading', { name: '多平台对应卖价' })).toBeVisible();
await expect(page.locator('.channel-quotes')).not.toContainText(/[¥$₩]/);
```

- [ ] **Step 2: Run the focused Electron test and verify RED**

Run:

```powershell
npx.cmd playwright test tests/e2e/workbench-layout.spec.ts
```

Expected: FAIL because the settings table still has five columns, symbol controls still exist, and the old heading/symbol values remain.

- [ ] **Step 3: Capture final visual evidence**

After Tasks 1–3 are green:

```ts
await page.locator('.settings-panel').screenshot({
  path: path.join(screenshotDirectory, 'settings-currency-no-symbol.png')
});
```

Keep the existing 1280×720, 1600×900, and 1920×1080 screenshots. Record:

- four settings columns and no oversized empty region;
- channel quote title “多平台对应卖价”;
- no `¥`, `$`, or `₩` inside `.channel-quotes`;
- existing `is-usd`, `is-jpy`, `is-krw` classes remain visible;
- document horizontal overflow is 0;
- minimum visible font size is at least 12px;
- browser console warning/error list is empty.

- [ ] **Step 4: Run Electron visual acceptance and verify GREEN**

Run:

```powershell
npx.cmd playwright test tests/e2e/workbench-layout.spec.ts
```

Expected: `1 passed`, screenshots refreshed, and the logged console problem array is `[]`.

- [ ] **Step 5: Update the design QA report**

Add a dated section to `design-qa.md` with the measured settings column count, workbench heading, symbol absence, viewport results, and:

```text
Final result: passed.
```

- [ ] **Step 6: Commit Task 4**

```powershell
git add tests/e2e/workbench-layout.spec.ts design-qa.md artifacts/design-qa/settings-currency-no-symbol.png artifacts/design-qa/workbench-v2-1280x720.png artifacts/design-qa/workbench-v2-1600.png artifacts/design-qa/workbench-v2-1920.png
git commit -m "test: verify symbol-free pricing UI"
```

---

### Task 5: Full Verification and Windows Delivery

**Files:**
- Modify: `docs/acceptance/2026-07-21-acceptance-checklist.md`
- Verify: `release/旅游商品核价工具-Setup-0.1.0.exe`
- Verify: `release/旅游商品核价工具-Portable-0.1.0.exe`
- Verify: `release/win-unpacked/resources/app.asar`

**Interfaces:**
- Consumes: the fully implemented and committed source tree.
- Produces: fresh Windows binaries, hashes, package-content evidence, and ordinary Portable startup evidence.

- [ ] **Step 1: Run the complete source verification**

Run:

```powershell
npm.cmd run check
npm.cmd run build
npx.cmd playwright test
```

Expected: TypeScript and all Vitest tests pass; all default Playwright tests pass with only the opt-in packaged V2 smoke skipped.

- [ ] **Step 2: Search for stale user-facing copy**

Run:

```powershell
rg -n "不同渠道对应卖价|>符号<|符号.*人民币/单位" src tests
```

Expected: no live UI occurrence of the old heading or currency symbol column. Compatibility-only TypeScript fields and fixtures may still contain the property name `symbol`.

- [ ] **Step 3: Build fresh Windows packages**

Run:

```powershell
npm.cmd run dist:win
powershell -ExecutionPolicy Bypass -File scripts\verify-package.ps1
```

Expected: fresh x64 Setup, Portable, `win-unpacked`, and verified artifact sizes.

- [ ] **Step 4: Inspect fresh `app.asar`**

Extract/read the renderer JS and CSS and assert:

```json
{
  "hasNewHeading": true,
  "hasOldHeading": false,
  "hasSettingsSymbolLabel": false
}
```

Also confirm the current asset filenames, package timestamp, byte size, and SHA-256.

- [ ] **Step 5: Run ordinary packaged Portable smoke**

Run outside the restricted process sandbox:

```powershell
$env:RUN_PACKAGED_V2_SMOKE='1'
npx.cmd playwright test tests/e2e/packaged-v2-smoke.spec.ts
```

Expected: `1 passed`, app URL points to `resources/app.asar/dist/index.html`, both workbench stages exist, “多平台对应卖价” is visible, and `consoleProblems=[]`.

- [ ] **Step 6: Update acceptance evidence**

Append a 2026-07-29 currency-symbol-removal section to the acceptance checklist with:

- exact test counts;
- focused Electron visual result;
- Setup/Portable/app.asar timestamps, sizes, SHA-256 values, and Authenticode status;
- `app.asar` string checks;
- packaged Portable smoke result;
- statement that the internal compatibility field remains and calculations are unchanged.

- [ ] **Step 7: Run final diff checks and commit**

Run:

```powershell
git diff --check
git status --short
```

Review only intended files, then:

```powershell
git add docs/acceptance/2026-07-21-acceptance-checklist.md
git commit -m "docs: record symbol-free release acceptance"
```

Do not push.
