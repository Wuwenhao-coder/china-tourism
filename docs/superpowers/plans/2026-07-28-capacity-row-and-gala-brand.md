# Capacity Row Alignment and Gala Brand Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Align the four “行程与人数” controls, place the calculation-range text to the right of the maximum-sellable input, and replace the sidebar wordmark “乐达” with “Gala”.

**Architecture:** Preserve the existing four-column `form-grid` and all pricing state. Add one focused wrapper around the maximum-sellable input and its existing dynamic help text, style that wrapper responsively, and change only the sidebar wordmark text.

**Tech Stack:** React 19, TypeScript 7, CSS Grid, Vitest, Testing Library, Vite, Playwright, Electron Builder.

## Global Constraints

- Keep “选择车型”“车型核载人数”“最大可售人数”“定价基准人数” as four equal-width fields on desktop.
- Do not change pricing formulas, validation rules, data persistence, or error messages.
- Display “计算范围：1～N人” to the right of the maximum-sellable input on desktop.
- Allow the range text to wrap below the input when available width is insufficient.
- Replace only the sidebar wordmark “乐达” with “Gala”; keep “入境游核价” unchanged.
- Rebuild both Windows installer and portable packages after verification.

---

### Task 1: Lock the requested DOM behavior with failing component tests

**Files:**
- Modify: `tests/component/WorkbenchPage.test.tsx`
- Modify: `tests/component/App.test.tsx`

**Interfaces:**
- Consumes: `WorkbenchPage`, `App`, existing accessible labels and range copy.
- Produces: regression coverage for `.capacity-control-row` and the `Gala` wordmark.

- [ ] **Step 1: Add the failing range-row assertion**

Add this assertion to the existing `defaults 22 seats to 20 and accepts a lower custom sellable limit` test after the range text is visible:

```tsx
const maxSellableInput = screen.getByLabelText('最大可售人数');
const capacityRow = screen.getByText('计算范围：1～16人').closest('.capacity-control-row');
expect(capacityRow).not.toBeNull();
expect(capacityRow).toContainElement(maxSellableInput);
```

- [ ] **Step 2: Add the failing brand assertion**

Extend `opens on the pricing workbench` in `tests/component/App.test.tsx`:

```tsx
expect(screen.getByText('Gala')).toBeVisible();
expect(screen.queryByText('乐达')).not.toBeInTheDocument();
expect(screen.getByText('入境游核价')).toBeVisible();
```

- [ ] **Step 3: Run the focused tests and verify RED**

Run:

```powershell
npm.cmd test -- tests/component/WorkbenchPage.test.tsx tests/component/App.test.tsx
```

Expected: failures because `.capacity-control-row` does not exist and the sidebar still renders “乐达”.

### Task 2: Implement the aligned control row and Gala wordmark

**Files:**
- Modify: `src/renderer/features/workbench/WorkbenchPage.tsx`
- Modify: `src/renderer/styles/app.css`
- Modify: `src/renderer/App.tsx`
- Test: `tests/component/WorkbenchPage.test.tsx`
- Test: `tests/component/App.test.tsx`

**Interfaces:**
- Consumes: existing `capacityError`, `maxSellableError`, `maxSellable`, and `maxSellableText` values.
- Produces: `.capacity-control-row` and `.capacity-range` presentation hooks; visible `Gala` wordmark.

- [ ] **Step 1: Wrap the maximum-sellable input and range help**

Replace the maximum-sellable field body with:

```tsx
<label>
  最大可售人数
  <span className="capacity-control-row">
    <input
      aria-label="最大可售人数"
      inputMode="numeric"
      value={maxSellableText}
      onChange={(event) => updateMax(event.target.value)}
    />
    <span className="field-help capacity-range">
      {capacityError || maxSellableError ? '计算范围：—' : `计算范围：1～${maxSellable}人`}
    </span>
  </span>
  {maxSellableError && <span className="field-error" role="alert">{maxSellableError}</span>}
</label>
```

- [ ] **Step 2: Add responsive CSS**

Add near `.field-help`:

```css
.capacity-control-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) max-content;
  align-items: center;
  gap: 10px;
}
.capacity-range { white-space: nowrap; }

@media (max-width: 720px) {
  .capacity-control-row { grid-template-columns: 1fr; }
}
```

- [ ] **Step 3: Replace the sidebar wordmark**

In `src/renderer/App.tsx`, change:

```tsx
<div className="brand"><span>乐达</span><strong>入境游核价</strong></div>
```

to:

```tsx
<div className="brand"><span>Gala</span><strong>入境游核价</strong></div>
```

- [ ] **Step 4: Run focused tests and verify GREEN**

Run:

```powershell
npm.cmd test -- tests/component/WorkbenchPage.test.tsx tests/component/App.test.tsx
```

Expected: both test files pass.

- [ ] **Step 5: Run the full check**

Run:

```powershell
npm.cmd run check
```

Expected: TypeScript compilation passes and all Vitest tests pass.

- [ ] **Step 6: Commit the implementation**

```powershell
git add src/renderer/features/workbench/WorkbenchPage.tsx src/renderer/styles/app.css src/renderer/App.tsx tests/component/WorkbenchPage.test.tsx tests/component/App.test.tsx
git commit -m "fix: align capacity controls and update Gala branding"
```

### Task 3: Perform visual QA against the supplied screenshot

**Files:**
- Create: `design-qa.md`
- Create locally: implementation screenshots under `artifacts/design-qa/`

**Interfaces:**
- Consumes: source screenshot `C:\Users\20050\AppData\Local\Temp\codex-clipboard-d7203c39-ab69-47ab-bfd6-4a2fb48fc5b2.png`.
- Produces: browser-rendered desktop and narrow-width evidence plus a passing `design-qa.md`.

- [ ] **Step 1: Start the existing Vite app**

Run:

```powershell
npm.cmd run dev -- --host 127.0.0.1 --port 4173 --strictPort
```

- [ ] **Step 2: Capture the desktop state**

Open the local app in the Codex in-app browser at the same visible workbench state as the supplied screenshot. Capture a desktop viewport that clearly shows all four fields.

- [ ] **Step 3: Capture the responsive state**

Narrow the browser below 720 px and verify that the calculation range moves below the input without horizontal overflow or clipping.

- [ ] **Step 4: Compare source and implementation evidence**

Create a side-by-side comparison containing the supplied screenshot and the latest desktop implementation screenshot. Check typography, spacing/alignment, color tokens, copy, and asset quality. Confirm the four input controls share one baseline and that `Gala` is visible in the sidebar.

- [ ] **Step 5: Write the QA report**

Create `design-qa.md` containing:

```markdown
source visual truth path: C:\Users\20050\AppData\Local\Temp\codex-clipboard-d7203c39-ab69-47ab-bfd6-4a2fb48fc5b2.png
implementation screenshot path: artifacts/design-qa/capacity-row-desktop.png
responsive screenshot path: artifacts/design-qa/capacity-row-narrow.png
state: pricing workbench, default data
final result: passed
```

Include viewport sizes, pixel dimensions, focused-region evidence, console-error check, and any comparison iteration history. Use `final result: blocked` instead if any P0/P1/P2 issue remains.

- [ ] **Step 6: Commit the QA evidence**

```powershell
git add design-qa.md artifacts/design-qa
git commit -m "test: record capacity row visual QA"
```

### Task 4: Rebuild distributable Windows packages

**Files:**
- Regenerate ignored output under: `release/`

**Interfaces:**
- Consumes: verified source at the current branch head.
- Produces: `旅游商品核价工具-Setup-0.1.0.exe` and `旅游商品核价工具-Portable-0.1.0.exe`.

- [ ] **Step 1: Build both Windows packages**

Run:

```powershell
npm.cmd run dist:win
```

Expected: Electron Builder exits with code 0 and refreshes both executable files.

- [ ] **Step 2: Verify package files and signatures**

Run:

```powershell
Get-Item release\旅游商品核价工具-Setup-0.1.0.exe, release\旅游商品核价工具-Portable-0.1.0.exe |
  Select-Object FullName, Length, LastWriteTime
Get-AuthenticodeSignature release\旅游商品核价工具-Setup-0.1.0.exe, release\旅游商品核价工具-Portable-0.1.0.exe |
  Select-Object Path, Status
```

Expected: both files exist with fresh timestamps. Signature status remains `NotSigned` until a trusted code-signing certificate is configured.

- [ ] **Step 3: Confirm a clean tracked worktree**

Run:

```powershell
git status -sb
```

Expected: no uncommitted tracked changes; ignored `release/` output does not appear.
