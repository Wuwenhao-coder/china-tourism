# Tour Pricing Export and Windows Package Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Export complete Excel pricing workbooks, connect safe native file dialogs, produce installer and portable Windows builds, and verify all 18 specification acceptance checks.

**Architecture:** Build Excel files from immutable pricing-version snapshots in a pure renderer module, transfer bytes through a narrowly typed preload bridge, and use Electron Builder for NSIS and portable artifacts. Verify development, production bundle, packaged executable, import/export, and restart persistence separately.

**Tech Stack:** Phase 1–2 stack plus ExcelJS 4.4.0 and Electron Builder 26.15.3.

## Global Constraints

- Phase 1 and phase 2 completion gates must pass before this plan starts.
- Excel exports contain product/version information, three-season costs, tier profit, season comparison, platform/currency quotes, and pricing parameters.
- Excel numeric cells retain full precision; number formats create whole-yuan Section 3 and two-decimal Section 4 display.
- File dialogs only expose user-selected paths through preload IPC; renderer code receives no Node.js filesystem access.
- Produce both an NSIS installer and a portable executable for Windows x64.
- Temporary visual-companion files, authentication logs, local databases, releases, and test output are excluded from Git.
- Use `npm.cmd` in PowerShell commands.

---

## File Structure

- `src/renderer/export/excel/buildPricingWorkbook.ts`: pure ExcelJS workbook creation from one immutable version snapshot.
- `src/renderer/export/excel/styles.ts`: shared workbook colors, fonts, borders, widths, and number formats.
- `src/shared/contracts.ts`: typed save/open IPC payloads.
- `src/main/ipc/fileDialogs.ts`: native open/save dialog and byte write/read handlers.
- `src/preload/index.ts`: safe file API exposure.
- `src/renderer/features/export/ExportActions.tsx`: scheme/backup/Excel export actions.
- `electron-builder.yml`: Windows installer and portable configuration.
- `scripts/verify-package.ps1`: artifact existence, size, and launch smoke checks.
- `tests/unit/export/buildPricingWorkbook.test.ts`: workbook contents and number-format tests.
- `tests/e2e/export-files.spec.ts`: native save and exported-file checks.
- `tests/e2e/packaged-app.spec.ts`: packaged executable startup and persistence check.
- `README.md`: installation, first-use, backup, and update instructions.

### Task 1: Excel Workbook Model and Six Required Sheets

**Files:**
- Create: `src/renderer/export/excel/styles.ts`
- Create: `src/renderer/export/excel/buildPricingWorkbook.ts`
- Create: `tests/fixtures/exportInput.ts`
- Create: `tests/unit/export/buildPricingWorkbook.test.ts`
- Modify: `package.json`

**Interfaces:**
- Consumes: `ProductRecord`, `PricingVersionRecord`, three-season `PricingResult` objects, and master-data snapshots.
- Produces: `buildPricingWorkbook(input): Promise<Uint8Array>`.

- [ ] **Step 1: Install ExcelJS and write a failing workbook test**

Run: `npm.cmd install exceljs@4.4.0`

```ts
// tests/fixtures/exportInput.ts
import type { WorkbookExportInput } from '../../src/renderer/export/excel/buildPricingWorkbook';
const input = {
  capacity: 22, customMaxSellable: 20, season: 'peak' as const, benchmarkPax: 10,
  pricingMode: { kind: 'markup' as const, rate: 0.2 },
  costs: [
    { id: 'fixed', name: '固定成本', billingRule: 'fixed' as const, quantity: 1, prices: { low: 2800, peak: 3000, superPeak: 3400 } },
    { id: 'variable', name: '人均成本', billingRule: 'perTraveler' as const, quantity: 1, prices: { low: 235, peak: 255, superPeak: 285 } }
  ],
  platforms: [{ id: 'direct', name: '直销', feeRate: 0 }, { id: 'klook', name: 'Klook', feeRate: 0.18 }],
  currencies: [{ code: 'USD', symbol: '$', cnyPerUnit: 7.3 }, { code: 'JPY', symbol: '¥', cnyPerUnit: 0.049 }, { code: 'KRW', symbol: '₩', cnyPerUnit: 0.0052 }]
};
const result = {
  maxSellable: 20, benchmarkUnitCost: 555, netUnitQuote: 666, breakEvenPax: 8,
  tiers: [{ pax: 1, totalCost: 3255, unitCost: 3255, netRevenue: 666, profit: -2589, status: 'loss' as const }, { pax: 8, totalCost: 5040, unitCost: 630, netRevenue: 5328, profit: 288, status: 'profit' as const }],
  platforms: [
    { id: 'direct', name: '直销', feeRate: 0, cnyPrice: 666, currencyPrices: { USD: 91.2328767, JPY: 13591.8367, KRW: 128076.9231 } },
    { id: 'klook', name: 'Klook', feeRate: 0.18, cnyPrice: 812.19512195, currencyPrices: { USD: 111.2596, JPY: 16575.41065, KRW: 156191.3696 } }
  ]
};
export const FIXTURE_EXPORT_INPUT: WorkbookExportInput = {
  product: { id: 'p1', code: 'SH-DT-001', name: '上海市区精品一日游', tags: [], archivedAt: null, createdAt: '2026-07-21T00:00:00.000Z', updatedAt: '2026-07-21T00:00:00.000Z' },
  version: { id: 'v1', productId: 'p1', versionNumber: 1, name: '初始核价', description: '', createdAt: '2026-07-21T00:00:00.000Z', schemaVersion: 1, inputs: input, results: result },
  seasonResults: { low: result, peak: result, superPeak: result }
};
```

```ts
// tests/unit/export/buildPricingWorkbook.test.ts
import ExcelJS from 'exceljs';
import { expect, it } from 'vitest';
import { buildPricingWorkbook } from '../../../src/renderer/export/excel/buildPricingWorkbook';
import { FIXTURE_EXPORT_INPUT } from '../../fixtures/exportInput';

it('creates six required sheets with numeric precision and display formats', async () => {
  const bytes = await buildPricingWorkbook(globalThis.structuredClone(FIXTURE_EXPORT_INPUT));
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes);
  expect(workbook.worksheets.map(x => x.name)).toEqual(['产品与版本信息','三季成本明细','人数档盈亏','三季对比','多平台多币种报价','核价参数']);
  expect(workbook.getWorksheet('人数档盈亏')!.getCell('C3').numFmt).toBe('¥#,##0');
  expect(workbook.getWorksheet('多平台多币种报价')!.getCell('C3').numFmt).toBe('¥#,##0.00');
});
```

- [ ] **Step 2: Run the workbook test and verify failure**

Run: `npm.cmd test -- tests/unit/export/buildPricingWorkbook.test.ts`

Expected: FAIL because `buildPricingWorkbook` does not exist.

- [ ] **Step 3: Implement styles and workbook builder**

```ts
// src/renderer/export/excel/styles.ts
export const excelStyles = {
  titleFill: 'FF172033', headerFill: 'FFEAF0F8', accentFill: 'FFE8F8F2',
  titleFont: { color: { argb: 'FFFFFFFF' }, bold: true, size: 14 },
  headerFont: { color: { argb: 'FF172033' }, bold: true },
  wholeCny: '¥#,##0;[Red]-¥#,##0', quoteCny: '¥#,##0.00;[Red]-¥#,##0.00', number2: '#,##0.00;[Red]-#,##0.00'
} as const;
```

`buildPricingWorkbook` must create the six sheets in the tested order, freeze each header row, apply filters to tabular sheets, write dates as Excel dates, write amounts as numbers rather than strings, set whole-yuan formats only on tier-result presentation cells, and set two-decimal formats on platform/currency quote cells.

```ts
// src/renderer/export/excel/buildPricingWorkbook.ts
import ExcelJS from 'exceljs';
import { excelStyles } from './styles';
import type { PricingVersionRecord, ProductRecord } from '../../domain/library/types';
export interface WorkbookExportInput { product: ProductRecord; version: PricingVersionRecord; seasonResults: Record<'low' | 'peak' | 'superPeak', PricingVersionRecord['results']> }
export async function buildPricingWorkbook(input: WorkbookExportInput): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  const names = ['产品与版本信息','三季成本明细','人数档盈亏','三季对比','多平台多币种报价','核价参数'] as const;
  for (const name of names) workbook.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
  workbook.getWorksheet(names[0])!.addRows([['产品名称',input.product.name],['产品编号',input.product.code],['版本',`V${input.version.versionNumber}`],['版本名称',input.version.name],['保存时间',new Date(input.version.createdAt)]]);
  const costs = workbook.getWorksheet(names[1])!; costs.addRow(['项目','计费规则','数量','淡季','旺季','极旺季']); input.version.inputs.costs.forEach(x => costs.addRow([x.name,x.billingRule,x.quantity,x.prices.low,x.prices.peak,x.prices.superPeak]));
  const tiers = workbook.getWorksheet(names[2])!; tiers.addRow(['游客数','总成本','人均成本','扣平台后总收入','总利润']); input.version.results.tiers.forEach(x => tiers.addRow([x.pax,x.totalCost,x.unitCost,x.netRevenue,x.profit])); ['B','C','D','E'].forEach(c => tiers.getColumn(c).numFmt = excelStyles.wholeCny);
  const compare = workbook.getWorksheet(names[3])!; compare.addRow(['季节','基准人均成本','平台前人均报价','保本人数','满载利润']); (['low','peak','superPeak'] as const).forEach(s => { const r=input.seasonResults[s]; compare.addRow([s,r.benchmarkUnitCost,r.netUnitQuote,r.breakEvenPax,r.tiers.at(-1)?.profit ?? 0]); });
  const quotes = workbook.getWorksheet(names[4])!; quotes.addRow(['平台','费率','CNY','USD','JPY','KRW']); input.version.results.platforms.forEach(x => quotes.addRow([x.name,x.feeRate,x.cnyPrice,x.currencyPrices.USD,x.currencyPrices.JPY,x.currencyPrices.KRW])); ['C','D','E','F'].forEach(c => quotes.getColumn(c).numFmt = c === 'C' ? excelStyles.quoteCny : excelStyles.number2);
  workbook.getWorksheet(names[5])!.addRows([['车型核载人数',input.version.inputs.capacity],['最大可售人数',input.version.results.maxSellable],['定价基准人数',input.version.inputs.benchmarkPax],['季节',input.version.inputs.season],['定价方式',input.version.inputs.pricingMode.kind]]);
  for (const sheet of workbook.worksheets) {
    sheet.getRow(1).font = excelStyles.headerFont;
    sheet.columns.forEach(column => column.width = 18);
    if (sheet.columnCount > 1 && sheet.rowCount > 1) sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: sheet.columnCount } };
  }
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}
```

- [ ] **Step 4: Run export tests and inspect a generated workbook**

Run: `npm.cmd test -- tests/unit/export/buildPricingWorkbook.test.ts && npm.cmd check`

Expected: six sheets, typed numeric cells, formulas/values, number formats, widths, frozen headers, and Chinese labels pass.

- [ ] **Step 5: Commit**

```powershell
git add package.json package-lock.json src/renderer/export tests/unit/export
git commit -m "feat: export complete pricing workbook"
```

### Task 2: Safe Native File Dialog Bridge

**Files:**
- Modify: `src/shared/contracts.ts`
- Create: `src/main/ipc/fileDialogs.ts`
- Modify: `src/main/main.ts`
- Modify: `src/preload/index.ts`
- Create: `src/renderer/features/export/ExportActions.tsx`
- Create: `tests/unit/main/fileDialogs.test.ts`
- Create: `tests/component/ExportActions.test.tsx`

**Interfaces:**
- Consumes: Excel bytes, product package JSON, and backup JSON.
- Produces: `window.appApi.saveFile(request)`, `openTextFile(request)`, and UI export actions.

- [ ] **Step 1: Write failing bridge contract tests**

```ts
// tests/unit/main/fileDialogs.test.ts
import { expect, it, vi } from 'vitest';
import { writeSelectedFile } from '../../../src/main/ipc/fileDialogs';
it('does not write when the save dialog is cancelled', async () => {
  const write = vi.fn();
  const result = await writeSelectedFile({ canceled: true }, new Uint8Array([1, 2]), write);
  expect(result).toEqual({ canceled: true });
  expect(write).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Run bridge tests and verify failure**

Run: `npm.cmd test -- tests/unit/main/fileDialogs.test.ts tests/component/ExportActions.test.tsx`

Expected: FAIL because the bridge and export actions do not exist.

- [ ] **Step 3: Implement narrow file contracts and handlers**

```ts
// additions to src/shared/contracts.ts
export interface SaveFileRequest { defaultName: string; filters: { name: string; extensions: string[] }[]; data: Uint8Array }
export interface OpenTextFileRequest { filters: { name: string; extensions: string[] }[] }
export interface FileResult { canceled: boolean; filePath?: string }
export interface AppApi {
  getAppVersion(): Promise<string>;
  saveFile(request: SaveFileRequest): Promise<FileResult>;
  openTextFile(request: OpenTextFileRequest): Promise<{ canceled: boolean; filePath?: string; text?: string }>;
}
```

```ts
// src/main/ipc/fileDialogs.ts
import { dialog } from 'electron';
import { readFile, writeFile } from 'node:fs/promises';
import type { OpenTextFileRequest, SaveFileRequest } from '../../shared/contracts';
export async function saveFile(request: SaveFileRequest) {
  const selected = await dialog.showSaveDialog({ defaultPath: request.defaultName, filters: request.filters });
  return writeSelectedFile(selected, request.data, writeFile);
}
export async function writeSelectedFile(selected: { canceled: boolean; filePath?: string }, data: Uint8Array, writer: (path: string, data: Uint8Array) => Promise<unknown>) {
  if (selected.canceled || !selected.filePath) return { canceled: true };
  await writer(selected.filePath, data);
  return { canceled: false, filePath: selected.filePath };
}
export async function openTextFile(request: OpenTextFileRequest) {
  const selected = await dialog.showOpenDialog({ properties: ['openFile'], filters: request.filters });
  if (selected.canceled || !selected.filePaths[0]) return { canceled: true };
  const filePath = selected.filePaths[0];
  return { canceled: false, filePath, text: await readFile(filePath, 'utf8') };
}
```

- [ ] **Step 4: Wire preload/UI and run security checks**

The preload bridge must expose only the three typed methods. The renderer must not import `electron`, `node:fs`, or `node:path`. `ExportActions` must generate bytes/text before calling the bridge and display saved/cancelled/error feedback in Chinese.

Run: `npm.cmd test -- tests/unit/main tests/component/ExportActions.test.tsx && npm.cmd check`

Expected: cancel, successful save, open validation, and renderer isolation tests pass.

- [ ] **Step 5: Commit**

```powershell
git add src/main src/preload src/shared src/renderer/features/export tests
git commit -m "feat: add safe native file export bridge"
```

### Task 3: Installer and Portable Windows Builds

**Files:**
- Create: `electron-builder.yml`
- Modify: `package.json`
- Modify: `.gitignore`
- Create: `scripts/verify-package.ps1`
- Create: `tests/e2e/packaged-app.spec.ts`

**Interfaces:**
- Consumes: production renderer/main/preload bundles.
- Produces: `release/旅游商品核价工具-Setup-<version>.exe` and `release/旅游商品核价工具-Portable-<version>.exe`.

- [ ] **Step 1: Add packaging dependencies and failing artifact verification**

Run: `npm.cmd install -D electron-builder@26.15.3`

```powershell
# scripts/verify-package.ps1
$ErrorActionPreference = 'Stop'
$release = Join-Path $PSScriptRoot '..\release'
$installer = Get-ChildItem -LiteralPath $release -Filter '旅游商品核价工具-Setup-*.exe' | Select-Object -First 1
$portable = Get-ChildItem -LiteralPath $release -Filter '旅游商品核价工具-Portable-*.exe' | Select-Object -First 1
if (-not $installer) { throw 'Missing NSIS installer artifact' }
if (-not $portable) { throw 'Missing portable artifact' }
if ($installer.Length -lt 10MB -or $portable.Length -lt 10MB) { throw 'Packaged artifact is unexpectedly small' }
Write-Output "Verified $($installer.Name) and $($portable.Name)"
```

- [ ] **Step 2: Run verifier and confirm failure before packaging**

Run: `powershell -ExecutionPolicy Bypass -File scripts/verify-package.ps1`

Expected: FAIL with `Missing NSIS installer artifact`.

- [ ] **Step 3: Configure Electron Builder and scripts**

```yaml
# electron-builder.yml
appId: com.wuwenhao.chinatourism.pricing
productName: 旅游商品核价工具
directories:
  output: release
files:
  - dist/**
  - dist-electron/**
  - package.json
asar: true
win:
  target:
    - target: nsis
      arch: [x64]
    - target: portable
      arch: [x64]
  artifactName: 旅游商品核价工具-Setup-${version}.${ext}
nsis:
  oneClick: false
  allowToChangeInstallationDirectory: true
  createDesktopShortcut: true
  createStartMenuShortcut: true
portable:
  artifactName: 旅游商品核价工具-Portable-${version}.exe
```

Add scripts: `"dist:win": "npm run build && electron-builder --win x64"` and ignore `release/`, `test-results/`, `playwright-report/`, `*.tourplan`, and `*.tourbackup`.

- [ ] **Step 4: Build, verify, and launch packaged app test**

Run: `npm.cmd run dist:win && powershell -ExecutionPolicy Bypass -File scripts/verify-package.ps1 && npm.cmd test:e2e -- tests/e2e/packaged-app.spec.ts`

Expected: installer and portable artifacts exist, verifier passes, and the portable app opens the 核价工作台 with no development server.

- [ ] **Step 5: Commit**

```powershell
git add package.json package-lock.json electron-builder.yml .gitignore scripts tests/e2e/packaged-app.spec.ts
git commit -m "build: package Windows installer and portable app"
```

### Task 4: User Guide and Full Acceptance Run

**Files:**
- Create: `README.md`
- Create: `docs/acceptance/2026-07-21-acceptance-checklist.md`
- Create: `tests/e2e/export-files.spec.ts`
- Modify: `package.json`

**Interfaces:**
- Consumes: all completed features and package artifacts.
- Produces: user-operable installation/backup instructions and evidence for all 18 specification acceptance checks.

- [ ] **Step 1: Write the export end-to-end scenario**

```ts
// tests/e2e/export-files.spec.ts
import { test, expect } from '@playwright/test';
import { _electron as electron } from 'playwright';
import { mkdir, stat } from 'node:fs/promises';
import path from 'node:path';
test('exports a readable six-sheet Excel workbook', async () => {
  const output = path.join(process.cwd(), 'test-results', 'pricing-export.xlsx');
  await mkdir(path.dirname(output), { recursive: true });
  const app = await electron.launch({ args: ['dist-electron/main.js'] });
  await app.evaluate(async ({ dialog }, filePath) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath }); }, output);
  const page = await app.firstWindow();
  await page.getByRole('button', { name: '新建产品' }).click();
  await page.getByLabel('产品编号').fill('SH-DT-001');
  await page.getByLabel('产品名称').fill('上海市区精品一日游');
  await page.getByRole('button', { name: '保存为新版本' }).click();
  await page.getByLabel('版本名称').fill('导出测试');
  await page.getByRole('button', { name: '确认保存' }).click();
  await page.getByRole('button', { name: '导出Excel' }).click();
  await expect(page.getByText('Excel核价表已保存')).toBeVisible();
  expect((await stat(output)).size).toBeGreaterThan(1000);
  await app.close();
});
```

- [ ] **Step 2: Create the exact user guide sections**

`README.md` must contain: 安装版使用、免安装版使用、首次设置车型/平台/汇率、新建产品、保存新版本、导入同事方案、导出Excel、导出全部备份、恢复备份、升级前备份、数据保存位置、常见中文错误提示.

- [ ] **Step 3: Execute the 18 acceptance checks from the approved specification**

Run: `npm.cmd check && npm.cmd build && npm.cmd test:e2e && npm.cmd run dist:win && powershell -ExecutionPolicy Bypass -File scripts/verify-package.ps1`

Expected: all automated checks pass. Record each specification item as `通过`, with the command/test name or a screenshot filename in `docs/acceptance/2026-07-21-acceptance-checklist.md`.

- [ ] **Step 4: Test installation on a clean Windows user profile**

Install the NSIS artifact, create a product and V1, close the app, reopen it, verify V1 persists, export a `.tourplan` and `.xlsx`, uninstall, run the portable artifact, import the `.tourplan`, and verify the same break-even result. Record artifact names, SHA-256 hashes, and pass/fail evidence in the acceptance checklist.

- [ ] **Step 5: Commit final documentation and acceptance evidence**

```powershell
git add README.md docs/acceptance tests/e2e package.json package-lock.json
git commit -m "docs: add user guide and acceptance evidence"
```

## Phase 3 Completion Gate

Run: `npm.cmd check && npm.cmd build && npm.cmd test:e2e && npm.cmd run dist:win && powershell -ExecutionPolicy Bypass -File scripts/verify-package.ps1`

Expected: all checks pass; the installer and portable executable work without a development environment; Excel and plan-package exchange match the approved calculations; every acceptance item contains recorded evidence.
