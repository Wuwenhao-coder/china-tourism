import 'fake-indexeddb/auto';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { afterEach, expect, it, vi } from 'vitest';
import { App } from '../../src/renderer/App';
import { calculatePricing, type PricingInput } from '../../src/renderer/domain/pricing/calculator';
import { db } from '../../src/renderer/db/database';
import { productRepository } from '../../src/renderer/db/productRepository';
import { versionRepository } from '../../src/renderer/db/versionRepository';

afterEach(async () => {
  vi.restoreAllMocks();
  await db.delete();
});

it('opens on the pricing workbench', () => {
  render(<App />);
  expect(screen.getByRole('heading', { name: '核价工作台' })).toBeVisible();
  expect(screen.getByText('Gala')).toBeVisible();
  expect(screen.queryByText('乐达')).not.toBeInTheDocument();
  expect(screen.getByText('入境游核价')).toBeVisible();
});

it('opens the settings page from the navigation', () => {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: '基础资料' }));
  expect(screen.getByRole('heading', { name: '基础资料设置' })).toBeVisible();
});

it('从产品库打开本地方案导入对话框', () => {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: '产品库' }));
  fireEvent.click(screen.getByRole('button', { name: '导入方案' }));

  expect(screen.getByRole('dialog', { name: '导入方案文件' })).toBeVisible();
  expect(screen.getByLabelText('选择方案文件')).toHaveAttribute('accept', expect.stringContaining('.tourplan'));
  expect(screen.getByLabelText('选择方案文件')).toHaveAttribute('accept', expect.stringContaining('.json'));
});

it('把详情页预留按钮接到单版本方案文件下载', async () => {
  await db.delete();
  await db.open();
  const product = await productRepository.create({ code: 'DOWNLOAD-001', name: '下载方案', tags: [] });
  const input = createRaceDraft(12);
  await versionRepository.saveSnapshot(product.id, '下载版本', input, calculatePricing(input));
  const filenames: string[] = [];
  const clickDownload = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    expect(this.isConnected).toBe(true);
    filenames.push(this.download);
  });
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:plan-package') });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });

  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: '产品库' }));
  fireEvent.click(within((await screen.findByText('下载方案')).closest('article')!).getByRole('button', { name: '查看版本' }));
  fireEvent.click(await screen.findByRole('button', { name: '导出方案' }));

  await waitFor(() => expect(clickDownload).toHaveBeenCalledOnce());
  expect(URL.createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:plan-package');
  expect(filenames).toEqual([expect.stringMatching(/^tour-plan-[0-9a-f-]+\.tourplan$/)]);
  expect(document.querySelector('a[download]')).not.toBeInTheDocument();
});

it('does not start a download when a legacy snapshot fails export validation', async () => {
  await db.delete();
  await db.open();
  const product = await productRepository.create({ code: 'DOWNLOAD-INVALID', name: '异常历史方案', tags: [] });
  const input = createRaceDraft(12);
  const results = calculatePricing(input);
  results.tiers[0]!.profit += 1;
  await db.pricingVersions.add({
    id: 'legacy-invalid-version',
    productId: product.id,
    versionNumber: 1,
    name: '异常历史版本',
    description: '',
    createdAt: new Date().toISOString(),
    schemaVersion: 1,
    inputs: input,
    results
  });
  const clickDownload = vi.spyOn(HTMLAnchorElement.prototype, 'click');
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:should-not-exist') });

  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: '产品库' }));
  fireEvent.click(within((await screen.findByText('异常历史方案')).closest('article')!).getByRole('button', { name: '查看版本' }));
  fireEvent.click(await screen.findByRole('button', { name: '导出方案' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('导出方案失败：方案文件业务数据不一致');
  expect(URL.createObjectURL).not.toHaveBeenCalled();
  expect(clickDownload).not.toHaveBeenCalled();
  expect(document.querySelector('a[download]')).not.toBeInTheDocument();
});

it('does not start a download when a legacy snapshot exceeds the UTF-8 byte limit', async () => {
  await db.delete();
  await db.open();
  const product = await productRepository.create({ code: 'DOWNLOAD-UTF8', name: '多字节历史方案', tags: [] });
  const input = createMultibyteOversizedDraft();
  await db.pricingVersions.add({
    id: 'legacy-utf8-version',
    productId: product.id,
    versionNumber: 1,
    name: '多字节历史版本',
    description: '',
    createdAt: new Date().toISOString(),
    schemaVersion: 1,
    inputs: input,
    results: calculatePricing(input)
  });
  const clickDownload = vi.spyOn(HTMLAnchorElement.prototype, 'click');
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:should-not-exist') });

  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: '产品库' }));
  fireEvent.click(within((await screen.findByText('多字节历史方案')).closest('article')!).getByRole('button', { name: '查看版本' }));
  fireEvent.click(await screen.findByRole('button', { name: '导出方案' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('导出方案失败：文件过大或内容异常');
  expect(URL.createObjectURL).not.toHaveBeenCalled();
  expect(clickDownload).not.toHaveBeenCalled();
});

it('releases the Blob URL and temporary anchor when the browser download click fails', async () => {
  await db.delete();
  await db.open();
  const product = await productRepository.create({ code: 'DOWNLOAD-FAIL', name: '下载失败方案', tags: [] });
  const input = createRaceDraft(12);
  await versionRepository.saveSnapshot(product.id, '下载失败版本', input, calculatePricing(input));
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    expect(this.isConnected).toBe(true);
    throw new Error('浏览器拒绝下载');
  });
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:failed-package') });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });

  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: '产品库' }));
  fireEvent.click(within((await screen.findByText('下载失败方案')).closest('article')!).getByRole('button', { name: '查看版本' }));
  fireEvent.click(await screen.findByRole('button', { name: '导出方案' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('导出方案失败：浏览器拒绝下载');
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:failed-package');
  expect(document.querySelector('a[download]')).not.toBeInTheDocument();
});

it('cleans up each independent Blob URL across repeated exports', async () => {
  await db.delete();
  await db.open();
  const product = await productRepository.create({ code: 'DOWNLOAD-TWICE', name: '重复下载方案', tags: [] });
  const input = createRaceDraft(12);
  await versionRepository.saveSnapshot(product.id, '重复下载版本', input, calculatePricing(input));
  const clickDownload = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  const createUrl = vi.fn().mockReturnValueOnce('blob:first-package').mockReturnValueOnce('blob:second-package');
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createUrl });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });

  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: '产品库' }));
  fireEvent.click(within((await screen.findByText('重复下载方案')).closest('article')!).getByRole('button', { name: '查看版本' }));
  const exportButton = await screen.findByRole('button', { name: '导出方案' });
  fireEvent.click(exportButton);
  await waitFor(() => expect(clickDownload).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(exportButton).toBeEnabled());
  fireEvent.click(exportButton);

  await waitFor(() => expect(clickDownload).toHaveBeenCalledTimes(2));
  expect(URL.revokeObjectURL).toHaveBeenNthCalledWith(1, 'blob:first-package');
  expect(URL.revokeObjectURL).toHaveBeenNthCalledWith(2, 'blob:second-package');
  expect(document.querySelector('a[download]')).not.toBeInTheDocument();
});

it('sanitizes an unexpected persisted version id before using it as a download filename', async () => {
  await db.delete();
  await db.open();
  const product = await productRepository.create({ code: 'DOWNLOAD-SAFE', name: '安全文件名', tags: [] });
  const input = createRaceDraft(12);
  const stored = await versionRepository.saveSnapshot(product.id, '异常 ID 版本', input, calculatePricing(input));
  await db.pricingVersions.delete(stored.id);
  await db.pricingVersions.add({ ...stored, id: '../unsafe\\version' });
  const filenames: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { filenames.push(this.download); });
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:safe-name') });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });

  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: '产品库' }));
  fireEvent.click(within((await screen.findByText('安全文件名')).closest('article')!).getByRole('button', { name: '查看版本' }));
  fireEvent.click(await screen.findByRole('button', { name: '导出方案' }));

  await waitFor(() => expect(filenames).toHaveLength(1));
  expect(filenames[0]).toMatch(/^tour-plan-[A-Za-z0-9_-]+\.tourplan$/);
  expect(filenames[0]).not.toMatch(/[./\\]{2}/);
});

it('opens a complete historical draft and saves edits as a new immutable version', async () => {
  await db.delete();
  await db.open();
  const product = await productRepository.create({ code: 'SH-DT-008', name: '历史方案产品', tags: [] });
  const original: PricingInput = {
    capacity: 18,
    staffingMode: 'driverGuide',
    customMaxSellable: 16,
    season: 'low',
    benchmarkPax: 8,
    pricingMode: { kind: 'markup', rate: 0.15 },
    costs: [{ id: 'private-guide', name: '专属导游', billingRule: 'fixed', quantity: 1, prices: { low: 900, peak: 1100, superPeak: 1500 } }],
    platforms: [{ id: 'partner', name: '合作渠道', feeRate: 0.12 }],
    currencies: [{ code: 'CNY', symbol: '¥', cnyPerUnit: 1 }, { code: 'EUR', symbol: '€', cnyPerUnit: 8.1 }]
  };
  const first = await versionRepository.saveSnapshot(product.id, '原始方案', original, calculatePricing(original));
  const immutableFirst = structuredClone(first);

  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: '产品库' }));
  fireEvent.click(await screen.findByRole('button', { name: '查看版本' }));
  fireEvent.click(await screen.findByRole('button', { name: '复制为新版本' }));

  expect(await screen.findByLabelText('车型核载人数')).toHaveValue('18');
  expect(screen.getByLabelText('最大可售人数')).toHaveValue('16');
  expect(screen.getByRole('button', { name: '淡季' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByLabelText('定价基准人数')).toHaveValue('8');
  expect(screen.getByRole('radio', { name: '按成本加价' })).toBeChecked();
  expect(screen.getByLabelText('成本加价率（%）')).toHaveValue('15');
  expect(screen.getByDisplayValue('专属导游')).toBeVisible();
  const partnerQuote = screen.getByRole('article', { name: '合作渠道渠道报价' });
  expect(within(partnerQuote).getByText('费率12.00%')).toBeVisible();
  expect(within(partnerQuote).getByText('EUR 18.15')).toHaveClass('currency-chip', 'is-neutral');
  fireEvent.change(screen.getByLabelText('车型核载人数'), { target: { value: '20' } });
  fireEvent.click(screen.getByRole('button', { name: '保存当前草稿' }));
  expect(await screen.findByRole('heading', { name: '保存为 V2' })).toBeVisible();
  fireEvent.change(screen.getByLabelText('版本名称'), { target: { value: '调整核载人数' } });
  fireEvent.click(screen.getByRole('button', { name: '确认保存' }));
  expect(await screen.findByText('V2 已保存')).toBeVisible();

  expect(await versionRepository.get(first.id)).toEqual(immutableFirst);
  const versions = await versionRepository.list(product.id);
  expect(versions).toHaveLength(2);
  expect(versions[1]?.inputs).toMatchObject({ capacity: 20, customMaxSellable: 18, season: 'low', benchmarkPax: 8, pricingMode: { kind: 'markup', rate: 0.15 }, platforms: original.platforms, currencies: original.currencies });
  expect(versions[1]?.inputs.costs).toEqual(original.costs.map((cost) => ({ ...cost, category: '', note: '' })));
});

it('只让最后一次选择的历史版本写入草稿、产品和提示', async () => {
  await db.delete();
  await db.open();
  const productA = await productRepository.create({ code: 'RACE-A', name: '竞态产品 A', tags: [] });
  const productB = await productRepository.create({ code: 'RACE-B', name: '竞态产品 B', tags: [] });
  const inputV1 = { ...createRaceDraft(14), customMaxSellable: 12 };
  const inputV2 = { ...createRaceDraft(26), customMaxSellable: 24 };
  const v1 = await versionRepository.saveSnapshot(productA.id, '较早选择', inputV1, calculatePricing(inputV1));
  const v2Stored = await versionRepository.saveSnapshot(productA.id, '最后选择', inputV2, calculatePricing(inputV2));
  const v2 = { ...v2Stored, productId: productB.id };
  const firstRequest = deferred<typeof v1 | undefined>();
  const lastRequest = deferred<typeof v2 | undefined>();
  const get = vi.fn((id: string) => id === v1.id ? firstRequest.promise : lastRequest.promise);
  const listSpy = vi.fn((productId: string) => versionRepository.list(productId));
  const versionStore = { ...versionRepository, get, list: listSpy };

  render(<App versionStore={versionStore} />);
  fireEvent.click(screen.getByRole('button', { name: '产品库' }));
  const productACard = (await screen.findByText('竞态产品 A')).closest('article')!;
  fireEvent.click(productACard.querySelector('button')!);
  const copyButtons = await screen.findAllByRole('button', { name: '复制为新版本' });
  fireEvent.click(copyButtons[1]!);
  fireEvent.click(copyButtons[0]!);

  await act(async () => { lastRequest.resolve(v2); await lastRequest.promise; });
  expect(await screen.findByLabelText('车型核载人数')).toHaveValue('26');
  expect(screen.getByText('已从 V2 创建可编辑草稿，原版本保持只读')).toBeVisible();
  await act(async () => { firstRequest.resolve(v1); await firstRequest.promise; });
  expect(screen.getByLabelText('车型核载人数')).toHaveValue('26');
  expect(screen.queryByText('已从 V1 创建可编辑草稿，原版本保持只读')).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: '保存当前草稿' }));
  await waitFor(() => expect(listSpy).toHaveBeenLastCalledWith(productB.id));
});

it('丢弃旧产品的保存准备响应，并把对话框版本号和提交目标绑定到当前产品', async () => {
  await db.delete();
  await db.open();
  const productA = await productRepository.create({ code: 'SAVE-A', name: '保存产品 A', tags: [] });
  const productB = await productRepository.create({ code: 'SAVE-B', name: '保存产品 B', tags: [] });
  const input = createRaceDraft(12);
  const versionA = await versionRepository.saveSnapshot(productA.id, 'A1', input, calculatePricing(input));
  const versionB = await versionRepository.saveSnapshot(productB.id, 'B1', input, calculatePricing(input));
  const delayedA = deferred<typeof versionA[]>();
  const aVersions = Array.from({ length: 9 }, (_, index) => ({ ...versionA, id: `a-${index + 1}`, versionNumber: index + 1 }));
  const list = vi.fn((productId: string) => productId === productA.id ? delayedA.promise : Promise.resolve([versionB]));
  const saveSnapshot = vi.fn(async (productId: string, name: string, inputs: PricingInput, results: ReturnType<typeof calculatePricing>, description = '') => ({ ...versionB, id: 'saved-b2', productId, name, inputs, results, description, versionNumber: 2 }));
  const versionStore = { ...versionRepository, list, saveSnapshot };

  render(<App versionStore={versionStore} />);
  fireEvent.click(screen.getByRole('button', { name: '产品库' }));
  fireEvent.click(within((await screen.findByText('保存产品 A')).closest('article')!).getByRole('button', { name: '继续核价' }));
  fireEvent.click(screen.getByRole('button', { name: '保存当前草稿' }));
  expect(screen.getByRole('button', { name: '正在准备保存…' })).toBeDisabled();

  fireEvent.click(screen.getByRole('button', { name: '产品库' }));
  fireEvent.click(within((await screen.findByText('保存产品 B')).closest('article')!).getByRole('button', { name: '继续核价' }));
  await act(async () => { delayedA.resolve(aVersions); await delayedA.promise; });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: '保存当前草稿' }));
  expect(await screen.findByRole('dialog', { name: '保存为 V2' })).toBeVisible();
  fireEvent.change(screen.getByLabelText('版本名称'), { target: { value: 'B2 主动保存' } });
  fireEvent.click(screen.getByRole('button', { name: '确认保存' }));
  await waitFor(() => expect(saveSnapshot).toHaveBeenCalledTimes(1));
  expect(saveSnapshot.mock.calls[0]?.[0]).toBe(productB.id);
  expect(saveSnapshot.mock.calls[0]?.[1]).toBe('B2 主动保存');
  expect(screen.queryByText('保存为 V10')).not.toBeInTheDocument();
});

it('blocks saving and hides stale results across every visible invalid field family', async () => {
  await db.delete();
  await db.open();
  const product = await productRepository.create({ code: 'VALIDATION', name: '可见字段校验', tags: [] });
  const list = vi.fn(async () => []);
  const saveSnapshot = vi.fn();
  render(<App versionStore={{ ...versionRepository, list, saveSnapshot }} />);
  fireEvent.click(screen.getByRole('button', { name: '产品库' }));
  fireEvent.click(within((await screen.findByText(product.name)).closest('article')!).getByRole('button', { name: '继续核价' }));

  const save = screen.getByRole('button', { name: '保存当前草稿' });
  const assertBlocked = () => {
    expect(save).toBeDisabled();
    expect(screen.getByText('计算有误，逐档结果暂不可用')).toBeVisible();
    fireEvent.click(save);
    expect(list).not.toHaveBeenCalled();
    expect(saveSnapshot).not.toHaveBeenCalled();
  };

  const capacity = screen.getByLabelText('车型核载人数');
  fireEvent.change(capacity, { target: { value: '' } });
  assertBlocked();
  fireEvent.change(capacity, { target: { value: '22' } });

  const maxSellable = screen.getByLabelText('最大可售人数');
  fireEvent.change(maxSellable, { target: { value: '21' } });
  assertBlocked();
  fireEvent.change(maxSellable, { target: { value: '20' } });

  fireEvent.click(screen.getByRole('radio', { name: '固定平台前净价' }));
  const fixedQuote = screen.getByLabelText('平台前净价（元/人）');
  fireEvent.change(fixedQuote, { target: { value: '0' } });
  assertBlocked();
  fireEvent.change(fixedQuote, { target: { value: '600' } });

  const quantity = await screen.findByLabelText('车辆费数量');
  fireEvent.change(quantity, { target: { value: '' } });
  assertBlocked();
  fireEvent.change(quantity, { target: { value: '1' } });

  const price = screen.getByLabelText('车辆费旺季单价');
  fireEvent.change(price, { target: { value: '-1' } });
  assertBlocked();
  fireEvent.change(price, { target: { value: '0' } });
  await waitFor(() => expect(save).toBeEnabled());
});

function createRaceDraft(capacity: number): PricingInput {
  return {
    capacity,
    staffingMode: 'driverGuide',
    season: 'peak',
    benchmarkPax: 5,
    pricingMode: { kind: 'fixed', netUnitQuote: 500 },
    costs: [],
    platforms: [{ id: 'direct', name: '直销', feeRate: 0 }],
    currencies: [{ code: 'CNY', symbol: '¥', cnyPerUnit: 1 }]
  };
}

function createMultibyteOversizedDraft(): PricingInput {
  return {
    ...createRaceDraft(3),
    customMaxSellable: 1,
    benchmarkPax: 1,
    platforms: Array.from({ length: 50 }, (_, index) => ({ id: `platform-${index}`, name: `平台${index}`, feeRate: index / 1_000 })),
    currencies: Array.from({ length: 50 }, (_, index) => ({ code: `${'币'.repeat(720)}${index}`, symbol: '¥', cnyPerUnit: index + 1 }))
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}
