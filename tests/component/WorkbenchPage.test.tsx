import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { vi } from 'vitest';
import type { VehicleRecord } from '../../src/renderer/db/database';
import { WorkbenchPage } from '../../src/renderer/features/workbench/WorkbenchPage';
import {
  createDefaultDraft,
  type PricingDraft
} from '../../src/renderer/features/workbench/usePricingDraft';
import { PLAN_PACKAGE_V1_LIMITS } from '../../src/renderer/domain/library/schemas';

const vehicles: VehicleRecord[] = [
  { id: 'bus-22', name: '22座中巴', capacity: 22, prices: { low: 1600, peak: 1800, superPeak: 2200 }, enabled: true },
  { id: 'bus-35', name: '35座大巴', capacity: 35, prices: { low: 2400, peak: 2800, superPeak: 3400 }, enabled: true }
];

const repository = {
  listVehicles: vi.fn(async () => vehicles),
  listCostTemplates: vi.fn(async () => []),
  listPlatforms: vi.fn(async () => [{ id: 'direct', name: '直销', feeRate: 0, enabled: true }]),
  listCurrencies: vi.fn(async () => [{ code: 'CNY', name: '人民币', symbol: '¥', cnyPerUnit: 1, enabled: true }])
};

it('defaults new drafts to driver and guide staffing', () => {
  expect(createDefaultDraft().staffingMode).toBe('driverGuide');
});

it('defaults 22 seats to 20 and accepts a lower custom sellable limit', async () => {
  render(<WorkbenchPage repository={repository} />);
  expect(screen.getByLabelText('车型核载人数')).toHaveValue('22');
  expect(screen.getByLabelText('最大可售人数')).toHaveValue('20');
  fireEvent.change(screen.getByLabelText('最大可售人数'), { target: { value: '16' } });
  expect(await screen.findByText('16 最大可售')).toBeVisible();
  expect(screen.getByText('上限 16')).toBeVisible();
  expect(screen.queryByText(/计算范围：/)).not.toBeInTheDocument();
  expect(screen.getByLabelText('定价基准人数')).toHaveValue('10');
});

it('switches staffing limits while preserving an explicitly lowered maximum', () => {
  render(<WorkbenchPage repository={repository} />);
  const capacity = screen.getByLabelText('车型核载人数');
  const maximum = screen.getByLabelText('最大可售人数');

  fireEvent.change(capacity, { target: { value: '14' } });
  expect(maximum).toHaveValue('12');

  fireEvent.click(screen.getByRole('button', { name: '仅司机' }));
  expect(maximum).toHaveValue('13');
  expect(screen.getByText('1 预留座位')).toBeVisible();
  expect(screen.getByText('上限 13')).toBeVisible();

  fireEvent.change(maximum, { target: { value: '10' } });
  fireEvent.click(screen.getByRole('button', { name: '司机＋导游' }));
  expect(maximum).toHaveValue('10');
  expect(screen.getByText('2 预留座位')).toBeVisible();
});

it('clamps benchmark and maximum when switching to driver and guide', () => {
  render(<WorkbenchPage repository={repository} />);
  fireEvent.change(screen.getByLabelText('车型核载人数'), { target: { value: '14' } });
  fireEvent.click(screen.getByRole('button', { name: '仅司机' }));
  fireEvent.change(screen.getByLabelText('定价基准人数'), { target: { value: '13' } });

  fireEvent.click(screen.getByRole('button', { name: '司机＋导游' }));

  expect(screen.getByLabelText('最大可售人数')).toHaveValue('12');
  expect(screen.getByLabelText('定价基准人数')).toHaveValue('12');
});

it('replaces the unique vehicle cost row when another vehicle is selected', async () => {
  render(<WorkbenchPage repository={repository} />);
  const vehicle = await screen.findByLabelText('选择车型');
  fireEvent.change(vehicle, { target: { value: 'bus-22' } });
  fireEvent.change(vehicle, { target: { value: 'bus-35' } });
  await waitFor(() => expect(screen.getAllByRole('textbox', { name: '车辆费用名称（只读）' })).toHaveLength(1));
  expect(screen.getByRole('textbox', { name: '车辆费用名称（只读）' })).toHaveValue('车辆费用');
  expect(screen.getByLabelText('车辆费用淡季单价')).toHaveValue('2400');
  expect(screen.getByLabelText('车型核载人数')).toHaveValue('35');
  expect(screen.getByLabelText('最大可售人数')).toHaveValue('33');
});

it('edits all three seasonal prices, billing rule, and marks a vehicle override', async () => {
  render(<WorkbenchPage repository={repository} />);
  fireEvent.change(await screen.findByLabelText('选择车型'), { target: { value: 'bus-22' } });
  fireEvent.change(screen.getByLabelText('车辆费用计费方式'), { target: { value: 'perTraveler' } });
  fireEvent.change(screen.getByLabelText('车辆费用淡季单价'), { target: { value: '1700' } });
  fireEvent.change(screen.getByLabelText('车辆费用旺季单价'), { target: { value: '1900' } });
  fireEvent.change(screen.getByLabelText('车辆费用超旺季单价'), { target: { value: '2300' } });
  expect(screen.getByText('本商品专用设置')).toBeVisible();
  expect(screen.getByLabelText('车辆费用计费方式')).toHaveValue('perTraveler');
  expect(screen.getByLabelText('车辆费用淡季单价')).toHaveValue('1700');
  expect(screen.getByLabelText('车辆费用旺季单价')).toHaveValue('1900');
  expect(screen.getByLabelText('车辆费用超旺季单价')).toHaveValue('2300');
});

it('shows the unified product override badge when max sellable is below the selected vehicle default', async () => {
  render(<WorkbenchPage repository={repository} />);
  fireEvent.change(await screen.findByLabelText('选择车型'), { target: { value: 'bus-22' } });
  fireEvent.change(screen.getByLabelText('最大可售人数'), { target: { value: '16' } });

  expect(screen.getByText('本商品专用设置')).toBeVisible();
});

it('marks results stale whenever the visible pricing-mode value is invalid', () => {
  const { container } = render(<WorkbenchPage repository={repository} />);
  fireEvent.click(screen.getByRole('radio', { name: '固定平台前净价' }));
  fireEvent.change(screen.getByLabelText('平台前净价（元/人）'), { target: { value: '' } });
  expect(screen.getByText('请输入大于0的平台前净价')).toBeVisible();
  expect(container).not.toHaveTextContent('NaN');
  expect(screen.getByText('计算有误，逐档结果暂不可用')).toBeVisible();
  fireEvent.click(screen.getByRole('radio', { name: '按成本加价' }));
  fireEvent.change(screen.getByLabelText('成本加价率（%）'), { target: { value: '-1' } });
  expect(screen.getByText('成本加价率不能小于0')).toBeVisible();
  expect(container).not.toHaveTextContent('NaN');
  expect(screen.getByText('计算有误，渠道报价暂不可用')).toBeVisible();
});

it('uses explicit season tabs and allows the benchmark tier to be selected', () => {
  render(<WorkbenchPage repository={repository} />);
  fireEvent.click(screen.getByRole('button', { name: '超旺季' }));
  expect(screen.getByRole('button', { name: '超旺季' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.change(screen.getByLabelText('定价基准人数'), { target: { value: '16' } });
  expect(screen.getByLabelText('定价基准人数')).toHaveValue('16');
});

it('does not commit an invalid fixed quote and restores its cached error when returning to the mode', () => {
  render(<WorkbenchPage repository={repository} />);

  fireEvent.click(screen.getByRole('radio', { name: '固定平台前净价' }));
  expect(screen.getByRole('radio', { name: '固定平台前净价' })).toBeChecked();
  expect(screen.getByText('请输入大于0的平台前净价')).toBeVisible();

  fireEvent.change(screen.getByLabelText('平台前净价（元/人）'), { target: { value: '680' } });
  expect(screen.queryByText('请输入大于0的平台前净价')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('平台前净价（元/人）'), { target: { value: '' } });
  fireEvent.click(screen.getByRole('radio', { name: '按成本加价' }));
  fireEvent.click(screen.getByRole('radio', { name: '固定平台前净价' }));

  expect(screen.getByText('请输入大于0的平台前净价')).toBeVisible();
  expect(screen.getByLabelText('平台前净价（元/人）')).toHaveValue('');
});

it('marks results stale for invalid visible capacity or sellable limit and recovers after repair', () => {
  render(<WorkbenchPage repository={repository} />);
  const capacity = screen.getByLabelText('车型核载人数');
  const limit = screen.getByLabelText('最大可售人数');

  fireEvent.change(capacity, { target: { value: '' } });
  expect(capacity).toHaveValue('');
  expect(screen.getByText('核载人数必须是大于2的整数')).toBeVisible();
  expect(screen.getByText('容量关系暂不可用')).toBeVisible();
  expect(screen.getByText('计算有误，逐档结果暂不可用')).toBeVisible();

  fireEvent.change(capacity, { target: { value: '22.5' } });
  expect(screen.getByText('核载人数必须是大于2的整数')).toBeVisible();
  fireEvent.change(capacity, { target: { value: '22' } });

  fireEvent.change(screen.getByLabelText('定价基准人数'), { target: { value: '20' } });
  fireEvent.change(limit, { target: { value: '21' } });
  expect(limit).toHaveValue('21');
  expect(screen.getByText('最大可售人数必须在1到20之间')).toBeVisible();
  expect(screen.getByText('容量关系暂不可用')).toBeVisible();
  expect(screen.getByText('计算有误，渠道报价暂不可用')).toBeVisible();

  fireEvent.change(limit, { target: { value: '16' } });
  expect(screen.queryByText('最大可售人数必须在1到20之间')).not.toBeInTheDocument();
  expect(screen.getByLabelText('定价基准人数')).toHaveValue('16');
});

it.each(['', '16.5'])('keeps a safe sellable upper-limit display for an invalid visible value of %j', (value) => {
  render(<WorkbenchPage repository={repository} />);

  fireEvent.change(screen.getByLabelText('最大可售人数'), { target: { value } });

  expect(screen.getByText('最大可售人数必须在1到20之间')).toBeVisible();
  expect(screen.getByText('上限 20')).toBeVisible();
  expect(screen.queryByText(/NaN/)).not.toBeInTheDocument();
});

it('caps the editable pricing tier range at the shared package limit', () => {
  let latestDraft: PricingDraft | undefined;
  render(<WorkbenchPage repository={repository} onDraftChange={(draft) => { latestDraft = draft; }} />);

  fireEvent.change(screen.getByLabelText('车型核载人数'), { target: { value: '503' } });
  expect(screen.getByLabelText('最大可售人数')).toHaveValue(String(PLAN_PACKAGE_V1_LIMITS.maxTiersPerVersion));
  expect(screen.getByText(`上限 ${PLAN_PACKAGE_V1_LIMITS.maxTiersPerVersion}`)).toBeVisible();

  fireEvent.change(screen.getByLabelText('最大可售人数'), { target: { value: '501' } });
  expect(screen.getByText(`最大可售人数必须在1到${PLAN_PACKAGE_V1_LIMITS.maxTiersPerVersion}之间`)).toBeVisible();
  expect(latestDraft?.customMaxSellable).toBe(PLAN_PACKAGE_V1_LIMITS.maxTiersPerVersion + 1);
});

it('marks results stale for invalid visible cost quantities and prices', async () => {
  const { container } = render(<WorkbenchPage repository={repository} />);
  fireEvent.change(await screen.findByLabelText('选择车型'), { target: { value: 'bus-22' } });

  fireEvent.change(screen.getByLabelText('车辆费用数量'), { target: { value: '0' } });
  expect(screen.getByText('数量必须是大于0的整数')).toBeVisible();
  fireEvent.change(screen.getByLabelText('车辆费用旺季单价'), { target: { value: '-1' } });
  expect(screen.getByText('旺季单价必须是大于或等于0的数字')).toBeVisible();
  expect(container).not.toHaveTextContent('NaN');
  expect(screen.getByText('计算有误，逐档结果暂不可用')).toBeVisible();

  fireEvent.change(screen.getByLabelText('车辆费用数量'), { target: { value: '2' } });
  fireEvent.change(screen.getByLabelText('车辆费用旺季单价'), { target: { value: '1900' } });
  expect(screen.queryByText('数量必须是大于0的整数')).not.toBeInTheDocument();
  expect(screen.queryByText('旺季单价必须是大于或等于0的数字')).not.toBeInTheDocument();
});

it('edits cost category and note, removes a row explicitly, and invalidates a blank required name', async () => {
  render(<WorkbenchPage repository={repository} />);
  fireEvent.click(screen.getByRole('button', { name: '新增成本项目' }));

  const name = screen.getByDisplayValue('新成本项目');
  const row = name.closest('tr')!;
  fireEvent.change(within(row).getByLabelText('新成本项目分类'), { target: { value: '体验' } });
  fireEvent.change(within(row).getByLabelText('新成本项目备注'), { target: { value: '雨天取消' } });
  fireEvent.change(name, { target: { value: '' } });
  expect(await within(row).findByRole('alert')).toHaveTextContent('成本名称不能为空');
  expect(screen.getByText('计算有误，逐档结果暂不可用')).toBeVisible();

  fireEvent.change(within(row).getByLabelText('成本项目名称'), { target: { value: '夜游体验' } });
  fireEvent.click(within(row).getByRole('button', { name: '移除 夜游体验' }));
  expect(screen.queryByDisplayValue('夜游体验')).not.toBeInTheDocument();
});

it('shows repository loading, preserves partial data, and retries failed sources', async () => {
  const retryingRepository = {
    listVehicles: vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(vehicles),
    listCostTemplates: vi.fn(async () => [{ id: 'guide', name: '导游费', defaultRule: 'fixed' as const, enabled: true }]),
    listPlatforms: vi.fn(async () => [{ id: 'direct', name: '直销', feeRate: 0, enabled: true }]),
    listCurrencies: vi.fn(async () => [{ code: 'CNY', name: '人民币', symbol: '¥', cnyPerUnit: 1, enabled: true }])
  };

  render(<WorkbenchPage repository={retryingRepository} />);
  expect(screen.getByText('正在加载基础资料…')).toBeVisible();
  expect(await screen.findByText('车型加载失败')).toBeVisible();
  expect(screen.getByDisplayValue('导游费')).toBeVisible();

  fireEvent.click(screen.getByRole('button', { name: '重试加载' }));
  await waitFor(() => expect(screen.getByLabelText('选择车型')).toHaveTextContent('22座中巴'));
  expect(screen.queryByText('车型加载失败')).not.toBeInTheDocument();
});

it('surfaces calculation errors from loaded master data', async () => {
  const invalidRepository = {
    ...repository,
    listPlatforms: vi.fn(async () => [{ id: 'bad', name: '错误平台', feeRate: 1, enabled: true }])
  };
  render(<WorkbenchPage repository={invalidRepository} />);
  expect(await screen.findByText(/核价计算暂不可用/)).toBeVisible();
});

it('connects tier, season, platform, and currency result views to the workbench', async () => {
  const resultsRepository = {
    ...repository,
    listPlatforms: vi.fn(async () => [
      { id: 'direct', name: '直销', feeRate: 0, enabled: true },
      { id: 'klook', name: 'Klook', feeRate: 0.18, enabled: true }
    ]),
    listCurrencies: vi.fn(async () => [
      { code: 'CNY', name: '人民币', symbol: '¥', cnyPerUnit: 1, enabled: true },
      { code: 'USD', name: '美元', symbol: '$', cnyPerUnit: 7.3, enabled: true }
    ])
  };

  render(<WorkbenchPage repository={resultsRepository} />);

  expect(await screen.findByRole('heading', { name: '报价联动中心' })).toBeVisible();
  expect(screen.getByRole('heading', { name: '多平台对应卖价' })).toBeVisible();
  expect(screen.getByRole('heading', { name: '关键盈亏与趋势' })).toBeVisible();
  expect(screen.getByRole('heading', { name: '1～20人逐档盈亏' })).toBeVisible();
  expect(screen.queryByText('SECTION 3')).not.toBeInTheDocument();
  expect(screen.queryByText('SECTION 4')).not.toBeInTheDocument();
  const directQuote = screen.getByRole('article', { name: '直销渠道报价' });
  expect(within(directQuote).getByText(/USD/)).toBeVisible();
  expect(screen.getByRole('article', { name: 'Klook渠道报价' })).toBeVisible();

  fireEvent.click(screen.getByRole('button', { name: '三季对比' }));
  expect(screen.getByRole('heading', { name: '超旺季' })).toBeVisible();

  fireEvent.click(screen.getByRole('button', { name: '单平台' }));
  expect(screen.getByLabelText('选择报价平台')).toBeVisible();
  expect(screen.getByRole('article', { name: '直销渠道报价' })).toBeVisible();
  expect(screen.queryByRole('article', { name: 'Klook渠道报价' })).not.toBeInTheDocument();
});

it('updates the channel quote and profit indicators from the same pricing change', async () => {
  render(<WorkbenchPage repository={repository} />);
  fireEvent.change(await screen.findByLabelText('选择车型'), { target: { value: 'bus-22' } });

  const directQuote = screen.getByRole('article', { name: '直销渠道报价' });
  const profitOverview = screen.getByRole('heading', { name: '关键盈亏与趋势' }).closest('section')!;
  expect(within(directQuote).getByText('CNY 216.00')).toBeVisible();
  expect(within(profitOverview).getByText('¥360')).toBeVisible();

  fireEvent.change(screen.getByLabelText('成本加价率（%）'), { target: { value: '25' } });
  expect(within(directQuote).getByText('CNY 225.00')).toBeVisible();
  expect(within(profitOverview).getByText('¥450')).toBeVisible();

  fireEvent.click(screen.getByRole('radio', { name: '固定平台前净价' }));
  fireEvent.change(screen.getByLabelText('平台前净价（元/人）'), { target: { value: '680' } });
  const fixedDirectQuote = screen.getByRole('article', { name: '直销渠道报价' });
  const fixedProfitOverview = screen.getByRole('heading', { name: '关键盈亏与趋势' }).closest('section')!;
  expect(within(fixedDirectQuote).getByText('CNY 680.00')).toBeVisible();
  expect(within(fixedProfitOverview).getByText('¥5,000')).toBeVisible();
});

it('keeps CNY equal to the platform base price when the CNY exchange rate is misconfigured', async () => {
  const misconfiguredCnyRepository = {
    ...repository,
    listPlatforms: vi.fn(async () => [{ id: 'klook', name: 'Klook', feeRate: 0.18, enabled: true }]),
    listCurrencies: vi.fn(async () => [
      { code: 'CNY', name: '人民币', symbol: '¥', cnyPerUnit: 2, enabled: true },
      { code: 'USD', name: '美元', symbol: '$', cnyPerUnit: 7.3, enabled: true }
    ])
  };

  render(<WorkbenchPage repository={misconfiguredCnyRepository} />);
  fireEvent.change(await screen.findByLabelText('选择车型'), { target: { value: 'bus-22' } });

  const klookQuote = await screen.findByRole('article', { name: 'Klook渠道报价' });
  expect(within(klookQuote).getByText('CNY 263.41')).toBeVisible();
  expect(within(klookQuote).getByText('USD 36.08')).toBeVisible();
  expect(screen.queryByText('¥131.71')).not.toBeInTheDocument();
});

it('always shows CNY before enabled foreign currencies when the CNY master record is disabled or missing', async () => {
  const noActiveCnyRepository = {
    ...repository,
    listCurrencies: vi.fn(async () => [
      { code: 'CNY', name: '人民币', symbol: '¥', cnyPerUnit: 1, enabled: false },
      { code: 'USD', name: '美元', symbol: '$', cnyPerUnit: 7.3, enabled: true }
    ])
  };

  render(<WorkbenchPage repository={noActiveCnyRepository} />);

  const directQuote = await screen.findByRole('article', { name: '直销渠道报价' });
  expect(within(directQuote).getByText(/^CNY /)).toBeVisible();
  expect(within(directQuote).getByText(/^USD /)).toBeVisible();
  expect(within(directQuote).queryByText(/^JPY /)).not.toBeInTheDocument();
});

it('retries only failed non-cost sources and preserves every edited or added draft cost', async () => {
  const retryingRepository = {
    listVehicles: vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(vehicles),
    listCostTemplates: vi.fn(async () => [{ id: 'guide', name: '导游费', defaultRule: 'fixed' as const, enabled: true }]),
    listPlatforms: vi.fn(async () => [{ id: 'direct', name: '直销', feeRate: 0, enabled: true }]),
    listCurrencies: vi.fn(async () => [{ code: 'CNY', name: '人民币', symbol: '¥', cnyPerUnit: 1, enabled: true }])
  };
  let latestDraft: PricingDraft | undefined;

  render(<WorkbenchPage repository={retryingRepository} onDraftChange={(draft) => { latestDraft = draft; }} />);
  expect(await screen.findByText('车型加载失败')).toBeVisible();

  fireEvent.change(screen.getByLabelText('导游费计费方式'), { target: { value: 'perTraveler' } });
  fireEvent.change(screen.getByLabelText('导游费数量'), { target: { value: '2' } });
  fireEvent.change(screen.getByLabelText('导游费淡季单价'), { target: { value: '100' } });
  fireEvent.change(screen.getByLabelText('导游费旺季单价'), { target: { value: '200' } });
  fireEvent.change(screen.getByLabelText('导游费超旺季单价'), { target: { value: '300' } });
  fireEvent.click(screen.getByRole('button', { name: '新增成本项目' }));
  fireEvent.change(screen.getByDisplayValue('新成本项目'), { target: { value: '自定义体验费' } });
  fireEvent.change(screen.getByLabelText('自定义体验费数量'), { target: { value: '3' } });
  fireEvent.change(screen.getByLabelText('自定义体验费淡季单价'), { target: { value: '40' } });
  fireEvent.change(screen.getByLabelText('自定义体验费旺季单价'), { target: { value: '50' } });
  fireEvent.change(screen.getByLabelText('自定义体验费超旺季单价'), { target: { value: '60' } });

  fireEvent.click(screen.getByRole('button', { name: '重试加载' }));
  await waitFor(() => expect(screen.getByLabelText('选择车型')).toHaveTextContent('22座中巴'));

  expect(retryingRepository.listVehicles).toHaveBeenCalledTimes(2);
  expect(retryingRepository.listCostTemplates).toHaveBeenCalledTimes(1);
  expect(retryingRepository.listPlatforms).toHaveBeenCalledTimes(1);
  expect(retryingRepository.listCurrencies).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText('导游费数量')).toHaveValue('2');
  expect(screen.getByLabelText('导游费旺季单价')).toHaveValue('200');
  expect(screen.getByLabelText('自定义体验费数量')).toHaveValue('3');
  expect(screen.getByLabelText('自定义体验费超旺季单价')).toHaveValue('60');
  expect(latestDraft?.costs).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: 'guide', billingRule: 'perTraveler', quantity: 2, prices: { low: 100, peak: 200, superPeak: 300 } }),
    expect.objectContaining({ name: '自定义体验费', quantity: 3, prices: { low: 40, peak: 50, superPeak: 60 } })
  ]));
});
