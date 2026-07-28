import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resolveMaxSellable } from '../../../src/renderer/domain/pricing/capacity';
import { calculatePricing } from '../../../src/renderer/domain/pricing/calculator';
import { db } from '../../../src/renderer/db/database';
import { masterDataRepository } from '../../../src/renderer/db/masterDataRepository';
import { productRepository } from '../../../src/renderer/db/productRepository';
import { versionRepository } from '../../../src/renderer/db/versionRepository';
import { FIXTURE_EXPORT_INPUT } from '../../fixtures/exportInput';

beforeEach(async () => {
  await db.delete();
  await db.open();
});

afterEach(async () => {
  await db.delete();
});

describe('masterDataRepository', () => {
  it('seeds the common currencies, a direct platform, and enabled cost templates', async () => {
    expect((await masterDataRepository.listCurrencies()).map((currency) => currency.code)).toEqual([
      'CNY',
      'JPY',
      'KRW',
      'USD'
    ]);
    expect(await masterDataRepository.listPlatforms()).toContainEqual(
      expect.objectContaining({ id: 'direct', feeRate: 0, enabled: true })
    );
    expect(await masterDataRepository.listCostTemplates()).toHaveLength(9);
  });

  it('retains a vehicle price override and derives its default sellable capacity from capacity minus two', async () => {
    await masterDataRepository.saveVehicle({
      id: 'bus22',
      name: '22-seat coach',
      capacity: 22,
      prices: { low: 2200, peak: 2400, superPeak: 2800 },
      enabled: true
    });
    await masterDataRepository.saveVehicle({
      id: 'bus22',
      name: '22-seat coach',
      capacity: 22,
      prices: { low: 2300, peak: 2500, superPeak: 2900 },
      enabled: true
    });

    const vehicle = (await masterDataRepository.listVehicles()).find((item) => item.id === 'bus22');

    expect(vehicle?.prices).toEqual({ low: 2300, peak: 2500, superPeak: 2900 });
    expect(resolveMaxSellable(vehicle!.capacity)).toBe(20);
  });

  it('rejects vehicle capacities that cannot reserve driver and guide seats', async () => {
    await expect(
      masterDataRepository.saveVehicle({
        id: 'invalid-vehicle',
        name: 'Invalid vehicle',
        capacity: 2,
        prices: { low: 0, peak: 0, superPeak: 0 },
        enabled: true
      })
    ).rejects.toThrow('Vehicle capacity must be an integer greater than 2');
  });

  it('does not overwrite a user-modified default when the database is reopened', async () => {
    await masterDataRepository.saveCurrency({
      code: 'USD',
      name: 'US Dollar',
      symbol: '$',
      cnyPerUnit: 7.25,
      enabled: true
    });

    db.close();
    await db.open();

    expect((await masterDataRepository.listCurrencies()).find((currency) => currency.code === 'USD')?.cnyPerUnit).toBe(7.25);
  });

  it('saves a cost template for later settings-page use', async () => {
    await masterDataRepository.saveCostTemplate({
      id: 'custom-cost',
      name: 'Custom cost',
      category: 'Local services',
      note: 'Confirm before departure',
      defaultRule: 'fixed',
      enabled: true
    });

    expect((await masterDataRepository.listCostTemplates()).find((item) => item.id === 'custom-cost')).toMatchObject({
      name: 'Custom cost',
      category: 'Local services',
      note: 'Confirm before departure',
      defaultRule: 'fixed',
      enabled: true
    });
  });

  it('normalizes currency codes and protects the one canonical CNY record', async () => {
    await masterDataRepository.saveCurrency({
      code: ' eur ',
      name: 'Euro',
      symbol: '€',
      cnyPerUnit: 8.1,
      enabled: true
    });
    expect(await db.currencies.get('EUR')).toMatchObject({ code: 'EUR', cnyPerUnit: 8.1 });

    await expect(masterDataRepository.saveCurrency({
      code: 'eur',
      name: 'Duplicate Euro',
      symbol: '€',
      cnyPerUnit: 8.2,
      enabled: true
    })).rejects.toThrow('Currency code already exists');
    await expect(masterDataRepository.saveCurrency({
      code: 'cny',
      name: 'Fake CNY',
      symbol: '?',
      cnyPerUnit: 2,
      enabled: true
    })).rejects.toThrow('CNY is reserved and immutable');
    await expect(masterDataRepository.setCurrencyEnabled('cny', false))
      .rejects.toThrow('CNY is reserved and immutable');
    await expect(masterDataRepository.deleteCurrency('cny'))
      .rejects.toThrow('CNY is reserved and immutable');

    expect((await masterDataRepository.listCurrencies()).filter(({ code }) => code === 'CNY')).toEqual([
      expect.objectContaining({ code: 'CNY', cnyPerUnit: 1, enabled: true })
    ]);
  });

  it('rejects out-of-range platform fees and invalid manual exchange rates', async () => {
    await expect(
      masterDataRepository.savePlatform({ id: 'invalid-fee', name: 'Invalid', feeRate: 1, enabled: true })
    ).rejects.toThrow('Platform fee rate must be between 0 and 0.9999');
    await expect(
      masterDataRepository.saveCurrency({
        code: 'BAD',
        name: 'Invalid',
        symbol: '?',
        cnyPerUnit: 0,
        enabled: true
      })
    ).rejects.toThrow('Exchange rate must be a positive finite number');
  });

  it('uses the same 99.99% inclusive platform-fee boundary as the calculator', async () => {
    await expect(masterDataRepository.savePlatform({
      id: 'maximum-fee',
      name: 'Maximum fee',
      feeRate: 0.9999,
      enabled: true
    })).resolves.toBe('maximum-fee');

    for (const feeRate of [0.99991, 0.99999, 1]) {
      await expect(masterDataRepository.savePlatform({
        id: `invalid-${feeRate}`,
        name: 'Invalid fee',
        feeRate,
        enabled: true
      })).rejects.toThrow('Platform fee rate must be between 0 and 0.9999');
    }
  });

  it('can disable and reactivate every mutable master-data record', async () => {
    await masterDataRepository.saveVehicle({
      id: 'van7',
      name: '7-seat van',
      capacity: 7,
      prices: { low: 800, peak: 900, superPeak: 1000 },
      enabled: true
    });
    await masterDataRepository.setVehicleEnabled('van7', false);
    await masterDataRepository.setCostTemplateEnabled('cost-1', false);
    await masterDataRepository.setPlatformEnabled('direct', false);
    await masterDataRepository.setCurrencyEnabled('USD', false);

    expect(await db.vehicles.get('van7')).toMatchObject({ enabled: false });
    expect(await db.costTemplates.get('cost-1')).toMatchObject({ enabled: false });
    expect(await db.platforms.get('direct')).toMatchObject({ enabled: false });
    expect(await db.currencies.get('USD')).toMatchObject({ enabled: false });

    await masterDataRepository.setVehicleEnabled('van7', true);
    await masterDataRepository.setCostTemplateEnabled('cost-1', true);
    await masterDataRepository.setPlatformEnabled('direct', true);
    await masterDataRepository.setCurrencyEnabled('USD', true);

    expect(await db.vehicles.get('van7')).toMatchObject({ enabled: true });
    expect(await db.costTemplates.get('cost-1')).toMatchObject({ enabled: true });
    expect(await db.platforms.get('direct')).toMatchObject({ enabled: true });
    expect(await db.currencies.get('USD')).toMatchObject({ enabled: true });
  });

  it('keeps legacy disable entry points working until the settings page migrates', async () => {
    await masterDataRepository.saveVehicle({
      id: 'van7',
      name: '7-seat van',
      capacity: 7,
      prices: { low: 800, peak: 900, superPeak: 1000 },
      enabled: true
    });

    await masterDataRepository.disableVehicle('van7');
    await masterDataRepository.disableCostTemplate('cost-1');
    await masterDataRepository.disablePlatform('direct');
    await masterDataRepository.disableCurrency('USD');

    expect(await db.vehicles.get('van7')).toMatchObject({ enabled: false });
    expect(await db.costTemplates.get('cost-1')).toMatchObject({ enabled: false });
    expect(await db.platforms.get('direct')).toMatchObject({ enabled: false });
    expect(await db.currencies.get('USD')).toMatchObject({ enabled: false });
    await expect(masterDataRepository.disableCurrency('cny'))
      .rejects.toThrow('CNY is reserved and immutable');
  });

  it('permanently deletes each mutable master-data record', async () => {
    await masterDataRepository.saveVehicle({
      id: 'van7',
      name: '7-seat van',
      capacity: 7,
      prices: { low: 800, peak: 900, superPeak: 1000 },
      enabled: true
    });

    await masterDataRepository.deleteVehicle('van7');
    await masterDataRepository.deleteCostTemplate('cost-1');
    await masterDataRepository.deletePlatform('direct');
    await masterDataRepository.deleteCurrency('USD');

    expect(await db.vehicles.get('van7')).toBeUndefined();
    expect(await db.costTemplates.get('cost-1')).toBeUndefined();
    expect(await db.platforms.get('direct')).toBeUndefined();
    expect(await db.currencies.get('USD')).toBeUndefined();
    expect(await db.currencies.get('CNY')).toMatchObject({ enabled: true, cnyPerUnit: 1 });
  });

  it('does not remove an immutable product snapshot when master data is deleted', async () => {
    const product = await productRepository.create({
      code: 'MASTER-SNAPSHOT',
      name: 'Master data snapshot',
      tags: []
    });
    const inputs = structuredClone(FIXTURE_EXPORT_INPUT.version.inputs);
    const version = await versionRepository.saveSnapshot(
      product.id,
      'Before deletion',
      inputs,
      calculatePricing(inputs)
    );

    await masterDataRepository.deleteCostTemplate('cost-1');
    await masterDataRepository.deletePlatform('direct');
    await masterDataRepository.deleteCurrency('USD');

    expect(await versionRepository.get(version.id)).toMatchObject({
      id: version.id,
      productId: product.id,
      inputs
    });
  });
});
