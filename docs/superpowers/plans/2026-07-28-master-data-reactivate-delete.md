# 基础资料恢复与删除功能实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为车型、成本项目、平台费率和非 CNY 币种增加“停用 ↔ 恢复可用”和永久删除能力，同时保护人民币基准币种及历史产品版本。

**Architecture:** 保留现有 IndexedDB/Dexie 数据结构和 `enabled` 字段，在 `masterDataRepository` 增加显式状态设置与删除方法；设置页面为四类行增加持久化状态元数据，统一渲染保存、状态切换和删除操作。历史核价版本继续使用已保存快照，不建立或删除任何与基础资料的外键关联。

**Tech Stack:** Electron、React 19、TypeScript、Dexie、Vitest、Testing Library、fake-indexeddb

## Global Constraints

- 车型、成本项目、平台费率和非 CNY 币种均支持停用、恢复可用和永久删除。
- 删除已保存资料前必须二次确认，确认文案包含资料类型和资料名称，并说明不可恢复。
- 未保存的新行直接从界面移除，不弹确认且不调用数据库删除方法。
- 删除基础资料不得级联删除产品或历史核价版本。
- CNY 必须始终唯一、启用、汇率为 1，且不可停用、不可删除。
- 状态或删除操作失败时保留数据库与界面的原状态，并显示中文行内错误。
- 不新增数据库版本、不改变现有表结构、不增加第三方依赖。

---

## 文件结构

- `src/renderer/db/masterDataRepository.ts`
  - 四类基础资料的验证、保存、状态设置和永久删除。
  - CNY 的仓库层防御性保护。
- `src/renderer/features/settings/SettingsPage.tsx`
  - 四类基础资料的持久化状态、按钮行为、确认提示和行内错误。
  - 继续使用现有四个编辑器和共享 `RowActions`，不进行无关页面重构。
- `tests/unit/db/masterDataRepository.test.ts`
  - 仓库层状态切换、删除、CNY 保护及历史版本不受影响的测试。
- `tests/component/SettingsPage.test.tsx`
  - 四个页签的按钮切换、确认删除、未保存行移除和失败状态测试。

---

### Task 1: 增加仓库层状态设置与删除接口

**Files:**
- Modify: `src/renderer/db/masterDataRepository.ts:60-108`
- Test: `tests/unit/db/masterDataRepository.test.ts:1-184`

**Interfaces:**
- Produces:
  - `setVehicleEnabled(id: string, enabled: boolean): Promise<number>`
  - `deleteVehicle(id: string): Promise<void>`
  - `setCostTemplateEnabled(id: string, enabled: boolean): Promise<number>`
  - `deleteCostTemplate(id: string): Promise<void>`
  - `setPlatformEnabled(id: string, enabled: boolean): Promise<number>`
  - `deletePlatform(id: string): Promise<void>`
  - `setCurrencyEnabled(code: string, enabled: boolean): Promise<number>`
  - `deleteCurrency(code: string): Promise<void>`
- Replaces:
  - `disableVehicle`
  - `disableCostTemplate`
  - `disablePlatform`
  - `disableCurrency`

- [ ] **Step 1: 写入仓库层失败测试**

在 `tests/unit/db/masterDataRepository.test.ts` 中把原有“只能停用”测试替换为状态双向切换和删除测试，并补充 CNY 与历史快照测试。新增导入：

```ts
import { calculatePricing } from '../../../src/renderer/domain/pricing/calculator';
import { productRepository } from '../../../src/renderer/db/productRepository';
import { versionRepository } from '../../../src/renderer/db/versionRepository';
import { FIXTURE_EXPORT_INPUT } from '../../fixtures/exportInput';
```

将原 CNY 保护断言改为新接口：

```ts
await expect(masterDataRepository.setCurrencyEnabled('cny', false))
  .rejects.toThrow('CNY is reserved and immutable');
await expect(masterDataRepository.deleteCurrency('cny'))
  .rejects.toThrow('CNY is reserved and immutable');
```

新增测试：

```ts
it('can disable and reactivate every mutable master-data record', async () => {
  await masterDataRepository.saveVehicle({
    id: 'van7',
    name: '7-seat van',
    capacity: 7,
    prices: { low: 800, peak: 900, superPeak: 1000 },
    enabled: true
  });

  await masterDataRepository.setVehicleEnabled('van7', false);
  await masterDataRepository.setCostTemplateEnabled('cost-1', false);
  await masterDataRepository.setPlatformEnabled('direct', false);
  await masterDataRepository.setCurrencyEnabled('USD', false);

  expect(await db.vehicles.get('van7')).toMatchObject({ enabled: false });
  expect(await db.costTemplates.get('cost-1')).toMatchObject({ enabled: false });
  expect(await db.platforms.get('direct')).toMatchObject({ enabled: false });
  expect(await db.currencies.get('USD')).toMatchObject({ enabled: false });

  await masterDataRepository.setVehicleEnabled('van7', true);
  await masterDataRepository.setCostTemplateEnabled('cost-1', true);
  await masterDataRepository.setPlatformEnabled('direct', true);
  await masterDataRepository.setCurrencyEnabled('USD', true);

  expect(await db.vehicles.get('van7')).toMatchObject({ enabled: true });
  expect(await db.costTemplates.get('cost-1')).toMatchObject({ enabled: true });
  expect(await db.platforms.get('direct')).toMatchObject({ enabled: true });
  expect(await db.currencies.get('USD')).toMatchObject({ enabled: true });
});

it('permanently deletes each mutable master-data record', async () => {
  await masterDataRepository.saveVehicle({
    id: 'van7',
    name: '7-seat van',
    capacity: 7,
    prices: { low: 800, peak: 900, superPeak: 1000 },
    enabled: true
  });

  await masterDataRepository.deleteVehicle('van7');
  await masterDataRepository.deleteCostTemplate('cost-1');
  await masterDataRepository.deletePlatform('direct');
  await masterDataRepository.deleteCurrency('USD');

  expect(await db.vehicles.get('van7')).toBeUndefined();
  expect(await db.costTemplates.get('cost-1')).toBeUndefined();
  expect(await db.platforms.get('direct')).toBeUndefined();
  expect(await db.currencies.get('USD')).toBeUndefined();
  expect(await db.currencies.get('CNY')).toMatchObject({ enabled: true, cnyPerUnit: 1 });
});

it('does not remove an immutable product snapshot when master data is deleted', async () => {
  const product = await productRepository.create({
    code: 'MASTER-SNAPSHOT',
    name: 'Master data snapshot',
    tags: []
  });
  const inputs = structuredClone(FIXTURE_EXPORT_INPUT.version.inputs);
  const version = await versionRepository.saveSnapshot(
    product.id,
    'Before deletion',
    inputs,
    calculatePricing(inputs)
  );

  await masterDataRepository.deleteCostTemplate('cost-1');
  await masterDataRepository.deletePlatform('direct');
  await masterDataRepository.deleteCurrency('USD');

  expect(await versionRepository.get(version.id)).toMatchObject({
    id: version.id,
    productId: product.id,
    inputs
  });
});
```

- [ ] **Step 2: 运行仓库测试并确认按预期失败**

Run:

```powershell
npm.cmd test -- tests/unit/db/masterDataRepository.test.ts
```

Expected: FAIL，错误明确指出 `setVehicleEnabled`、`deleteVehicle` 等新方法不存在；不能是导入、语法或测试环境错误。

- [ ] **Step 3: 实现最小仓库接口**

在 `masterDataRepository.ts` 中增加统一的 CNY 保护函数：

```ts
function assertMutableCurrency(code: string): string {
  const normalized = normalizeCurrencyCode(code);
  if (normalized === CANONICAL_CNY.code) {
    throw new Error('CNY is reserved and immutable');
  }
  return normalized;
}
```

把四个 `disable*` 方法替换为显式状态设置和删除方法：

```ts
setVehicleEnabled: (id: string, enabled: boolean) =>
  db.vehicles.update(id, { enabled }),
async deleteVehicle(id: string): Promise<void> {
  await db.vehicles.delete(id);
},

setCostTemplateEnabled: (id: string, enabled: boolean) =>
  db.costTemplates.update(id, { enabled }),
async deleteCostTemplate(id: string): Promise<void> {
  await db.costTemplates.delete(id);
},

setPlatformEnabled: (id: string, enabled: boolean) =>
  db.platforms.update(id, { enabled }),
async deletePlatform(id: string): Promise<void> {
  await db.platforms.delete(id);
},

setCurrencyEnabled: (code: string, enabled: boolean) =>
  db.currencies.update(assertMutableCurrency(code), { enabled }),
async deleteCurrency(code: string): Promise<void> {
  await db.currencies.delete(assertMutableCurrency(code));
}
```

在 `saveCurrency` 中继续保留现有 CNY 校验；不改变数据库 schema 和 populate/migration 逻辑。

- [ ] **Step 4: 运行仓库测试并确认通过**

Run:

```powershell
npm.cmd test -- tests/unit/db/masterDataRepository.test.ts
```

Expected: PASS，仓库测试全部通过。

- [ ] **Step 5: 提交仓库层改动**

```powershell
git add src/renderer/db/masterDataRepository.ts tests/unit/db/masterDataRepository.test.ts
git commit -m "feat: add master data state and delete operations"
```

---

### Task 2: 在设置页面实现停用与恢复可用

**Files:**
- Modify: `src/renderer/features/settings/SettingsPage.tsx:7-198`
- Test: `tests/component/SettingsPage.test.tsx:7-206`

**Interfaces:**
- Consumes: Task 1 的八个 `set*Enabled` / `delete*` 仓库方法。
- Produces:
  - `EditableRow<T> = T & { persisted: boolean }`
  - 四类编辑器都通过 `onSetEnabled(row, enabled)` 更新状态。
  - `RowActions` 根据 `row.enabled` 显示“停用”或“恢复可用”。

- [ ] **Step 1: 更新测试仓库并写入状态切换失败测试**

将 `createRepository()` 中四个 `disable*` mock 替换为：

```ts
setVehicleEnabled: vi.fn(async (_id: string, _enabled: boolean) => 1),
deleteVehicle: vi.fn(async (_id: string) => undefined),
setCostTemplateEnabled: vi.fn(async (_id: string, _enabled: boolean) => 1),
deleteCostTemplate: vi.fn(async (_id: string) => undefined),
setPlatformEnabled: vi.fn(async (_id: string, _enabled: boolean) => 1),
deletePlatform: vi.fn(async (_id: string) => undefined),
setCurrencyEnabled: vi.fn(async (_code: string, _enabled: boolean) => 1),
deleteCurrency: vi.fn(async (_code: string) => undefined)
```

把原 `can disable a master-data row` 测试改为：

```ts
it('can disable and reactivate a persisted master-data row', async () => {
  const repository = createRepository();
  render(<SettingsPage repository={repository} />);
  const row = (await screen.findByDisplayValue('22座中巴')).closest('tr')!;

  fireEvent.click(within(row).getByRole('button', { name: '停用' }));
  await waitFor(() =>
    expect(repository.setVehicleEnabled).toHaveBeenCalledWith('bus-22', false)
  );
  expect(within(row).getByRole('button', { name: '恢复可用' })).toBeVisible();

  fireEvent.click(within(row).getByRole('button', { name: '恢复可用' }));
  await waitFor(() =>
    expect(repository.setVehicleEnabled).toHaveBeenCalledWith('bus-22', true)
  );
  expect(within(row).getByRole('button', { name: '停用' })).toBeVisible();
});
```

新增恢复失败测试：

```ts
it('keeps a disabled row disabled when reactivation fails', async () => {
  const repository = createRepository();
  repository.listVehicles.mockResolvedValue([
    {
      id: 'bus-22',
      name: '22座中巴',
      capacity: 22,
      prices: { low: 1600, peak: 1800, superPeak: 2200 },
      enabled: false
    }
  ]);
  repository.setVehicleEnabled.mockRejectedValueOnce(new Error('磁盘不可用'));
  render(<SettingsPage repository={repository} />);
  const row = (await screen.findByDisplayValue('22座中巴')).closest('tr')!;

  fireEvent.click(within(row).getByRole('button', { name: '恢复可用' }));

  expect(await within(row).findByRole('alert')).toHaveTextContent('恢复失败：磁盘不可用');
  expect(within(row).getByRole('button', { name: '恢复可用' })).toBeVisible();
});
```

- [ ] **Step 2: 运行组件测试并确认按预期失败**

Run:

```powershell
npm.cmd test -- tests/component/SettingsPage.test.tsx
```

Expected: FAIL，页面仍调用旧 `disable*` 接口，且停用后没有“恢复可用”按钮。

- [ ] **Step 3: 增加可编辑行持久化状态**

在 `SettingsPage.tsx` 中定义：

```ts
type EditableRow<T extends object> = T & { persisted: boolean };
type VehicleRow = EditableRow<VehicleRecord>;
type CostTemplateRow = EditableRow<CostTemplateRecord>;
type PlatformRow = EditableRow<PlatformRecord>;
type CurrencyRow = EditableRow<CurrencyRecord> & { clientKey: string };

function stripPersisted<T extends object>(row: EditableRow<T>): T {
  const { persisted: _persisted, ...record } = row;
  return record as T;
}
```

把车型、成本项目和平台的 React state 改为对应行类型。加载仓库数据时添加 `persisted: true`；新增行添加 `persisted: false`。每个编辑器保存成功后把当前行改为 `persisted: true`，传给仓库保存方法前使用 `stripPersisted(row)`，避免把 UI 元数据写入 IndexedDB。

货币继续显式构造 `CurrencyRecord` 保存，保存成功后保留现有 `persisted: true` 更新。

- [ ] **Step 4: 替换页面仓库接口和状态操作**

将 `SettingsRepository` 改为 Task 1 的八个新接口。把编辑器属性改为：

```ts
interface EditorProps<T> {
  rows: T[];
  errors: Record<string, string>;
  onRows(rows: T[]): void;
  onError(key: string, message?: string): void;
  onSave(row: T): Promise<void>;
  onSetEnabled(row: T, enabled: boolean): Promise<void>;
  onDelete(row: T): Promise<void>;
}
```

页面传入的车型状态切换示例：

```tsx
onSetEnabled={async (row, enabled) => {
  await repository.setVehicleEnabled(row.id, enabled);
  setVehicles((current) => setRowEnabled(current, row.id, enabled));
}}
```

其他三类分别使用 `setCostTemplateEnabled`、`setPlatformEnabled`、`setCurrencyEnabled`。新增通用状态更新函数：

```ts
function setRowEnabled<T extends { enabled: boolean }>(
  rows: T[],
  id: string,
  enabled: boolean,
  key: keyof T = 'id' as keyof T
): T[] {
  return rows.map((row) => row[key] === id ? { ...row, enabled } : row);
}
```

编辑器状态操作根据目标状态选择中文动作名：

```ts
const setEnabled = async (row: VehicleRow) => {
  const enabled = !row.enabled;
  const label = enabled ? '恢复' : '停用';
  await runAction(
    `vehicle:${row.id}`,
    label,
    onError,
    () => onSetEnabled(row, enabled)
  );
};
```

把 `runAction` 的标签类型扩大为：

```ts
type ActionLabel = '保存' | '停用' | '恢复' | '删除';
```

- [ ] **Step 5: 更新共享状态按钮**

将 `RowActions` 的状态部分改为真实按钮：

```tsx
<button
  type="button"
  className={row.enabled ? 'text-button danger' : 'text-button'}
  onClick={() => void onSetEnabled()}
>
  {row.enabled ? '停用' : '恢复可用'}
</button>
```

保留“保存”按钮；Task 3 再加入删除按钮。CNY 继续只渲染“基准币种”。

- [ ] **Step 6: 运行组件测试并确认通过**

Run:

```powershell
npm.cmd test -- tests/component/SettingsPage.test.tsx
```

Expected: PASS，停用/恢复按钮测试和既有保存校验测试全部通过。

- [ ] **Step 7: 提交状态切换改动**

```powershell
git add src/renderer/features/settings/SettingsPage.tsx tests/component/SettingsPage.test.tsx
git commit -m "feat: reactivate disabled master data"
```

---

### Task 3: 为四类资料增加安全删除

**Files:**
- Modify: `src/renderer/features/settings/SettingsPage.tsx:70-215`
- Test: `tests/component/SettingsPage.test.tsx:7-260`

**Interfaces:**
- Consumes: Task 1 的四个 `delete*` 仓库方法和 Task 2 的 `persisted` 行元数据。
- Produces:
  - 已保存记录：确认后调用仓库并移除行。
  - 未保存记录：直接移除行，不确认、不调用仓库。
  - CNY：无删除入口。

- [ ] **Step 1: 写入已保存记录删除的失败测试**

在测试文件顶部加入：

```ts
import { afterEach } from 'vitest';

afterEach(() => {
  vi.restoreAllMocks();
});
```

新增车型确认测试：

```ts
it('requires confirmation before deleting a persisted vehicle', async () => {
  const repository = createRepository();
  const confirm = vi.spyOn(window, 'confirm');
  confirm.mockReturnValueOnce(false).mockReturnValueOnce(true);
  render(<SettingsPage repository={repository} />);
  const row = (await screen.findByDisplayValue('22座中巴')).closest('tr')!;

  fireEvent.click(within(row).getByRole('button', { name: '删除' }));
  expect(confirm).toHaveBeenCalledWith('确认永久删除车型“22座中巴”吗？删除后无法恢复。');
  expect(repository.deleteVehicle).not.toHaveBeenCalled();
  expect(screen.getByDisplayValue('22座中巴')).toBeVisible();

  fireEvent.click(within(row).getByRole('button', { name: '删除' }));
  await waitFor(() => expect(repository.deleteVehicle).toHaveBeenCalledWith('bus-22'));
  expect(screen.queryByDisplayValue('22座中巴')).not.toBeInTheDocument();
});
```

新增其余三类删除测试：

```ts
it.each([
  {
    tab: '成本项目',
    value: '导游费',
    type: '成本项目',
    deleteMock: 'deleteCostTemplate',
    id: 'guide'
  },
  {
    tab: '平台费率',
    value: 'Klook',
    type: '平台',
    deleteMock: 'deletePlatform',
    id: 'klook'
  },
  {
    tab: '币种汇率',
    value: '美元',
    type: '币种',
    deleteMock: 'deleteCurrency',
    id: 'USD'
  }
] as const)(
  'deletes a persisted $type after confirmation',
  async ({ tab, value, type, deleteMock, id }) => {
    const repository = createRepository();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<SettingsPage repository={repository} />);
    fireEvent.click(screen.getByRole('button', { name: tab }));
    const row = (await screen.findByDisplayValue(value)).closest('tr')!;

    fireEvent.click(within(row).getByRole('button', { name: '删除' }));

    await waitFor(() => expect(repository[deleteMock]).toHaveBeenCalledWith(id));
    expect(window.confirm).toHaveBeenCalledWith(
      `确认永久删除${type}“${value}”吗？删除后无法恢复。`
    );
    expect(screen.queryByDisplayValue(value)).not.toBeInTheDocument();
  }
);
```

- [ ] **Step 2: 写入未保存行与删除失败的失败测试**

```ts
it('removes an unsaved row without confirmation or repository deletion', async () => {
  const repository = createRepository();
  const confirm = vi.spyOn(window, 'confirm');
  render(<SettingsPage repository={repository} />);
  fireEvent.click(screen.getByRole('button', { name: '新增车型' }));
  const row = screen.getByDisplayValue('新车型').closest('tr')!;

  fireEvent.click(within(row).getByRole('button', { name: '删除' }));

  expect(confirm).not.toHaveBeenCalled();
  expect(repository.deleteVehicle).not.toHaveBeenCalled();
  expect(screen.queryByDisplayValue('新车型')).not.toBeInTheDocument();
});

it('keeps a persisted row when repository deletion fails', async () => {
  const repository = createRepository();
  repository.deleteVehicle.mockRejectedValueOnce(new Error('磁盘不可用'));
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  render(<SettingsPage repository={repository} />);
  const row = (await screen.findByDisplayValue('22座中巴')).closest('tr')!;

  fireEvent.click(within(row).getByRole('button', { name: '删除' }));

  expect(await within(row).findByRole('alert')).toHaveTextContent('删除失败：磁盘不可用');
  expect(screen.getByDisplayValue('22座中巴')).toBeVisible();
});
```

扩展 CNY 测试：

```ts
expect(within(cnyRow).queryByRole('button', { name: '恢复可用' })).not.toBeInTheDocument();
expect(within(cnyRow).queryByRole('button', { name: '删除' })).not.toBeInTheDocument();
```

- [ ] **Step 3: 运行组件测试并确认按预期失败**

Run:

```powershell
npm.cmd test -- tests/component/SettingsPage.test.tsx
```

Expected: FAIL，当前 `RowActions` 没有删除按钮，页面也没有删除流程。

- [ ] **Step 4: 实现统一删除流程**

给 `RowActions` 增加 `onDelete`：

```tsx
function RowActions<T extends { enabled: boolean }>({
  row,
  onSave,
  onSetEnabled,
  onDelete
}: {
  row: T;
  onSave(): Promise<void>;
  onSetEnabled(): Promise<void>;
  onDelete(): Promise<void>;
}) {
  return (
    <div className="row-actions">
      <button type="button" onClick={() => void onSave()}>保存</button>
      <button
        type="button"
        className={row.enabled ? 'text-button danger' : 'text-button'}
        onClick={() => void onSetEnabled()}
      >
        {row.enabled ? '停用' : '恢复可用'}
      </button>
      <button
        type="button"
        className="text-button danger"
        onClick={() => void onDelete()}
      >
        删除
      </button>
    </div>
  );
}
```

增加通用确认函数：

```ts
function confirmPermanentDelete(type: string, name: string): boolean {
  return window.confirm(`确认永久删除${type}“${name}”吗？删除后无法恢复。`);
}
```

每个编辑器按自己的 key、类型和名称实现：

```ts
const remove = async (row: VehicleRow) => {
  const key = `vehicle:${row.id}`;
  if (!row.persisted) {
    onError(key);
    onRows(rows.filter((candidate) => candidate.id !== row.id));
    return;
  }
  if (!confirmPermanentDelete('车型', row.name)) return;
  await runAction(key, '删除', onError, () => onDelete(row));
};
```

成本项目使用类型“成本项目”，平台使用“平台”，币种使用“币种”。币种按 `clientKey` 移除本地行；调用仓库时使用已标准化的 `code`。

页面层的车型删除示例：

```tsx
onDelete={async (row) => {
  await repository.deleteVehicle(row.id);
  setVehicles((current) => current.filter((candidate) => candidate.id !== row.id));
}}
```

其余三类分别调用 `deleteCostTemplate`、`deletePlatform`、`deleteCurrency` 并从对应 state 中移除。

- [ ] **Step 5: 运行组件测试并确认通过**

Run:

```powershell
npm.cmd test -- tests/component/SettingsPage.test.tsx
```

Expected: PASS，四个页签的删除、取消、未保存行、失败提示和 CNY 保护测试全部通过。

- [ ] **Step 6: 提交安全删除改动**

```powershell
git add src/renderer/features/settings/SettingsPage.tsx tests/component/SettingsPage.test.tsx
git commit -m "feat: safely delete master data"
```

---

### Task 4: 完整回归验证与验收记录

**Files:**
- Modify only if a real regression is found:
  - `src/renderer/features/settings/SettingsPage.tsx`
  - `src/renderer/db/masterDataRepository.ts`
  - Corresponding failing test file

**Interfaces:**
- Consumes: Tasks 1-3 的完整功能。
- Produces: 编译通过、全部自动化测试通过、干净工作区。

- [ ] **Step 1: 运行类型检查和全部测试**

Run:

```powershell
npm.cmd run check
```

Expected:

```text
Test Files  26 passed
Tests       262+ passed
```

新增测试会使总数高于 262；不得出现失败、未处理 Promise 或 TypeScript 错误。

- [ ] **Step 2: 检查改动范围和格式**

Run:

```powershell
git diff --check
git status -sb
git diff agent/tour-pricing-implementation...HEAD -- src/renderer/db/masterDataRepository.ts src/renderer/features/settings/SettingsPage.tsx tests/unit/db/masterDataRepository.test.ts tests/component/SettingsPage.test.tsx
```

Expected: `git diff --check` 无输出；只有本计划范围内的源文件、测试和设计/计划文档发生变化。

- [ ] **Step 3: 按验收行为复核测试名称**

Run:

```powershell
rg -n "reactivate|permanently deletes|confirmation|unsaved row|CNY|deletion fails" tests/unit/db/masterDataRepository.test.ts tests/component/SettingsPage.test.tsx
```

Expected: 能定位状态恢复、四类删除、确认取消、未保存行、删除失败和 CNY 保护的测试。

- [ ] **Step 4: 若 Step 1-3 无新增代码，记录最终提交状态**

Run:

```powershell
git status -sb
git log --oneline --decorate -5
```

Expected: 工作区干净，最近提交依次包含设计说明、仓库状态/删除、界面恢复和界面安全删除。
