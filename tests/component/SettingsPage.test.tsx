import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { vi } from 'vitest';
import { SettingsPage } from '../../src/renderer/features/settings/SettingsPage';

function createRepository() {
  return {
    listVehicles: vi.fn(async () => [{ id: 'bus-22', name: '22座中巴', capacity: 22, prices: { low: 1600, peak: 1800, superPeak: 2200 }, enabled: true }]),
    saveVehicle: vi.fn(async () => 'bus-22'),
    disableVehicle: vi.fn(async () => 1),
    listCostTemplates: vi.fn(async () => [{ id: 'guide', name: '导游费', defaultRule: 'fixed' as const, enabled: true }]),
    saveCostTemplate: vi.fn(async () => 'guide'),
    disableCostTemplate: vi.fn(async () => 1),
    listPlatforms: vi.fn(async () => [{ id: 'klook', name: 'Klook', feeRate: 0.18, enabled: true }]),
    savePlatform: vi.fn(async () => 'klook'),
    disablePlatform: vi.fn(async () => 1),
    listCurrencies: vi.fn(async () => [{ code: 'USD', name: '美元', symbol: '$', cnyPerUnit: 7.3, enabled: true }]),
    saveCurrency: vi.fn(async () => 'USD'),
    disableCurrency: vi.fn(async () => 1)
  };
}

it('offers the four approved master-data tabs and loads their records', async () => {
  const repository = createRepository();
  render(<SettingsPage repository={repository} />);
  expect(await screen.findByDisplayValue('22座中巴')).toBeVisible();
  expect(screen.getByRole('tab', { name: '车型' })).toBeVisible();
  expect(screen.getByRole('tab', { name: '成本项目' })).toBeVisible();
  expect(screen.getByRole('tab', { name: '平台费率' })).toBeVisible();
  expect(screen.getByRole('tab', { name: '币种汇率' })).toBeVisible();
  fireEvent.click(screen.getByRole('tab', { name: '平台费率' }));
  expect(await screen.findByDisplayValue('Klook')).toBeVisible();
  fireEvent.click(screen.getByRole('tab', { name: '币种汇率' }));
  expect(await screen.findByDisplayValue('美元')).toBeVisible();
});

it('saves an edited platform fee and shows invalid percentages inline', async () => {
  const repository = createRepository();
  render(<SettingsPage repository={repository} />);
  fireEvent.click(screen.getByRole('tab', { name: '平台费率' }));
  const row = (await screen.findByDisplayValue('Klook')).closest('tr')!;
  const feeInput = within(row).getByLabelText('Klook平台费率（%）');
  fireEvent.change(feeInput, { target: { value: '100' } });
  fireEvent.click(within(row).getByRole('button', { name: '保存' }));
  expect(await within(row).findByText('平台费率必须小于100%')).toBeVisible();
  expect(repository.savePlatform).not.toHaveBeenCalled();
  fireEvent.change(feeInput, { target: { value: '15' } });
  fireEvent.click(within(row).getByRole('button', { name: '保存' }));
  await waitFor(() => expect(repository.savePlatform).toHaveBeenCalledWith(expect.objectContaining({ id: 'klook', feeRate: 0.15 })));
});

it('can disable a master-data row without deleting it from the page', async () => {
  const repository = createRepository();
  render(<SettingsPage repository={repository} />);
  const row = (await screen.findByDisplayValue('22座中巴')).closest('tr')!;
  fireEvent.click(within(row).getByRole('button', { name: '停用' }));
  await waitFor(() => expect(repository.disableVehicle).toHaveBeenCalledWith('bus-22'));
  expect(within(row).getByText('已停用')).toBeVisible();
});
