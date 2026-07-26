# Vehicle Snapshot Audit Report

## Outcome

**DONE**

- Base: `a8a346d45d21662d10caeffb59bff3250e928c2f`
- Implementation commit: `a5c4e21`
- Scope: immutable vehicle snapshot integrity, deterministic legacy migration, complete version detail, and complete typed Excel audit export
- Packaging: not regenerated; no release artifact or hash claim was changed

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
