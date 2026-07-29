# Workbench V2 Responsive Layout Design QA

## Current result

Workbench V2 is the current QA subject. The responsive Electron matrix passes at
1280×720, 1600×900, and 1920×1080 with a real non-zero cost entered through the UI.
Google Chrome 100% was used for user-facing visual feedback review and passed.

Chrome 125% and 150% were not executed and are not recorded as passing. The user
confirmed that the final deliverable is the local Windows Electron application and
explicitly authorized removing those browser zoom checks from the release gate. The
release acceptance baseline is the three Electron viewports below plus subsequent
Windows local-application acceptance.

## 2026-07-29 readonly vehicle-cost refinement

The user-annotated Electron screenshot identified the first cost-name cell as visually
abrupt because `车辆费用` rendered as plain text while the remaining cost names used
bordered inputs. The approved solution keeps the field read-only but gives it the same
control geometry and typography as the editable rows, with a light neutral background.

Electron 1280×720 verification now creates a real 45-seat vehicle through the settings
UI, selects it in the workbench, and measures the generated `车辆费用` row against the
first editable cost-name input:

| Check | Read-only vehicle cost | Editable cost name |
| --- | ---: | ---: |
| Height | 44px | 44px |
| Font size | 15px | 15px |
| Border radius | 8px | 8px |
| Left/right padding | 10px / 10px | 10px / 10px |
| Background | `rgb(244, 246, 249)` | `rgb(255, 255, 255)` |

The read-only field remains out of the keyboard tab order and cannot change the
vehicle-linked name. Component tests cover its read-only semantics and the existing
vehicle-switch test still verifies that only one generated vehicle-cost row remains.

Focused evidence:

- `artifacts/design-qa/workbench-v2-vehicle-cost-readonly.png`

Final result: passed.

## Approved visual source

`E:\codex项目\入境游\.superpowers\brainstorm\100-1785310937\content\workbench-final-readable-v7.html`

This approved source defines the intended visual hierarchy and two-screen layout.
The live Electron application, rather than the standalone visual source, is the
release surface used for the measurements and screenshots below.

## Evidence

- `artifacts/design-qa/workbench-v2-1280x720.png`
- `artifacts/design-qa/workbench-v2-1600.png`
- `artifacts/design-qa/workbench-v2-1920.png`
- `artifacts/design-qa/workbench-v2-chrome-2048x921.png`
- `artifacts/design-qa/workbench-v2-chrome-profit-panels.png`
- `artifacts/design-qa/workbench-v2-vehicle-cost-readonly.png`

No Chrome 125% or 150% screenshot was created.

## Electron release matrix

The Electron test uses the real page controls to set capacity 45, maximum sellable
43, benchmark 20, peak season, 25% markup, multi-platform/current-season view, and
`车辆费旺季单价=6000000`. It does not write directly to IndexedDB or change production
defaults. This produces the deterministic long trend value `亏 ¥5,625,000`.

| Viewport | Document overflow | Cost right-edge difference | Minimum font | Cost table client/scroll | Trend client/scroll | Tier width client/scroll | Tier height client/scroll |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1280×720 | 0px | 23px | 12px | 882/1180 | 287/287 | 462/462 | 681/1846 |
| 1600×900 | 0px | 23px | 12px | 1188/1188 | 363/363 | 692/692 | 702/1537 |
| 1920×1080 | 0px | 23px | 12px | 1508/1508 | 478/478 | 897/897 | 702/1537 |

At every viewport, the exact long value is present once, its own content does not
overflow, its left and right bounds remain inside the trend viewport, and the trend
container has no horizontal overflow.

At 1600×900 and 1920×1080:

- `.pricing-control-panel` and `.channel-quotes` have equal heights;
- their height difference is 0px and bottom-edge difference is 0px;
- `.profit-overview` remains left of `.tier-result-panel`;
- the profit/tier bottom-edge difference is 0px;
- the tier-table inner-bottom gap is 1px.

## Google Chrome 100% feedback review

The real Chrome page was reviewed with capacity 45, maximum sellable 43, benchmark
20, peak season, 25% markup, multi-platform/current-season view, and
`车辆费旺季单价=6000`.

Confirmed values:

- platform-before-fee net unit quote: `¥375`;
- first break-even: `16人`;
- benchmark profit: `¥1,500`;
- full-load headcount/profit: `43人` / `¥10,125`.

Measurements:

| Check | Result |
| --- | ---: |
| Document horizontal overflow | 0px |
| Minimum visible font size | 12px |
| Trend client/scroll width | 348/348 |
| Trend values outside visible region | 0 |
| Tier-table inner-bottom gap | 1px |
| Profit/tier bottom difference | 0px |
| Pricing/channel height difference | 0px |

The browser-only database initially showed zero results because its default cost
prices are zero and no vehicle is preselected. Entering a non-zero peak vehicle cost
through the UI produced the confirmed values above; this was a test-data state, not
a pricing-formula defect.

## User visual feedback rounds

### Round 1: KPI area did not match the approved visual

- RED: four KPI values rendered as unstyled vertical text with transparent
  backgrounds.
- GREEN: a 2×2 light-gray card grid with 12px labels, 19px values, and a 13px gap
  before the trend.
- Wide-view measurements: height 142px; two columns at both 1600 and 1920; all four
  card backgrounds are `rgb(245, 248, 250)`.

### Round 2: trend values clipped and the tier table left bottom whitespace

- RED trend widths: 287/386 at 1280 and 363/386 at 1600.
- GREEN trend widths: 287/287, 363/363, and 478/478; no trend value crosses the
  visible right boundary.
- RED tier-table inner-bottom gap: 143.3046875px at 1600 and 1920.
- GREEN tier-table inner-bottom gap: 1px at both wide viewports.

### Round 3: 1280 tier-table marker column clipped

- RED: tier table width was `client=462 / scroll=524`; the rightmost marker column
  required horizontal scrolling and could be clipped.
- GREEN: fixed-layout responsive columns and compact cell/badge spacing produce
  `462/462`, `692/692`, and `897/897` at the three Electron viewports.
- The 1280 evidence retains 12px text, readable long currency values, status labels,
  and the rightmost `保本点`/`基准档`/`满载档` markers without horizontal scrolling.

## Currency presentation

The channel cards visibly show `CNY`, `USD`, `JPY`, and `KRW`.

| Visible code | Presentation class | Background |
| --- | --- | --- |
| CNY | `.channel-cny-price` | primary CNY quote |
| USD | `.currency-chip.is-usd` | `#eaf4ff` |
| JPY | `.currency-chip.is-jpy` | `#fff3df` |
| KRW | `.currency-chip.is-krw` | `#f2edff` |
| Other enabled code | `.currency-chip.is-neutral` | `#f2f5f8` |

The tone mapping is based on normalized uppercase currency codes; an unknown enabled
code uses the neutral class instead of borrowing a known currency color.

## Console and runtime results

- Renderer `index.html` now declares a production-compatible CSP with
  `script-src 'self'` and no `unsafe-eval`; it permits the Vite development
  websocket/connect path, packaged `file://` self resources, data/blob images and
  fonts, blob workers, and required inline styles.
- Electron: `warnings/errors/pageerrors=[]`; the previous
  `Electron Security Warning (Insecure Content-Security-Policy)` is no longer
  whitelisted and is absent.
- Google Chrome 100%: `warnings/errors=[]`.
- The browser preview tab was closed after review. Chrome was confirmed at native
  100% (`DPR=2`, `1560×871`, `visualViewport.scale=1`) before closing.
- Preview PIDs 41316 and 41500 were stopped; port 4173 no longer listened and the
  final HTTP check returned connection refused.

## Verification

- TDD RED: before adding non-zero UI test setup, the Electron matrix failed at
  1280 because `亏 ¥5,625,000` was absent (`expected 1, received 0`).
- TDD GREEN: entering the peak vehicle cost through the accessible UI made the
  long-value and alignment assertions pass at all three viewports.
- Focused build and E2E: `core-workbench.spec.ts` and
  `workbench-layout.spec.ts`.
- Full project check: 31 test files and 310 tests.
- Detailed RED/GREEN history:
  `.superpowers/sdd/2026-07-29-tour-pricing-workbench-v2-layout/task-6-report.md`.

Current result: passed under the user-authorized Electron release acceptance scope.

## Previous capacity-row baseline (2026-07-28)

This section is retained only as historical evidence for the earlier capacity-row
adjustment. It is not the current Workbench V2 final result.

Historical evidence:

- source visual truth: `artifacts/design-qa/source-capacity-row.png`;
- original attachment:
  `C:\Users\20050\AppData\Local\Temp\codex-clipboard-d7203c39-ab69-47ab-bfd6-4a2fb48fc5b2.png`;
- desktop implementation: `artifacts/design-qa/capacity-row-desktop.png`;
- narrow evidence: `artifacts/design-qa/capacity-row-narrow.png`;
- combined comparison: `artifacts/design-qa/capacity-row-comparison.png`;
- pre-fix iteration: `artifacts/design-qa/capacity-row-desktop-before.png`.

Historical measurements and findings:

- the four desktop control frames measured 271.5×40 CSS px at `y=260.6875`;
- the source screenshot excluded the application sidebar, so the
  `行程与人数` card was the normalized comparison region;
- the maximum-sellable range moved into the right side of the composite frame;
- at 680px the range moved below the number without overlap;
- the sidebar wordmark was changed to `Gala` while `入境游核价` remained;
- Iteration 1 found the nested third input border was only 156.38px wide;
- Iteration 2 promoted the outer capacity control to the equal-width visible frame;
- at the time of that historical review, no P0/P1/P2 issue remained in its limited
  scope.

## 2026-07-29 currency-symbol removal

The approved change removes the editable `符号` column from `基础资料 > 币种汇率`
and removes currency symbols from the platform-sale-price presentation. Currency
codes remain visible so the values are still unambiguous. The quote-panel heading is
now `多平台对应卖价`.

Visual evidence:

- user reference:
  `C:\Users\20050\AppData\Local\Temp\codex-clipboard-321a6922-5c29-4af3-a48a-8615ba89b14f.png`
  (`2626x1336`);
- focused implementation:
  `artifacts/design-qa/settings-currency-no-symbol.png` (`958x397`);
- same-input before/after comparison:
  `artifacts/design-qa/currency-symbol-removal-comparison.png` (`1200x990`);
- full workbench state:
  `artifacts/design-qa/workbench-v2-1280x720.png` (Electron CSS viewport
  `1280x720`).

The focused settings state uses the same currency rows as the reference. The
comparison confirms that the removed column is reclaimed by the remaining four
columns without introducing empty space. Existing typography, row height, border,
button, and color tokens remain unchanged. No new images or decorative assets were
introduced.

The Electron matrix also confirms that `多平台对应卖价` is visible and the quote
region contains no `¥`, `$`, or `₩` characters at 1280x720, 1600x900, and
1920x1080. Document horizontal overflow remains 0px and the minimum visible font
size remains 12px.

Comparison history:

- initial comparison: removed the dedicated symbol column and redistributed its
  width across the remaining fields;
- final comparison: no P0, P1, or P2 visual mismatch remains in the requested
  scope.

final result: passed
