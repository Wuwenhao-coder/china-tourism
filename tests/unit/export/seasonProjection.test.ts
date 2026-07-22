import { expect, it } from 'vitest';
import { calculatePricing } from '../../../src/renderer/domain/pricing/calculator';
import { deriveSeasonResultsFromImmutableVersion } from '../../../src/renderer/export/excel/seasonProjection';
import { FIXTURE_EXPORT_INPUT } from '../../fixtures/exportInput';

it('uses the saved result for the snapshot season and projects only the other seasons from immutable inputs', () => {
  const version = structuredClone(FIXTURE_EXPORT_INPUT.version);
  version.results.tiers[0]!.profit = -12345;

  const results = deriveSeasonResultsFromImmutableVersion(version);

  expect(results.peak).toEqual(version.results);
  expect(results.low).toEqual(calculatePricing({ ...structuredClone(version.inputs), season: 'low' }));
  expect(results.superPeak).toEqual(calculatePricing({ ...structuredClone(version.inputs), season: 'superPeak' }));
  expect(results.low).not.toEqual(version.results);
});
