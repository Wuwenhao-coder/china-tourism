# Final Fix Wave Report

## Outcome

**DONE_WITH_CONCERNS**

All I1–I6 and M1–M4 review findings were implemented with regression coverage. TypeScript, unit/component tests, production build, source Electron flows, Windows packaging, artifact presence/size verification, hashes, and signature inspection were completed.

The remaining concern is external release execution: both new Windows artifacts are unsigned. This machine's enterprise Code Integrity policy blocks a fresh unsigned packaged payload, so ordinary sandboxed startup of the newly generated Portable and actual NSIS install/uninstall could not be reconfirmed here. Security controls were not weakened.

## Fix coverage

- **I1 renderer trust:** packaged mode always selects the bundled `file://` renderer; development URLs are accepted only for explicit loopback HTTP(S) origins. Browser loading and privileged IPC use the same resolved target. Remote packaged-frame denial is covered.
- **I2 invalid visible state:** invalid capacity, sellable limit, pricing-mode values, cost quantities, prices, and blank required cost names now invalidate the real draft, hide stale results, disable save, and are recalculated again at final confirmation.
- **I3 fee boundary:** one shared `0 <= feeRate <= 0.9999` contract is used by UI, repository, calculator, plan schema, and backup schema. Tests cover 99.99% accepted and 99.991%/99.999%/100% rejected.
- **I4 auditability:** immutable vehicle ID/name/capacity/default maximum/three-season price snapshots are saved, migrated, displayed in product/version UI, and exported to Excel. Product cards show status, latest version, vehicle, and recent modification time.
- **I5 backup capacity:** `.tourplan` remains limited to 5 MiB while `.tourbackup` has a separate 50 MiB trusted native/domain boundary. A valid backup over 5 MiB round-trips in tests.
- **I6 management fields/actions:** cost templates/items carry category and note, workbench rows can be removed, blank cost names invalidate the draft, and archived products have explicit second-confirmation permanent deletion with transactional version cascade.
- **M1 canonical CNY:** database v3 coalesces legacy case variants, CNY is unique/canonical/immutable/enabled at rate 1, custom codes normalize before persistence, and plan/backup boundaries reject case-insensitive duplicates or invalid reserved CNY data.
- **M2 override marker:** vehicle price changes and lower product-specific sellable limits share the “本商品专用设置” marker.
- **M3 Electron isolation:** every source Electron test has an explicit unique user-data directory. Core cleanup is bounded; Portable cleanup records the actual browser PID through CDP and uses bounded graceful shutdown with exact process-tree fallback.
- **M4 guidance:** README and acceptance evidence distinguish a bypassable SmartScreen reputation prompt from non-bypassable enterprise Code Integrity denial, and instruct users not to weaken controls.

## Migration evidence

- Legitimate legacy v1 plan and full-backup inputs missing vehicle/cost metadata migrate to the new snapshot shape.
- Current snapshots preserve persisted results, including values within the declared floating-point tolerance; only legacy inputs that require migration are recalculated.
- A real fake-indexeddb v2 database is reopened by the production v3 database and verifies:
  - cost category/note defaults,
  - derived legacy vehicle snapshot,
  - normalized cost metadata,
  - `CNY`/`cny` coalescing to one canonical CNY,
  - custom code normalization,
  - recalculated result integrity.

## Verification

| Gate | Result |
|---|---|
| `npm.cmd run check` | **PASS** — 25 files, 245/245 tests |
| `npm.cmd run build` | **PASS** — renderer, main, and preload; non-blocking 1.38 MB chunk warning |
| `npx.cmd playwright test tests/e2e/core-workbench.spec.ts tests/e2e/export-files.spec.ts tests/e2e/product-version-exchange.spec.ts` | **PASS** — 3/3 source Electron flows |
| Full `npm.cmd run test:e2e` before regenerating artifacts | **PASS** — 4/4, using the pre-existing Portable for the packaged subtest |
| Full `npm.cmd run test:e2e` after regenerating artifacts | **PARTIAL** — source 3/3 pass; new unsigned Portable is blocked on this managed host |
| `npm.cmd run dist:win` | **PASS** after the restricted first attempt could not fetch a missing Electron cache and the approved network retry completed |
| `scripts/verify-package.ps1` | **PASS** — Setup and Portable exist and exceed the minimum size |
| `git diff --check` | **PASS** |

The current managed test host initially records Electron GPU subprocess exit `0xC0000135` and renderer launch failure with the Chromium sandbox enabled. A test-only sandbox-disable argument makes source Electron functional tests run, but that argument exists only in `tests/e2e`; it is absent from application main code, builder configuration, README user launch instructions, and formal shortcuts. It is not used as evidence that production sandbox startup passed.

## Fresh Windows artifacts

| Artifact | Bytes | SHA-256 | Signature |
|---|---:|---|---|
| `旅游商品核价工具-Portable-0.1.0.exe` | 105,577,928 | `9EF4DF0971BEABAE1A1D1986C50C8BA0EFE4CF82C830E76191294EA0B2D66343` | `NotSigned` |
| `旅游商品核价工具-Setup-0.1.0.exe` | 105,807,754 | `3D6213811395708B41A2B0C877D5A2822187A1801B0F024D745912183A2F5386` | `NotSigned` |

## Commits

- `6de210f` — `fix: close final pricing review gaps`
- Documentation/evidence commit contains this report and the refreshed README/acceptance record.

## Remaining release concern

Before calling the installer production-ready, sign both artifacts with an organization-trusted certificate and rerun on a policy-compatible clean Windows machine:

1. ordinary Portable startup with the normal sandbox,
2. restart and local-data persistence,
3. NSIS install → launch → data check → uninstall,
4. packaged cross-profile plan/Excel/backup migration.

Do not bypass Smart App Control, Code Integrity, or enterprise policy to obtain those results.
