# Core Task 5 Report — Settings and Pricing Workbench UI

## Status

Complete. Task 5 is implemented in the designated worktree. No result table or product-library functionality was added.

## TDD evidence

### RED

- Added `tests/component/WorkbenchPage.test.tsx` and `tests/component/SettingsPage.test.tsx` before production components existed.
- Ran `npm.cmd test -- tests/component/SettingsPage.test.tsx tests/component/WorkbenchPage.test.tsx`.
- Expected failure observed: Vite could not resolve `SettingsPage` or `WorkbenchPage`; 2 test files failed with 0 tests collected because both feature modules were absent.
- After App expectations were changed to the real pages, `tests/component/App.test.tsx` failed because the settings view still rendered only the placeholder heading. The first App integration attempt also exposed an IndexedDB-missing crash in jsdom; the repository-loading effects were then made failure-safe.

### GREEN

- The two requested component suites pass: 2 files, 8 tests.
- App integration passes: 2 tests.
- Full suite passes: 8 files, 68 tests.

## UI and state changes

- Replaced App placeholders with a Chinese, non-technical workbench and base-data settings interface.
- Added four settings tabs: 车型、成本项目、平台费率、币种汇率.
- Each settings tab supports list, inline edit/save, add, and non-destructive disable through `masterDataRepository`.
- Platform fee and other saved master-data fields show validation errors in the edited row.
- Added a reducer-style pricing draft hook that safely returns `null` instead of leaking an invalid calculation or `NaN` when the domain calculator rejects draft input.
- Default capacity is 22 and default maximum sellable is 20; capacity changes reset the default to capacity minus 2, while the operator can lower it manually.
- Benchmark pax is explicitly selected from the current sellable range.
- Added low/peak/super-peak season controls and three seasonal price inputs for each cost.
- Cost rows support fixed and per-traveler billing.
- Selecting a vehicle replaces the single `vehicle-cost` row and never appends another one. Manual seasonal vehicle price changes show `已覆盖车型价格`.
- Added `按成本加价` and `固定平台前净价` modes with inline invalid-input messages and no rendered `NaN`.
- Repository-load errors are contained so the workbench remains usable with defaults if local storage is temporarily unavailable.

## Verification

- `git diff --check` — pass.
- `npm.cmd test -- tests/component/SettingsPage.test.tsx tests/component/WorkbenchPage.test.tsx` — pass, 8/8.
- `npm.cmd run check` — pass, TypeScript plus 68/68 tests.
- `npm.cmd run build` — pass, renderer/main/preload production bundles created successfully.
- Note: the brief's literal `npm.cmd check` is not a valid npm subcommand for this package; the package script was run correctly as `npm.cmd run check`.

## Commit

- `28d6ce3 feat: add pricing workbench inputs`

## Attention points

- Task 5 intentionally stops at validated input orchestration. It does not render the pricing result table and does not implement a product library; those remain for later tasks.
- Settings use non-destructive disable rather than physical deletion, matching the repository contract.
- Existing domain error strings outside this task remain unchanged; the new user-facing UI text is clear Chinese.
