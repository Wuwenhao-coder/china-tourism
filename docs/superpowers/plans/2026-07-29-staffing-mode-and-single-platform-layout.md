# 人员配置与单平台报价布局 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 增加可保存的“司机＋导游/仅司机”人员配置，并修复单平台报价溢出与多币种不可见。

**Architecture:** 在纯定价领域新增语义化 `StaffingMode` 与安全上限函数，所有计算、校验、迁移和界面共用该函数。工作台只保存人员配置，不保存自由数字形式的预留座位；单平台报价通过状态修饰类使用内容自适应布局，多平台布局保持不变。

**Tech Stack:** Electron 43、React 19、TypeScript 7、Zod 4、Dexie、Vitest、Testing Library、Playwright

## Global Constraints

- `driverGuide` 固定预留 2 座；`driverOnly` 固定预留 1 座。
- 默认与旧数据迁移值均为 `driverGuide`。
- 人员配置决定安全上限，但用户仍可手动调低最大可售人数。
- 人员配置属于核价方案/历史版本，不写入车型基础资料。
- 单平台必须显示 CNY 和所有启用币种，不使用内部滚动隐藏报价。
- 多平台现有布局、定价公式、平台费率、汇率精度和币种底色保持不变。
- 三个 Electron 验收视口为 1280×720、1600×900、1920×1080；最小可见字号不低于 12px。
- 完整检查后只重新打包一次 Windows Setup 与 Portable；不上传 GitHub。

---

### Task 1: 人员配置领域模型与旧数据兼容

**Files:**
- Create: `src/renderer/domain/pricing/staffing.ts`
- Modify: `src/renderer/domain/pricing/capacity.ts`
- Modify: `src/renderer/domain/pricing/calculator.ts`
- Modify: `src/renderer/domain/pricing/validation.ts`
- Modify: `src/renderer/domain/library/schemas.ts`
- Modify: `src/renderer/domain/library/migrations.ts`
- Modify: `src/renderer/domain/library/vehicleSnapshot.ts`
- Test: `tests/unit/pricing/capacity.test.ts`
- Test: `tests/unit/pricing/calculator.test.ts`
- Test: `tests/unit/library/migrations.test.ts`
- Test: `tests/unit/library/planPackage.test.ts`
- Test: `tests/unit/library/fullBackup.test.ts`
- Test: `tests/unit/library/versionRepository.test.ts`
- Test: `tests/unit/db/masterDataRepository.test.ts`
- Modify fixtures: `tests/fixtures/exportInput.ts`
- Modify fixtures: `tests/component/App.test.tsx`
- Modify fixtures: `tests/component/ArchiveActions.test.tsx`
- Modify fixtures: `tests/component/ProductDetailPage.test.tsx`
- Modify fixtures: `tests/component/PricingResultsWorkspace.test.tsx`
- Modify fixtures: `tests/component/TierResultsTable.test.tsx`

**Interfaces:**
- Produces: `type StaffingMode = 'driverGuide' | 'driverOnly'`
- Produces: `reservedSeatsFor(mode: StaffingMode): 1 | 2`
- Produces: `resolveStaffingMaxSellable(capacity: number, mode: StaffingMode): number`
- Changes: `resolveMaxSellable(capacity, staffingMode, customMax?)`
- Changes: `PricingInput.staffingMode: StaffingMode`

- [ ] **Step 1: 写人员配置与容量失败测试**

在 `capacity.test.ts` 增加：

```ts
expect(resolveMaxSellable(14, 'driverGuide')).toBe(12);
expect(resolveMaxSellable(14, 'driverOnly')).toBe(13);
expect(() => resolveMaxSellable(14, 'driverGuide', 13))
  .toThrow('最大可售人数不能超过12人');
expect(resolveMaxSellable(14, 'driverOnly', 10)).toBe(10);
```

在 `calculator.test.ts` 增加 `staffingMode: 'driverGuide'` 到基础输入，并验证
`driverOnly` 生成 13 档。

- [ ] **Step 2: 运行领域测试确认 RED**

Run:

```powershell
npx.cmd vitest run tests/unit/pricing/capacity.test.ts tests/unit/pricing/calculator.test.ts
```

Expected: FAIL，提示 `resolveMaxSellable` 签名不匹配或 `staffingMode` 尚未生效。

- [ ] **Step 3: 新增纯领域实现**

`staffing.ts`：

```ts
export type StaffingMode = 'driverGuide' | 'driverOnly';

export function reservedSeatsFor(mode: StaffingMode): 1 | 2 {
  return mode === 'driverOnly' ? 1 : 2;
}

export function resolveStaffingMaxSellable(
  capacity: number,
  mode: StaffingMode
): number {
  return capacity - reservedSeatsFor(mode);
}
```

`capacity.ts` 使用 `resolveStaffingMaxSellable`：

```ts
export function resolveMaxSellable(
  capacity: number,
  staffingMode: StaffingMode,
  customMax?: number
): number {
  const reservedSeats = reservedSeatsFor(staffingMode);
  if (!Number.isInteger(capacity) || capacity <= reservedSeats) {
    throw new Error(`车型核载人数必须大于${reservedSeats}人`);
  }
  const defaultMax = resolveStaffingMaxSellable(capacity, staffingMode);
  const resolved = customMax ?? defaultMax;
  // 保留现有正整数与上限错误检查。
  return resolved;
}
```

`PricingInput` 增加：

```ts
staffingMode: StaffingMode;
```

所有显式构造 `PricingInput`/`PricingDraft` 的测试夹具同步加入
`staffingMode: 'driverGuide'`；仅专门验证旧数据迁移的原始对象省略该字段。

`calculatePricing` 调用：

```ts
const maxSellable = resolveMaxSellable(
  input.capacity,
  input.staffingMode,
  input.customMaxSellable
);
```

- [ ] **Step 4: 增加迁移与安全校验失败测试**

验证：

```ts
expect(migratePricingInput(legacyInput).staffingMode).toBe('driverGuide');
expect(roundTripped.inputs.staffingMode).toBe('driverOnly');
expect(importedBackup.versions[0]?.inputs.staffingMode).toBe('driverGuide');
```

并增加 `driverOnly` 下 `customMaxSellable = capacity - 1` 可通过快照完整性检查。

- [ ] **Step 5: 运行迁移测试确认 RED**

Run:

```powershell
npx.cmd vitest run tests/unit/library/migrations.test.ts tests/unit/library/planPackage.test.ts tests/unit/library/fullBackup.test.ts tests/unit/library/versionRepository.test.ts
```

Expected: FAIL，旧输入缺少 `staffingMode` 或 `driverOnly` 被旧的减 2 上限拒绝。

- [ ] **Step 6: 实现 schema、迁移和快照兼容**

`schemas.ts`：

```ts
const staffingModeSchema = z.enum(['driverGuide', 'driverOnly'])
  .default('driverGuide');

export const pricingInputSchema = z.object({
  staffingMode: staffingModeSchema,
  // 保留其余字段。
});
```

`migratePricingInput`：

```ts
staffingMode: input.staffingMode ?? 'driverGuide',
```

`migratePricingVersion` 将缺少人员配置加入 `needsMigration`，重新计算结果。

`hasConsistentVehicleSnapshot` 继续要求车型快照的
`defaultMaxSellable === capacity - 2`，但商品最大可售校验改为：

```ts
const safeMax = Math.min(
  resolveStaffingMaxSellable(input.capacity, input.staffingMode),
  PLAN_PACKAGE_V1_LIMITS.maxTiersPerVersion
);
return snapshot.capacity === input.capacity &&
  snapshot.defaultMaxSellable === expectedVehicleDefault &&
  productMax <= safeMax;
```

`pricingBoundsSchema` 增加人员配置并按对应预留座位校验。

- [ ] **Step 7: 运行 Task 1 测试确认 GREEN**

Run:

```powershell
npx.cmd vitest run tests/unit/pricing/capacity.test.ts tests/unit/pricing/calculator.test.ts tests/unit/library/migrations.test.ts tests/unit/library/planPackage.test.ts tests/unit/library/fullBackup.test.ts tests/unit/library/versionRepository.test.ts tests/unit/db/masterDataRepository.test.ts
```

Expected: 所列测试文件全部通过。

- [ ] **Step 8: 提交 Task 1**

```powershell
git add src/renderer/domain/pricing src/renderer/domain/library tests/unit/pricing tests/unit/library
git commit -m "feat: add persisted staffing modes"
```

---

### Task 2: 工作台人数联动、历史详情与导出

**Files:**
- Modify: `src/renderer/features/workbench/usePricingDraft.ts`
- Modify: `src/renderer/features/workbench/WorkbenchPage.tsx`
- Modify: `src/renderer/features/workbench/ItineraryCapacityPanel.tsx`
- Modify: `src/renderer/features/products/ProductDetailPage.tsx`
- Modify: `src/renderer/export/excel/buildPricingWorkbook.ts`
- Modify: `src/renderer/styles/app.css`
- Test: `tests/component/ItineraryCapacityPanel.test.tsx`
- Test: `tests/component/WorkbenchPage.test.tsx`
- Test: `tests/component/ProductDetailPage.test.tsx`
- Test: `tests/unit/export/buildPricingWorkbook.test.ts`

**Interfaces:**
- Consumes: `StaffingMode`, `reservedSeatsFor`, `resolveStaffingMaxSellable`
- Adds props: `staffingMode`, `reservedSeats`, `onStaffingModeChange`
- Produces UI labels: `司机＋导游`, `仅司机`

- [ ] **Step 1: 写工作台联动失败测试**

覆盖：

```ts
expect(screen.getByRole('button', { name: '司机＋导游' }))
  .toHaveAttribute('aria-pressed', 'true');
fireEvent.click(screen.getByRole('button', { name: '仅司机' }));
expect(screen.getByLabelText('最大可售人数')).toHaveValue('13');
expect(screen.getByText('1 预留座位')).toBeVisible();
```

再验证手动调低为 10 后切换模式仍为 10，以及从上限 13 切回减 2 时自动变为 12。

- [ ] **Step 2: 运行组件测试确认 RED**

Run:

```powershell
npx.cmd vitest run tests/component/ItineraryCapacityPanel.test.tsx tests/component/WorkbenchPage.test.tsx
```

Expected: FAIL，人员配置按钮不存在。

- [ ] **Step 3: 实现默认值与工作台联动**

`createDefaultDraft()` 增加：

```ts
staffingMode: 'driverGuide',
```

`WorkbenchPage` 统一计算：

```ts
const safeMaxSellable = Math.min(
  resolveStaffingMaxSellable(draft.capacity, draft.staffingMode),
  PLAN_PACKAGE_V1_LIMITS.maxTiersPerVersion
);
```

新增切换处理：

```ts
const selectStaffingMode = (staffingMode: StaffingMode) => {
  const previousSafeMax = safeMaxSellable;
  const safeMax = Math.min(
    resolveStaffingMaxSellable(draft.capacity, staffingMode),
    PLAN_PACKAGE_V1_LIMITS.maxTiersPerVersion
  );
  const nextMax = maxSellable === previousSafeMax
    ? safeMax
    : Math.min(maxSellable, safeMax);
  setMaxSellableText(String(nextMax));
  setMaxSellableError(null);
  setDraft((current) => ({
    ...current,
    staffingMode,
    customMaxSellable: nextMax,
    benchmarkPax: Math.min(current.benchmarkPax, nextMax)
  }));
};
```

车型选择、手动核载修改、最大可售校验、关系文案和“上限 N”均改用
`safeMaxSellable` 与 `reservedSeatsFor`。

- [ ] **Step 4: 实现两段式人员配置控件**

在 `ItineraryCapacityPanel` 右上角使用现有 `.segmented` 样式：

```tsx
<div className="segmented staffing-mode-switch" aria-label="随车人员配置">
  <button type="button" aria-pressed={staffingMode === 'driverGuide'}>
    司机＋导游
  </button>
  <button type="button" aria-pressed={staffingMode === 'driverOnly'}>
    仅司机
  </button>
</div>
```

窄屏允许换行，不改变四个容量字段的桌面排列。

- [ ] **Step 5: 写历史详情和导出失败测试**

验证历史详情包含：

```ts
expect(screen.getByText('仅司机')).toBeVisible();
expect(screen.getByText('预留 1 座')).toBeVisible();
```

验证 Excel 核价条件包含：

```ts
['随车人员配置', '仅司机']
['预留座位数', 1]
```

- [ ] **Step 6: 实现历史详情和 Excel 导出**

`ProductDetailPage` 使用版本内的 `staffingMode ?? 'driverGuide'` 显示只读人员配置，
最大可售回退值使用对应安全上限。

`buildPricingWorkbook.ts` 在核价条件中写入：

```ts
['随车人员配置', staffingMode === 'driverOnly' ? '仅司机' : '司机＋导游'],
['预留座位数', reservedSeatsFor(staffingMode)],
```

- [ ] **Step 7: 运行 Task 2 测试确认 GREEN**

Run:

```powershell
npx.cmd vitest run tests/component/ItineraryCapacityPanel.test.tsx tests/component/WorkbenchPage.test.tsx tests/component/ProductDetailPage.test.tsx tests/unit/export/buildPricingWorkbook.test.ts
```

Expected: 所列测试文件全部通过。

- [ ] **Step 8: 提交 Task 2**

```powershell
git add src/renderer/features/workbench src/renderer/features/products/ProductDetailPage.tsx src/renderer/export/excel/buildPricingWorkbook.ts src/renderer/styles/app.css tests/component tests/unit/export/buildPricingWorkbook.test.ts
git commit -m "feat: add staffing controls to workbench"
```

---

### Task 3: 单平台报价自适应与多币种可见

**Files:**
- Modify: `src/renderer/features/workbench/PricingResultsWorkspace.tsx`
- Modify: `src/renderer/features/results/ChannelQuoteCards.tsx`
- Modify: `src/renderer/styles/app.css`
- Test: `tests/component/PricingResultsWorkspace.test.tsx`
- Test: `tests/component/ChannelQuoteCards.test.tsx`
- Test: `tests/component/WorkbenchPage.test.tsx`

**Interfaces:**
- Consumes: `platformResultView: 'single' | 'all'`
- Produces class: `.channel-quotes.is-single-platform`
- Keeps: `ChannelQuoteCards` renders CNY plus every normalized enabled currency

- [ ] **Step 1: 写单平台失败测试**

切换“单平台”后验证：

```ts
const quotes = screen.getByRole('region', { name: '多平台对应卖价' });
expect(quotes).toHaveClass('channel-quotes', 'is-single-platform');
expect(within(quotes).getByText('CNY 1,230.95')).toBeVisible();
expect(within(quotes).getByText(/USD /)).toBeVisible();
expect(within(quotes).getByText(/JPY /)).toBeVisible();
expect(within(quotes).getByText(/KRW /)).toBeVisible();
```

- [ ] **Step 2: 运行报价组件测试确认 RED**

Run:

```powershell
npx.cmd vitest run tests/component/PricingResultsWorkspace.test.tsx tests/component/ChannelQuoteCards.test.tsx tests/component/WorkbenchPage.test.tsx
```

Expected: FAIL，缺少 `is-single-platform` 或单平台布局断言未满足。

- [ ] **Step 3: 增加状态修饰类与无溢出布局**

`PricingResultsWorkspace.tsx`：

```tsx
<section
  className={`channel-quotes${platformResultView === 'single' ? ' is-single-platform' : ''}`}
  aria-labelledby="channel-quotes-title"
>
```

`app.css`：

```css
.channel-quotes.is-single-platform .platform-picker {
  width: 100%;
  max-width: 100%;
  margin-bottom: 16px;
}

.channel-quotes.is-single-platform .platform-picker select {
  width: min(100%, 520px);
  max-width: 100%;
}

.channel-quotes.is-single-platform .channel-quote-grid {
  height: auto;
  grid-template-columns: minmax(0, 1fr);
}

.channel-quotes.is-single-platform .channel-quote-card {
  min-height: 0;
}

.channel-quotes.is-single-platform .channel-currency-list {
  margin-top: 0;
}
```

保持 `ChannelQuoteCards` 以 `normalizeDisplayCurrencies` 展示所有启用币种；不新增
内部滚动条。

- [ ] **Step 4: 运行 Task 3 测试确认 GREEN**

Run:

```powershell
npx.cmd vitest run tests/component/PricingResultsWorkspace.test.tsx tests/component/ChannelQuoteCards.test.tsx tests/component/WorkbenchPage.test.tsx
```

Expected: 所列测试文件全部通过。

- [ ] **Step 5: 提交 Task 3**

```powershell
git add src/renderer/features/workbench/PricingResultsWorkspace.tsx src/renderer/features/results/ChannelQuoteCards.tsx src/renderer/styles/app.css tests/component
git commit -m "fix: keep single platform quotes visible"
```

---

### Task 4: Electron 视觉验收、完整检查与 Windows 交付

**Files:**
- Modify: `tests/e2e/workbench-layout.spec.ts`
- Modify: `tests/e2e/core-workbench.spec.ts`
- Modify: `tests/e2e/packaged-v2-smoke.spec.ts`
- Modify: `design-qa.md`
- Create: `artifacts/design-qa/staffing-and-single-platform-1280.png`
- Create: `artifacts/design-qa/staffing-and-single-platform-comparison.png`
- Create: `docs/acceptance/2026-07-29-staffing-and-single-platform.md`

**Interfaces:**
- Verifies labels: `随车人员配置`, `司机＋导游`, `仅司机`
- Verifies single-platform CNY/USD/JPY/KRW visibility
- Verifies package contents and fresh Portable behavior

- [ ] **Step 1: 扩展 Electron 验收**

在真实控件流程中：

1. 选择 14 人车型。
2. 切换“仅司机”，确认上限与最大可售均为 13。
3. 手动调低为 10，确认切换仍保留 10。
4. 进入“单平台”，选择 GYG。
5. 断言 CNY、USD、JPY、KRW 均位于 `.channel-quotes` 可视边界内。
6. 断言平台选择框、报价卡无水平或垂直越界。
7. 三视口均断言页面水平溢出为 0、最小可见字号不低于 12px。

- [ ] **Step 2: 运行聚焦 Electron 测试**

Run:

```powershell
npm.cmd run build
npx.cmd playwright test tests/e2e/core-workbench.spec.ts tests/e2e/workbench-layout.spec.ts
```

Expected: 2/2 通过，控制台问题数组为空。

- [ ] **Step 3: 完成同屏视觉比较**

将用户提供的两张参考截图与 1280×720 实现截图合并为同一比较图，检查：

- 人员配置控件未挤压四个容量字段；
- 单平台选择框与报价卡均在容器内；
- 所有启用币种可见；
- 字号、圆角、颜色和间距与现有工作台一致；
- 不存在 P0、P1、P2 视觉问题。

把测量、截图路径和 `final result: passed` 记录到 `design-qa.md`。

- [ ] **Step 4: 集中运行完整检查**

Run:

```powershell
npm.cmd run check
npx.cmd playwright test
```

Expected: TypeScript、全部 Vitest 与默认 Playwright 流程通过；打包 smoke 按环境变量设计跳过。

- [ ] **Step 5: 只打包一次 Windows 产物**

Run:

```powershell
npm.cmd run dist:win
powershell -ExecutionPolicy Bypass -File scripts\verify-package.ps1
```

Expected: 生成并验证：

- `release\旅游商品核价工具-Setup-0.1.0.exe`
- `release\旅游商品核价工具-Portable-0.1.0.exe`
- `release\win-unpacked\resources\app.asar`

- [ ] **Step 6: 检查 fresh app.asar 并启动 Portable**

直接读取 fresh `app.asar`，确认包含人员配置文案、单平台状态类和多币种报价组件。

Run:

```powershell
$env:RUN_PACKAGED_V2_SMOKE='1'
npx.cmd playwright test tests/e2e/packaged-v2-smoke.spec.ts
```

Expected: 1/1 通过，`consoleProblems=[]`。

- [ ] **Step 7: 记录产物哈希与签名状态**

对 Setup、Portable、`app.asar` 记录生成时间、字节数、SHA-256 和
Authenticode 状态，写入本轮验收文档。

- [ ] **Step 8: 提交验收证据**

```powershell
git add tests/e2e design-qa.md artifacts/design-qa docs/acceptance
git commit -m "test: verify staffing and single platform release"
```
