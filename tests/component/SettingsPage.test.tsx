import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';
import type { CostTemplateRecord, CurrencyRecord, PlatformRecord, VehicleRecord } from '../../src/renderer/db/database';
import { SettingsPage } from '../../src/renderer/features/settings/SettingsPage';

function createRepository() {
  return {
    listVehicles: vi.fn(async () => [{ id: 'bus-22', name: '22座中巴', capacity: 22, prices: { low: 1600, peak: 1800, superPeak: 2200 }, enabled: true }]),
    saveVehicle: vi.fn(async (_record: VehicleRecord) => 'bus-22'),
    setVehicleEnabled: vi.fn(async (_id: string, _enabled: boolean) => 1),
    deleteVehicle: vi.fn(async (_id: string) => undefined),
    listCostTemplates: vi.fn(async () => [{ id: 'guide', name: '导游费', category: '人工', note: '中文服务', defaultRule: 'fixed' as const, enabled: true }]),
    saveCostTemplate: vi.fn(async (_record: CostTemplateRecord) => 'guide'),
    setCostTemplateEnabled: vi.fn(async (_id: string, _enabled: boolean) => 1),
    deleteCostTemplate: vi.fn(async (_id: string) => undefined),
    listPlatforms: vi.fn(async () => [{ id: 'klook', name: 'Klook', feeRate: 0.18, enabled: true }]),
    savePlatform: vi.fn(async (_record: PlatformRecord) => 'klook'),
    setPlatformEnabled: vi.fn(async (_id: string, _enabled: boolean) => 1),
    deletePlatform: vi.fn(async (_id: string) => undefined),
    listCurrencies: vi.fn(async () => [{ code: 'USD', name: '美元', symbol: '$', cnyPerUnit: 7.3, enabled: true }]),
    saveCurrency: vi.fn(async (_record: CurrencyRecord) => 'USD'),
    setCurrencyEnabled: vi.fn(async (_code: string, _enabled: boolean) => 1),
    deleteCurrency: vi.fn(async (_code: string) => undefined)
  };
}

type Repository = ReturnType<typeof createRepository>;

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

const editorCases = [
  {
    name: 'vehicle',
    tab: '车型',
    value: '22座中巴',
    addLabel: '新增车型',
    newValue: '新车型',
    id: 'bus-22',
    setMock: 'setVehicleEnabled',
    deleteMock: 'deleteVehicle',
    prepareDisabled(repository: Repository) {
      repository.listVehicles.mockResolvedValue([{
        id: 'bus-22',
        name: '22座中巴',
        capacity: 22,
        prices: { low: 1600, peak: 1800, superPeak: 2200 },
        enabled: false
      }]);
    }
  },
  {
    name: 'cost template',
    tab: '成本项目',
    value: '导游费',
    addLabel: '新增成本项目',
    newValue: '新成本项目',
    id: 'guide',
    setMock: 'setCostTemplateEnabled',
    deleteMock: 'deleteCostTemplate',
    prepareDisabled(repository: Repository) {
      repository.listCostTemplates.mockResolvedValue([{
        id: 'guide',
        name: '导游费',
        category: '人工',
        note: '中文服务',
        defaultRule: 'fixed',
        enabled: false
      }]);
    }
  },
  {
    name: 'platform',
    tab: '平台费率',
    value: 'Klook',
    addLabel: '新增平台',
    newValue: '新平台',
    id: 'klook',
    setMock: 'setPlatformEnabled',
    deleteMock: 'deletePlatform',
    prepareDisabled(repository: Repository) {
      repository.listPlatforms.mockResolvedValue([{
        id: 'klook',
        name: 'Klook',
        feeRate: 0.18,
        enabled: false
      }]);
    }
  },
  {
    name: 'non-CNY currency',
    tab: '币种汇率',
    value: '美元',
    addLabel: '新增币种',
    newValue: '新币种',
    id: 'USD',
    setMock: 'setCurrencyEnabled',
    deleteMock: 'deleteCurrency',
    prepareDisabled(repository: Repository) {
      repository.listCurrencies.mockResolvedValue([{
        code: 'USD',
        name: '美元',
        symbol: '$',
        cnyPerUnit: 7.3,
        enabled: false
      }]);
    }
  }
] as const;

afterEach(() => {
  vi.restoreAllMocks();
});

it('offers the four approved master-data tabs and loads their records', async () => {
  const repository = createRepository();
  render(<SettingsPage repository={repository} />);
  expect(await screen.findByDisplayValue('22座中巴')).toBeVisible();
  expect(screen.queryByRole('tab')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: '车型' })).toBeVisible();
  expect(screen.getByRole('button', { name: '成本项目' })).toBeVisible();
  expect(screen.getByRole('button', { name: '平台费率' })).toBeVisible();
  expect(screen.getByRole('button', { name: '币种汇率' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '平台费率' }));
  expect(await screen.findByDisplayValue('Klook')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '币种汇率' }));
  expect(await screen.findByDisplayValue('美元')).toBeVisible();
});

it('saves an edited platform fee and shows invalid percentages inline', async () => {
  const repository = createRepository();
  render(<SettingsPage repository={repository} />);
  fireEvent.click(screen.getByRole('button', { name: '平台费率' }));
  const row = (await screen.findByDisplayValue('Klook')).closest('tr')!;
  const feeInput = within(row).getByLabelText('Klook平台费率（%）');
  fireEvent.change(feeInput, { target: { value: '100' } });
  fireEvent.click(within(row).getByRole('button', { name: '保存' }));
  expect(await within(row).findByText('平台费率不能超过99.99%')).toBeVisible();
  expect(repository.savePlatform).not.toHaveBeenCalled();
  fireEvent.change(feeInput, { target: { value: '15' } });
  fireEvent.click(within(row).getByRole('button', { name: '保存' }));
  await waitFor(() => expect(repository.savePlatform).toHaveBeenCalledWith(expect.objectContaining({ id: 'klook', feeRate: 0.15 })));
});

it('accepts 99.99% and rejects values even slightly above the shared fee boundary', async () => {
  const repository = createRepository();
  render(<SettingsPage repository={repository} />);
  fireEvent.click(screen.getByRole('button', { name: '平台费率' }));
  const row = (await screen.findByDisplayValue('Klook')).closest('tr')!;
  const feeInput = within(row).getByLabelText('Klook平台费率（%）');

  fireEvent.change(feeInput, { target: { value: '99.99' } });
  fireEvent.click(within(row).getByRole('button', { name: '保存' }));
  await waitFor(() => expect(repository.savePlatform).toHaveBeenCalledWith(expect.objectContaining({ feeRate: 0.9999 })));

  repository.savePlatform.mockClear();
  fireEvent.change(feeInput, { target: { value: '99.991' } });
  fireEvent.click(within(row).getByRole('button', { name: '保存' }));
  expect(await within(row).findByRole('alert')).toHaveTextContent('平台费率不能超过99.99%');
  expect(repository.savePlatform).not.toHaveBeenCalled();
});

it.each(editorCases)('reactivates a persisted $name through the matching repository binding', async ({ tab, value, id, setMock, prepareDisabled }) => {
  const repository = createRepository();
  prepareDisabled(repository);
  render(<SettingsPage repository={repository} />);
  fireEvent.click(screen.getByRole('button', { name: tab }));
  const row = (await screen.findByDisplayValue(value)).closest('tr')!;

  fireEvent.click(within(row).getByRole('button', { name: '恢复可用' }));

  await waitFor(() => expect(repository[setMock]).toHaveBeenCalledWith(id, true));
  expect(within(row).getByRole('button', { name: '停用' })).toBeVisible();
});

it.each(editorCases)('keeps a persisted $name unchanged when the repository updates zero records', async ({ tab, value, id, setMock }) => {
  const repository = createRepository();
  repository[setMock].mockResolvedValueOnce(0);
  render(<SettingsPage repository={repository} />);
  fireEvent.click(screen.getByRole('button', { name: tab }));
  const row = (await screen.findByDisplayValue(value)).closest('tr')!;

  fireEvent.click(within(row).getByRole('button', { name: '停用' }));

  expect(await within(row).findByRole('alert')).toHaveTextContent('停用失败：记录不存在');
  expect(repository[setMock]).toHaveBeenCalledWith(id, false);
  expect(within(row).getByRole('button', { name: '停用' })).toBeVisible();
});

it.each(editorCases)('toggles an unsaved $name locally without calling the repository', async ({ tab, addLabel, newValue, setMock }) => {
  const repository = createRepository();
  render(<SettingsPage repository={repository} />);
  fireEvent.click(screen.getByRole('button', { name: tab }));
  fireEvent.click(screen.getByRole('button', { name: addLabel }));
  const row = screen.getByDisplayValue(newValue).closest('tr')!;

  fireEvent.click(within(row).getByRole('button', { name: '停用' }));

  expect(repository[setMock]).not.toHaveBeenCalled();
  expect(within(row).getByRole('button', { name: '恢复可用' })).toBeVisible();
});

it('preserves newer row changes while another row save is pending and serializes that row actions', async () => {
  const repository = createRepository();
  repository.listVehicles.mockResolvedValue([
    { id: 'bus-22', name: '22座中巴', capacity: 22, prices: { low: 1600, peak: 1800, superPeak: 2200 }, enabled: true },
    { id: 'van-9', name: '9座商务车', capacity: 9, prices: { low: 900, peak: 1100, superPeak: 1300 }, enabled: true }
  ]);
  const save = deferred<string>();
  repository.saveVehicle.mockImplementationOnce(() => save.promise);
  const confirm = vi.spyOn(window, 'confirm');
  render(<SettingsPage repository={repository} />);
  const savingRow = (await screen.findByDisplayValue('22座中巴')).closest('tr')!;
  const editingInput = await screen.findByDisplayValue('9座商务车');

  fireEvent.click(within(savingRow).getByRole('button', { name: '保存' }));
  await waitFor(() => expect(repository.saveVehicle).toHaveBeenCalledTimes(1));
  expect(within(savingRow).getByRole('button', { name: '保存' })).toBeDisabled();
  expect(within(savingRow).getByRole('button', { name: '停用' })).toBeDisabled();
  expect(within(savingRow).getByRole('button', { name: '删除' })).toBeDisabled();

  fireEvent.click(within(savingRow).getByRole('button', { name: '停用' }));
  fireEvent.click(within(savingRow).getByRole('button', { name: '删除' }));
  expect(repository.setVehicleEnabled).not.toHaveBeenCalled();
  expect(repository.deleteVehicle).not.toHaveBeenCalled();
  expect(confirm).not.toHaveBeenCalled();

  fireEvent.change(editingInput, { target: { value: '保留的新名称' } });
  save.resolve('bus-22');

  await waitFor(() => expect(within(savingRow).getByRole('button', { name: '保存' })).toBeEnabled());
  expect(screen.getByDisplayValue('保留的新名称')).toBeVisible();
});

it('requires confirmation before deleting a persisted vehicle', async () => {
  const repository = createRepository();
  const confirm = vi.spyOn(window, 'confirm');
  confirm.mockReturnValueOnce(false).mockReturnValueOnce(true);
  render(<SettingsPage repository={repository} />);
  const row = (await screen.findByDisplayValue('22座中巴')).closest('tr')!;

  fireEvent.click(within(row).getByRole('button', { name: '删除' }));
  expect(confirm).toHaveBeenCalledWith('确认永久删除车型“22座中巴”吗？删除后无法恢复。');
  expect(repository.deleteVehicle).not.toHaveBeenCalled();
  expect(screen.getByDisplayValue('22座中巴')).toBeVisible();

  await waitFor(() => expect(within(row).getByRole('button', { name: '删除' })).toBeEnabled());
  fireEvent.click(within(row).getByRole('button', { name: '删除' }));
  await waitFor(() => expect(repository.deleteVehicle).toHaveBeenCalledWith('bus-22'));
  expect(screen.queryByDisplayValue('22座中巴')).not.toBeInTheDocument();
});

it.each([
  {
    tab: '成本项目',
    value: '导游费',
    type: '成本项目',
    deleteMock: 'deleteCostTemplate',
    id: 'guide'
  },
  {
    tab: '平台费率',
    value: 'Klook',
    type: '平台',
    deleteMock: 'deletePlatform',
    id: 'klook'
  },
  {
    tab: '币种汇率',
    value: '美元',
    type: '币种',
    deleteMock: 'deleteCurrency',
    id: 'USD'
  }
] as const)(
  'deletes a persisted $type after confirmation',
  async ({ tab, value, type, deleteMock, id }) => {
    const repository = createRepository();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<SettingsPage repository={repository} />);
    fireEvent.click(screen.getByRole('button', { name: tab }));
    const row = (await screen.findByDisplayValue(value)).closest('tr')!;

    fireEvent.click(within(row).getByRole('button', { name: '删除' }));

    await waitFor(() => expect(repository[deleteMock]).toHaveBeenCalledWith(id));
    expect(window.confirm).toHaveBeenCalledWith(
      `确认永久删除${type}“${value}”吗？删除后无法恢复。`
    );
    expect(screen.queryByDisplayValue(value)).not.toBeInTheDocument();
  }
);

it.each(editorCases)('removes an unsaved $name without confirmation or repository deletion', async ({ tab, addLabel, newValue, deleteMock }) => {
  const repository = createRepository();
  const confirm = vi.spyOn(window, 'confirm');
  render(<SettingsPage repository={repository} />);
  fireEvent.click(screen.getByRole('button', { name: tab }));
  fireEvent.click(screen.getByRole('button', { name: addLabel }));
  const row = screen.getByDisplayValue(newValue).closest('tr')!;

  fireEvent.click(within(row).getByRole('button', { name: '删除' }));

  expect(confirm).not.toHaveBeenCalled();
  expect(repository[deleteMock]).not.toHaveBeenCalled();
  expect(screen.queryByDisplayValue(newValue)).not.toBeInTheDocument();
});

it.each(editorCases)('keeps a persisted $name when repository deletion fails', async ({ tab, value, deleteMock }) => {
  const repository = createRepository();
  repository[deleteMock].mockRejectedValueOnce(new Error('磁盘不可用'));
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  render(<SettingsPage repository={repository} />);
  fireEvent.click(screen.getByRole('button', { name: tab }));
  const row = (await screen.findByDisplayValue(value)).closest('tr')!;

  fireEvent.click(within(row).getByRole('button', { name: '删除' }));

  expect(await within(row).findByRole('alert')).toHaveTextContent('删除失败：磁盘不可用');
  expect(screen.getByDisplayValue(value)).toBeVisible();
});

it.each(editorCases)('keeps a disabled $name disabled when reactivation fails', async ({ tab, value, setMock, prepareDisabled }) => {
  const repository = createRepository();
  prepareDisabled(repository);
  repository[setMock].mockRejectedValueOnce(new Error('磁盘不可用'));
  render(<SettingsPage repository={repository} />);
  fireEvent.click(screen.getByRole('button', { name: tab }));
  const row = (await screen.findByDisplayValue(value)).closest('tr')!;

  fireEvent.click(within(row).getByRole('button', { name: '恢复可用' }));

  expect(await within(row).findByRole('alert')).toHaveTextContent('恢复失败：磁盘不可用');
  expect(within(row).getByRole('button', { name: '恢复可用' })).toBeVisible();
});

it('adds, saves, and disables a cost template through visible controls', async () => {
  const repository = createRepository();
  render(<SettingsPage repository={repository} />);
  fireEvent.click(screen.getByRole('button', { name: '成本项目' }));
  fireEvent.click(screen.getByRole('button', { name: '新增成本项目' }));

  const name = screen.getByDisplayValue('新成本项目');
  const row = name.closest('tr')!;
  fireEvent.change(name, { target: { value: '领队服务费' } });
  fireEvent.change(within(row).getByLabelText('领队服务费分类'), { target: { value: '人工' } });
  fireEvent.change(within(row).getByLabelText('领队服务费备注'), { target: { value: '按团确认' } });
  fireEvent.change(within(row).getByLabelText('领队服务费默认计费方式'), { target: { value: 'perTraveler' } });
  fireEvent.click(within(row).getByRole('button', { name: '保存' }));
  await waitFor(() => expect(repository.saveCostTemplate).toHaveBeenCalledWith(expect.objectContaining({
    name: '领队服务费',
    category: '人工',
    note: '按团确认',
    defaultRule: 'perTraveler'
  })));
  const saved = repository.saveCostTemplate.mock.calls.at(-1)![0];
  fireEvent.click(within(row).getByRole('button', { name: '停用' }));
  await waitFor(() => expect(repository.setCostTemplateEnabled).toHaveBeenCalledWith(saved.id, false));
  expect(within(row).getByRole('button', { name: '恢复可用' })).toBeVisible();
});

it('renders canonical CNY as immutable and enabled at rate 1', async () => {
  const repository = createRepository();
  repository.listCurrencies.mockResolvedValue([
    { code: 'CNY', name: '人民币', symbol: '¥', cnyPerUnit: 1, enabled: true },
    { code: 'USD', name: '美元', symbol: '$', cnyPerUnit: 7.3, enabled: true }
  ]);
  render(<SettingsPage repository={repository} />);
  fireEvent.click(screen.getByRole('button', { name: '币种汇率' }));
  const cnyRow = (await screen.findByDisplayValue('人民币')).closest('tr')!;

  expect(within(cnyRow).getByLabelText('人民币代码')).toHaveAttribute('readonly');
  expect(within(cnyRow).getByLabelText('人民币人民币汇率')).toHaveValue(1);
  expect(within(cnyRow).getByLabelText('人民币人民币汇率')).toHaveAttribute('readonly');
  expect(within(cnyRow).getByText('基准币种')).toBeVisible();
  expect(within(cnyRow).queryByRole('button', { name: '停用' })).not.toBeInTheDocument();
  expect(within(cnyRow).queryByRole('button', { name: '恢复可用' })).not.toBeInTheDocument();
  expect(within(cnyRow).queryByRole('button', { name: '删除' })).not.toBeInTheDocument();
});

it('adds, saves, and disables a platform', async () => {
  const repository = createRepository();
  render(<SettingsPage repository={repository} />);
  fireEvent.click(screen.getByRole('button', { name: '平台费率' }));
  fireEvent.click(screen.getByRole('button', { name: '新增平台' }));

  const name = screen.getByDisplayValue('新平台');
  const row = name.closest('tr')!;
  fireEvent.change(name, { target: { value: 'GetYourGuide' } });
  fireEvent.change(within(row).getByLabelText('GetYourGuide平台费率（%）'), { target: { value: '22' } });
  fireEvent.click(within(row).getByRole('button', { name: '保存' }));
  await waitFor(() => expect(repository.savePlatform).toHaveBeenCalledWith(expect.objectContaining({ name: 'GetYourGuide', feeRate: 0.22 })));
  const saved = repository.savePlatform.mock.calls.at(-1)![0];
  fireEvent.click(within(row).getByRole('button', { name: '停用' }));
  await waitFor(() => expect(repository.setPlatformEnabled).toHaveBeenCalledWith(saved.id, false));
});

it('adds a currency with a normalized real code, rejects duplicates, and can disable it', async () => {
  const repository = createRepository();
  render(<SettingsPage repository={repository} />);
  fireEvent.click(screen.getByRole('button', { name: '币种汇率' }));
  await screen.findByDisplayValue('美元');
  expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
    '代码', '币种名称', '人民币/单位', '操作'
  ]);
  expect(screen.queryByLabelText('美元符号')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '新增币种' }));

  const code = screen.getByLabelText('新币种代码');
  const row = code.closest('tr')!;
  expect(code).not.toHaveAttribute('readonly');
  fireEvent.change(code, { target: { value: ' usd ' } });
  fireEvent.click(within(row).getByRole('button', { name: '保存' }));
  expect(await within(row).findByText('币种代码已存在')).toBeVisible();
  expect(repository.saveCurrency).not.toHaveBeenCalled();

  fireEvent.change(code, { target: { value: ' eur ' } });
  fireEvent.change(within(row).getByLabelText('EUR币种名称'), { target: { value: '欧元' } });
  fireEvent.change(within(row).getByLabelText('欧元人民币汇率'), { target: { value: '8.2' } });
  fireEvent.click(within(row).getByRole('button', { name: '保存' }));

  await waitFor(() => expect(repository.saveCurrency).toHaveBeenCalledWith({ code: 'EUR', name: '欧元', symbol: 'EUR', cnyPerUnit: 8.2, enabled: true }));
  expect(within(row).getByLabelText('欧元代码')).toHaveValue('EUR');
  expect(within(row).getByLabelText('欧元代码')).toHaveAttribute('readonly');
  fireEvent.click(within(row).getByRole('button', { name: '停用' }));
  await waitFor(() => expect(repository.setCurrencyEnabled).toHaveBeenCalledWith('EUR', false));
});

it('adds and saves a vehicle before disabling it', async () => {
  const repository = createRepository();
  render(<SettingsPage repository={repository} />);
  await screen.findByDisplayValue('22座中巴');
  fireEvent.click(screen.getByRole('button', { name: '新增车型' }));
  const name = screen.getByDisplayValue('新车型');
  const row = name.closest('tr')!;
  fireEvent.change(name, { target: { value: '9座商务车' } });
  fireEvent.change(within(row).getByLabelText('9座商务车核载人数'), { target: { value: '9' } });
  fireEvent.click(within(row).getByRole('button', { name: '保存' }));
  await waitFor(() => expect(repository.saveVehicle).toHaveBeenCalledWith(expect.objectContaining({ name: '9座商务车', capacity: 9 })));
  const saved = repository.saveVehicle.mock.calls.at(-1)![0];
  fireEvent.click(within(row).getByRole('button', { name: '停用' }));
  await waitFor(() => expect(repository.setVehicleEnabled).toHaveBeenCalledWith(saved.id, false));
});

it('shows localized row errors when save or enable-state update rejects and preserves the row state', async () => {
  const repository = createRepository();
  repository.saveVehicle.mockRejectedValueOnce(new Error('磁盘不可用'));
  repository.setVehicleEnabled.mockRejectedValueOnce(new Error('网络中断'));
  render(<SettingsPage repository={repository} />);
  const row = (await screen.findByDisplayValue('22座中巴')).closest('tr')!;

  fireEvent.click(within(row).getByRole('button', { name: '保存' }));
  expect(await within(row).findByText('保存失败：磁盘不可用')).toBeVisible();
  fireEvent.click(within(row).getByRole('button', { name: '停用' }));
  expect(await within(row).findByText('停用失败：网络中断')).toBeVisible();
  expect(within(row).getByRole('button', { name: '停用' })).toBeVisible();
});
