import { calculatePricing, type PricingResult } from '../../domain/pricing/calculator';
import type { PricingVersionRecord } from '../../domain/library/types';
import type { Season } from '../../domain/pricing/types';

const seasons: Season[] = ['low', 'peak', 'superPeak'];

/**
 * The selected season keeps its persisted result exactly as it was saved. The
 * two other sheets are export-only projections based on the same immutable
 * input snapshot; this never reads or mutates the current workbench draft.
 */
export function deriveSeasonResultsFromImmutableVersion(
  version: PricingVersionRecord
): Record<Season, PricingResult> {
  const immutableInputs = structuredClone(version.inputs);

  return Object.fromEntries(seasons.map((season) => [
    season,
    season === immutableInputs.season
      ? structuredClone(version.results)
      : calculatePricing({ ...structuredClone(immutableInputs), season })
  ])) as Record<Season, PricingResult>;
}
