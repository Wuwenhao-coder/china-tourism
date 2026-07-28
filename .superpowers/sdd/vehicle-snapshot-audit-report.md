# Vehicle Snapshot Audit Report

## Outcome

**DONE**

- Base: `a8a346d45d21662d10caeffb59bff3250e928c2f`
- Implementation commit: `a5c4e21`
- Scope: immutable vehicle snapshot integrity, deterministic legacy migration, complete version detail, and complete typed Excel audit export
- Packaging: initial implementation did not regenerate artifacts; the post-approval release refresh below supersedes that initial artifact status

## Exact invariant

For every modern saved/imported version that contains `vehicleSnapshot`:

1. `vehicleSnapshot.capacity === inputs.capacity`.
2. `vehicleSnapshot.defaultMaxSellable === min(inputs.capacity - 2, 500)`.
3. The effective product-specific maximum (`inputs.customMaxSellable`, or the vehicle default when omitted) cannot exceed `vehicleSnapshot.defaultMaxSellable`; it may be lower without changing the immutable vehicle default.
4. `vehicleSnapshot.prices.low/peak/superPeak` are the original selected vehicle master prices. They are intentionally independent of cost rows, because a product-specific vehicle-cost override may differ.

The integrity check compares only the integer capacity/default relationships. It does not compare floating-point price values across snapshot and cost rows, so harmless representation differences and intentional product overrides are preserved.

## RED evidence

Command:

```text
npm.cmd test -- tests/unit/library/planPackage.test.ts tests/unit/library/fullBackup.test.ts tests/unit/library/versionRepository.test.ts tests/component/ProductDetailPage.test.tsx tests/unit/export/buildPricingWorkbook.test.ts
```

Initial result: **FAIL**, 5 files; **6 failed / 76 passed**.

Expected failures proved the missing behavior:

- contradictory modern plan-package capacity/default snapshots were accepted and written;
- contradictory modern backup snapshots were restored;
- contradictory repository snapshots were saved;
- version detail did not show the complete immutable audit record;
- Excel did not export the complete vehicle record or typed numeric audit cells.

## GREEN evidence

The same focused command after implementation: **PASS**, 5 files; **82/82 tests**.

Coverage includes:

- valid modern capacity/default consistency;
- lower product maximum accepted while the vehicle default remains unchanged;
- product-specific vehicle cost prices, including floating-point representation, preserved independently from master snapshot prices;
- contradictory plan, backup, and repository snapshots rejected with a clear Chinese integrity error before any write;
- legacy v1 snapshot derivation from saved capacity, product maximum, and vehicle-cost prices;
- complete UI name, ID, capacity, default maximum, and original three-season prices;
- complete Excel values and numeric cell types.

## Migration behavior

- Valid v1 plans/backups/versions without `vehicleSnapshot` still receive the deterministic `legacy-manual` snapshot.
- Legacy snapshot capacity comes from `inputs.capacity`.
- Legacy vehicle default is `min(capacity - 2, 500)`.
- A lower saved `customMaxSellable` remains a product override and is not promoted into the vehicle default.
- Original three-season legacy vehicle prices come from `vehicle-cost`, otherwise the first vehicle/车辆/车费 cost row; if no vehicle row exists, all three master prices are deterministically zero.
- Only versions needing legacy metadata/currency migration are recalculated, preserving existing modern results and the existing result tolerance behavior.

## Verification

| Gate | Result |
|---|---|
| Focused vehicle audit tests | **PASS**, 82/82 |
| `npm.cmd run check` | **PASS**, 25 files, 250/250 tests |
| `npm.cmd run build` | **PASS**; existing non-blocking 1.38 MB chunk warning |
| `npx.cmd playwright test tests/e2e/core-workbench.spec.ts tests/e2e/export-files.spec.ts tests/e2e/product-version-exchange.spec.ts` | **PASS**, 3/3 source Electron flows |
| `git diff --check` | **PASS** |
| Scope diff against base | **PASS**; no pricing-calculation or main-process production-security changes |

## Self-review

- Plan import validates before opening its write transaction.
- Full-backup restore inspects and validates before opening its write transaction.
- Repository save validates before adding a version or updating the product.
- The shared default resolver is used by workbench snapshot creation and legacy migration, preventing drift.
- Snapshot price validation does not equate immutable master prices with product cost overrides.
- Version UI and Excel place immutable vehicle master data separately from product-specific cost/pricing inputs.
- No packaging files were regenerated.

## Concerns

None within this supplemental task. The previously documented external unsigned-package/enterprise-policy release concern remains unchanged and was not part of this implementation.

## Review fix round 1 — legacy parking-cost false match

Independent review found that the former broad `/vehicle|车辆|车费/i` fallback treated the built-in `停车费` row as a vehicle-cost row. The migration now:

1. prefers the exact stable ID `vehicle-cost`;
2. otherwise normalizes trim/case/space/hyphen/underscore differences;
3. accepts only exact deliberate aliases: `车辆费`, `车辆费用`, `车费`, `vehicle cost`, and `vehicle fee`;
4. rejects incidental substrings such as `停车费`, `景区停车费`, `车辆保险费`, and `vehicle parking fee`.

### RED

Command:

```text
npm.cmd test -- tests/unit/library/migrations.test.ts tests/unit/library/planPackage.test.ts tests/unit/library/fullBackup.test.ts
```

Result before implementation: **FAIL**, 3 files; **7 failed / 60 passed**. Direct migration, plan-package migration, and full-backup migration all copied parking prices into the immutable vehicle snapshot.

### GREEN and regression gates

Exact commands and results:

```text
npm.cmd test -- tests/unit/library/migrations.test.ts tests/unit/library/planPackage.test.ts tests/unit/library/fullBackup.test.ts
PASS — 3 files, 67/67 tests

npm.cmd run check
PASS — 26 files, 262/262 tests

npm.cmd run build
PASS — renderer, main, and preload builds; existing non-blocking 1.38 MB chunk warning

git diff --check
PASS — no whitespace errors
```

The tests separately prove that parking-only legacy data derives zero master prices, exact `vehicle-cost` wins over conflicting names, deliberate normalized aliases remain supported, and incidental substring labels never match.

## Post-approval release refresh

Release source: commit `46db2670fe5b7f9fe64572aa79ed593d9feb7e88`.

### Fresh commands and results

```text
npm.cmd run check
PASS — 26 files, 262/262 tests

npm.cmd run build
PASS — renderer, main, and preload; existing non-blocking 1.38 MB chunk warning

npx.cmd playwright test tests/e2e/core-workbench.spec.ts tests/e2e/export-files.spec.ts tests/e2e/product-version-exchange.spec.ts
PASS — 3/3 source Electron flows

npm.cmd run dist:win
FIRST ATTEMPT BLOCKED — restricted network could not fetch the missing Electron cache
NETWORK-ENABLED RETRY PASS — generated current x64 NSIS and Portable artifacts

powershell -ExecutionPolicy Bypass -File scripts/verify-package.ps1
PASS — current Setup and Portable both exist and exceed the minimum size

npx.cmd playwright test tests/e2e/packaged-app.spec.ts
BLOCKED — 0/1; current Portable exited with code 1 before startup

git diff --check
PASS
```

### Current delivery artifacts

| Artifact | Bytes | SHA-256 | Authenticode |
|---|---:|---|---|
| `旅游商品核价工具-Setup-0.1.0.exe` | 105,808,374 | `DEAF142F2DC51AD9D637A5645C3FA8FDFF006ADEE0CACD9241A70CC9B28192E4` | `NotSigned` |
| `旅游商品核价工具-Portable-0.1.0.exe` | 105,578,458 | `F3C1A10DAE4F5C6C807CEEA7A0B7C998843C5C7452A0FCFE274C41442901997E` | `NotSigned` |

The failed Portable probe is confirmed as an external enterprise-policy block: Code Integrity events 3077 and 3033 at `2026-07-26 10:53:33` identify the current Portable extraction payload and policy ID `{0283ac0f-fff1-49ae-ada1-8a933130cad6}`. No ordinary packaged startup is claimed.

Production sandbox review found zero `--no-sandbox` matches in `src`, `electron-builder.yml`, `package.json`, and `README.md`; the four matches remain test-only under `tests/e2e`.

Cleanup verification removed only exact `tour-pricing-*` test directories and the exact failed Playwright result directory, then confirmed zero remaining matching test temp directories and no running Electron/product process.
