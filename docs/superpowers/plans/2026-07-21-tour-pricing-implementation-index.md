# Tour Pricing Tool Implementation Plan Index

The approved design is implemented in three sequential, independently testable phases:

1. [Core pricing workbench](./2026-07-21-tour-pricing-core.md): Electron shell, pricing domain, master data, workbench, seasonal/platform/currency results.
2. [Product library and exchange](./2026-07-21-tour-pricing-library-exchange.md): product library, immutable versions, product packages, archive, backup, restore.
3. [Excel export and Windows packaging](./2026-07-21-tour-pricing-export-package.md): Excel workbook, native dialogs, installer/portable artifacts, full acceptance evidence.

Execution order is mandatory. Each phase starts only after the preceding phase completion gate passes.

## Approved Specification Coverage

| Specification area | Implementation task |
|---|---|
| Windows local independent application | Core Task 1; Export/Package Task 3 |
| Vehicle capacity minus two and custom lower maximum | Core Task 2 and Task 5 |
| Fixed/per-traveler three-season costs | Core Task 2, Task 4, and Task 5 |
| Markup/fixed quote, platform gross-up, break-even | Core Task 3 |
| Whole-yuan tier table and two-decimal multi-currency table | Core Task 6 |
| Single/three-season and single/multi-platform comparison | Core Task 6 |
| Vehicle, cost, platform, and currency libraries | Core Task 4 and Task 5 |
| Product library and immutable version snapshots | Library/Exchange Task 1 and Task 2 |
| Product package import/export without overwrite | Library/Exchange Task 3 |
| Archive, full backup, and guarded restore | Library/Exchange Task 4 |
| Six-sheet Excel export with preserved numeric precision | Export/Package Task 1 and Task 2 |
| Installer, portable app, restart persistence, all 18 checks | Export/Package Task 3 and Task 4 |

## Execution Rule

Start each task with a failing test, make the smallest implementation that satisfies it, run the stated focused checks, then commit using the exact task commit message. At the end of each phase, run its complete gate before opening the next plan.
