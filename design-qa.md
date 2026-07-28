# Capacity Row and Gala Brand Design QA

## Evidence

- Source visual truth: `artifacts/design-qa/source-capacity-row.png`
  - Original user attachment: `C:\Users\20050\AppData\Local\Temp\codex-clipboard-d7203c39-ab69-47ab-bfd6-4a2fb48fc5b2.png`
  - Pixel dimensions: 2048 × 1151
- Final implementation: `artifacts/design-qa/capacity-row-desktop.png`
  - Browser viewport: 2048 × 1152 CSS px
  - Pixel dimensions: 2048 × 1152
  - Device pixel ratio: 1
- Responsive evidence: `artifacts/design-qa/capacity-row-narrow.png`
  - Browser viewport: 680 × 900 CSS px
  - Pixel dimensions: 680 × 900
  - Device pixel ratio: 1
- Combined comparison: `artifacts/design-qa/capacity-row-comparison.png`
- State: 核价工作台；车型核载人数 45；最大可售人数 43；定价基准人数 20。

## Full-view comparison

The source screenshot captures the main content canvas without the application sidebar, while the implementation screenshot includes the existing sidebar. The comparison therefore uses the “行程与人数” card as the normalized visual truth for spacing and control alignment, and separately verifies the requested sidebar wordmark in the live implementation.

The final browser measurement shows all four visible control frames at exactly 271.5 × 40 CSS px with the same top position, `y = 260.6875`. The maximum-sellable composite frame contains both the value and `计算范围：1～43人`, with the range aligned to the right.

## Focused-region comparison

- The four controls share one baseline, height, width, border color, radius, and background treatment.
- “计算范围：1～43人” no longer creates a second line below the third field on desktop.
- The sidebar wordmark reads “Gala”; “入境游核价” is unchanged.
- At 680 px viewport width, the calculation range moves below the number inside the composite frame instead of overlapping or clipping.
- The application intentionally retains its pre-existing `body { min-width: 1024px; }` desktop canvas; the target capacity control itself remains contained and responsive inside that canvas.

## Required fidelity surfaces

- Fonts and typography: Existing font family, weights, sizes, line heights, and letter spacing are preserved. “Gala” inherits the established wordmark styling.
- Spacing and layout rhythm: Four control frames are equal at 271.5 × 40 CSS px and share the same vertical coordinates. The range uses a 10 px internal gap.
- Colors and visual tokens: Existing border `#cad4e2`, focus `#238b76`, help-text color, white field background, and focus ring are reused.
- Image and asset quality: This screen contains no new raster, illustration, logo image, or icon asset. No placeholder or code-drawn asset was introduced.
- Copy and content: “乐达” is replaced by “Gala”; “入境游核价” and all pricing copy remain unchanged. Dynamic range text still reflects the maximum-sellable value.
- Interaction and accessibility: Existing accessible labels remain intact. Changing capacity to 45 updates maximum sellable to 43 and the range to `1～43人`. Browser console check returned no warnings or errors.

## Comparison history

### Iteration 1

- Finding: P2 — the four controls shared a baseline, but the third input border was only 156.38 px wide because the range text consumed part of its grid track.
- Evidence: `artifacts/design-qa/capacity-row-desktop-before.png`.
- Fix: Promoted `.capacity-control-row` to the visible bordered control frame and removed the nested input border, preserving an equal outer width while keeping the help text on the right.

### Iteration 2

- Post-fix evidence: `artifacts/design-qa/capacity-row-desktop.png`.
- Result: All four visible frames measure 271.5 × 40 CSS px at the same coordinates. No actionable P0, P1, or P2 issue remains in the requested scope.

## Findings

- No remaining P0, P1, or P2 findings.
- No P3 follow-up is required for the requested adjustment.

## Implementation checklist

- [x] Four visible control frames aligned and equal on desktop.
- [x] Calculation range moved to the right side of maximum sellable.
- [x] Range remains dynamic and accessible.
- [x] Narrow layout places the range below the input without overlap.
- [x] “乐达” replaced by “Gala”.
- [x] Browser console contains no warnings or errors.

final result: passed
