import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resolveMaxSellable } from '../../../src/renderer/domain/pricing/capacity';
import { db } from '../../../src/renderer/db/database';
import { masterDataRepository } from '../../../src/renderer/db/masterDataRepository';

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
      defaultRule: 'fixed',
      enabled: true
    });

    expect((await masterDataRepository.listCostTemplates()).find((item) => item.id === 'custom-cost')).toMatchObject({
      name: 'Custom cost',
      defaultRule: 'fixed',
      enabled: true
    });
  });

  it('rejects out-of-range platform fees and invalid manual exchange rates', async () => {
    await expect(
      masterDataRepository.savePlatform({ id: 'invalid-fee', name: 'Invalid', feeRate: 1, enabled: true })
    ).rejects.toThrow('Platform fee rate must be greater than or equal to 0 and less than 1');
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

  it('can disable each kind of master-data record without deleting it', async () => {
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
    await masterDataRepository.disableCurrency('CNY');

    expect((await masterDataRepository.listVehicles()).find((item) => item.id === 'van7')?.enabled).toBe(false);
    expect((await masterDataRepository.listCostTemplates()).find((item) => item.id === 'cost-1')?.enabled).toBe(false);
    expect((await masterDataRepository.listPlatforms()).find((item) => item.id === 'direct')?.enabled).toBe(false);
    expect((await masterDataRepository.listCurrencies()).find((item) => item.code === 'CNY')?.enabled).toBe(false);
  });
});
