# 车辆费用只读字段视觉统一 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将成本项目表中的“车辆费用”显示为与其他成本名称一致、但具有轻量只读区分的字段。

**Architecture:** 保留 `vehicle-cost` 的现有条件分支，只把纯文本替换为受控只读输入框，并通过局部 CSS 类提供浅灰背景。组件测试负责锁定只读语义和样式，Electron 截图负责确认真实表格中的视觉一致性。

**Tech Stack:** React 19、TypeScript、Vitest、Testing Library、Electron、Playwright

## Global Constraints

- 应用版本保持 `0.1.0`。
- 不修改成本计算、车型价格、季节价格、保存逻辑或数据库结构。
- “车辆费用”不可编辑，不增加锁图标、额外标签或新的键盘操作入口。
- 只读字段高度、圆角、边框、内边距和字号与同列输入框一致。
- 只使用浅灰背景区分只读状态，文字保持清晰的深色。

---

### Task 1: 统一车辆费用名称字段

**Files:**
- Modify: `tests/component/CostEditor.test.tsx:16-32`
- Modify: `src/renderer/features/workbench/CostEditor.tsx:101-103`
- Modify: `src/renderer/styles/app.css:94-107`
- Modify: `design-qa.md`
- Update: `artifacts/design-qa/workbench-v2-1280x720.png`

**Interfaces:**
- Consumes: `CostItem.id === 'vehicle-cost'` 的现有只读业务分支。
- Produces: `.cost-name-readonly` 只读字段样式和 `车辆费用名称（只读）` 可访问名称。

- [ ] **Step 1: 写入失败的组件测试**

在 `tests/component/CostEditor.test.tsx` 增加：

```tsx
it('renders the vehicle cost name as a visually unified readonly field', () => {
  const onChange = vi.fn();
  render(<CostEditor items={[vehicleCost]} onChange={onChange} />);

  const field = screen.getByRole('textbox', { name: '车辆费用名称（只读）' });
  expect(field).toHaveValue('车辆费用');
  expect(field).toHaveAttribute('readonly');
  expect(field).toHaveAttribute('tabindex', '-1');
  expect(field).toHaveClass('cost-name-readonly');

  fireEvent.change(field, { target: { value: '其他费用' } });
  expect(onChange).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: 运行测试并确认失败**

Run:

```powershell
npx.cmd vitest run tests/component/CostEditor.test.tsx
```

Expected: FAIL，因为当前 `vehicle-cost` 只渲染普通 `<span>`，不存在只读文本框。

- [ ] **Step 3: 实现最小组件改动**

将 `CostEditor.tsx` 的车辆费用名称分支改为：

```tsx
<input
  aria-label="车辆费用名称（只读）"
  className="cost-name-readonly"
  value={item.name}
  readOnly
  tabIndex={-1}
/>
```

其他成本项目继续使用现有可编辑输入框和校验逻辑。

- [ ] **Step 4: 增加局部只读样式**

在成本表样式附近增加：

```css
.cost-table .cost-name-readonly {
  border-color: #cad4e2;
  color: #24324a;
  background: #f4f6f9;
  cursor: default;
  box-shadow: none;
}
.cost-table .cost-name-readonly:focus {
  border-color: #cad4e2;
  box-shadow: none;
}
```

该输入框继续继承 `.workbench-page input` 的 44px 最小高度、15px 字号，以及全局输入框的圆角和内边距。

- [ ] **Step 5: 运行组件测试和完整检查**

Run:

```powershell
npx.cmd vitest run tests/component/CostEditor.test.tsx
npm.cmd run check
npm.cmd run build
```

Expected:

- `CostEditor` 测试通过。
- 所有正式 Vitest 测试通过。
- TypeScript 与生产构建通过。

- [ ] **Step 6: 完成 Electron 视觉验收**

Run:

```powershell
npx.cmd playwright test tests/e2e/workbench-layout.spec.ts
```

在 1280×720 截图中确认：

- “车辆费用”框体与下一行成本名称输入框的高度、圆角、边框和文字位置一致。
- 浅灰背景只提供轻量只读提示，不产生突兀的禁用效果。
- 成本表横向滚动、两屏结构和 12px 最小字号门槛不回归。

更新：

- `artifacts/design-qa/workbench-v2-1280x720.png`
- `design-qa.md` 中的本轮视觉说明和最终通过结论。

- [ ] **Step 7: 提交实现**

```powershell
git add tests/component/CostEditor.test.tsx src/renderer/features/workbench/CostEditor.tsx src/renderer/styles/app.css artifacts/design-qa/workbench-v2-1280x720.png design-qa.md
git commit -m "fix: unify readonly vehicle cost field"
```
