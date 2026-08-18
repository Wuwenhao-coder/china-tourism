import 'fake-indexeddb/auto';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { db } from '../../src/renderer/db/database';
import { productRepository } from '../../src/renderer/db/productRepository';
import { versionRepository } from '../../src/renderer/db/versionRepository';
import { ProductLibraryPage } from '../../src/renderer/features/products/ProductLibraryPage';
import { PLAN_PACKAGE_V1_LIMITS } from '../../src/renderer/domain/library/schemas';
import { calculatePricing } from '../../src/renderer/domain/pricing/calculator';

beforeEach(async () => {
  await db.delete();
  await db.open();
});

afterEach(async () => {
  await db.delete();
});

it('按产品编号搜索，并将已归档产品与使用中的产品分开', async () => {
  const active = await productRepository.create({ code: 'SH-DT-001', name: '上海市区精品一日游', tags: ['城市'] });
  const archived = await productRepository.create({ code: 'HZ-DT-002', name: '杭州西湖一日游', tags: [] });
  await productRepository.archive(archived.id);

  render(<ProductLibraryPage />);

  fireEvent.change(screen.getByLabelText('搜索产品'), { target: { value: 'SH-DT-001' } });
  expect(await screen.findByText('上海市区精品一日游')).toBeVisible();
  expect(screen.queryByText('杭州西湖一日游')).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('tab', { name: '已归档' }));
  expect(await screen.findByText('暂无已归档产品')).toBeVisible();
  fireEvent.change(screen.getByLabelText('搜索产品'), { target: { value: '' } });
  expect(await screen.findByText('杭州西湖一日游')).toBeVisible();
  expect(screen.queryByText(active.name)).not.toBeInTheDocument();
});

it('通过产品库入口打开方案文件导入', async () => {
  const onImportPlan = vi.fn();
  render(<ProductLibraryPage onImportPlan={onImportPlan} />);

  fireEvent.click(screen.getByRole('button', { name: '导入方案' }));

  expect(onImportPlan).toHaveBeenCalledOnce();
});

it('归档失败时给出可见提示，重试后真实归档并可恢复', async () => {
  const product = await productRepository.create({ code: 'SH-DT-003', name: '外滩夜游', tags: [] });
  const archive = vi.fn().mockRejectedValueOnce(new Error('磁盘暂不可用')).mockImplementation((id: string) => productRepository.archive(id));
  const repository = { ...productRepository, archive };

  render(<ProductLibraryPage repository={repository} />);
  fireEvent.click(await screen.findByRole('button', { name: '归档 外滩夜游' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('归档失败');
  fireEvent.click(screen.getByRole('button', { name: '重试归档' }));
  await waitFor(() => expect(archive).toHaveBeenCalledTimes(2));
  expect(await screen.findByText('暂无使用中的产品')).toBeVisible();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: '已归档' }));
  expect(await screen.findByText('外滩夜游')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '恢复 外滩夜游' }));
  expect(await screen.findByText('暂无已归档产品')).toBeVisible();
});

it('requires an explicit second confirmation before permanently deleting a product and its versions', async () => {
  const product = await productRepository.create({ code: 'DELETE-UI', name: '待永久删除', tags: [] });
  const input = {
    capacity: 12,
    staffingMode: 'driverGuide' as const,
    customMaxSellable: 10,
    season: 'peak' as const,
    benchmarkPax: 8,
    pricingMode: { kind: 'markup' as const, rate: 0.2 },
    costs: [],
    platforms: [{ id: 'direct', name: '直销', feeRate: 0 }],
    currencies: [{ code: 'CNY', symbol: '¥', cnyPerUnit: 1 }]
  };
  await versionRepository.saveSnapshot(product.id, 'V1', input, calculatePricing(input));
  await productRepository.archive(product.id);
  render(<ProductLibraryPage />);
  fireEvent.click(screen.getByRole('tab', { name: '已归档' }));
  const card = (await screen.findByText(product.name)).closest('article')!;

  fireEvent.click(within(card).getByRole('button', { name: `永久删除 ${product.name}` }));
  const dialog = await screen.findByRole('alertdialog', { name: `确认永久删除 ${product.name}` });
  fireEvent.click(within(dialog).getByRole('button', { name: '取消' }));
  expect(await db.products.get(product.id)).toBeDefined();
  expect(await db.pricingVersions.where('productId').equals(product.id).count()).toBe(1);

  fireEvent.click(within(card).getByRole('button', { name: `永久删除 ${product.name}` }));
  fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: '确认永久删除' }));
  await waitFor(() => expect(screen.queryByText(product.name)).not.toBeInTheDocument());
  expect(await db.products.get(product.id)).toBeUndefined();
  expect(await db.pricingVersions.where('productId').equals(product.id).count()).toBe(0);
});

it('shows status, latest version, vehicle, and updated time on each product card', async () => {
  const product = await productRepository.create({ code: 'CARD-META', name: '运营信息卡片', tags: [] });
  const input = {
    capacity: 22,
    staffingMode: 'driverGuide' as const,
    customMaxSellable: 20,
    season: 'peak' as const,
    benchmarkPax: 10,
    pricingMode: { kind: 'markup' as const, rate: 0.2 },
    vehicleSnapshot: {
      id: 'coach-22',
      name: '22座中巴',
      capacity: 22,
      defaultMaxSellable: 20,
      prices: { low: 1_600, peak: 1_800, superPeak: 2_200 }
    },
    costs: [],
    platforms: [{ id: 'direct', name: '直销', feeRate: 0 }],
    currencies: [{ code: 'CNY', symbol: '¥', cnyPerUnit: 1 }]
  };
  await versionRepository.saveSnapshot(product.id, '运营版', input, calculatePricing(input));

  render(<ProductLibraryPage />);
  const card = (await screen.findByText(product.name)).closest('article')!;
  expect(within(card).getByText('使用中')).toBeVisible();
  expect(within(card).getByText('V1 · 运营版')).toBeVisible();
  expect(within(card).getByText('车型：22座中巴')).toBeVisible();
  expect(within(card).getByText(/最近修改：/)).toBeVisible();
});

it('把重复产品编号映射为字段级中文错误，修改后可重试成功', async () => {
  await productRepository.create({ code: 'DUP-001', name: '已有产品', tags: [] });
  render(<ProductLibraryPage />);
  fireEvent.click(screen.getByRole('button', { name: '新建产品' }));
  fireEvent.change(screen.getByLabelText('产品编号'), { target: { value: 'DUP-001' } });
  fireEvent.change(screen.getByLabelText('产品名称'), { target: { value: '重复产品' } });
  fireEvent.click(screen.getByRole('button', { name: '保存产品' }));

  expect(await screen.findByText('产品编号已存在，请更换编号')).toBeVisible();
  expect(screen.getByLabelText('产品编号')).toHaveFocus();
  expect(screen.getByLabelText('产品编号')).toHaveAttribute('aria-invalid', 'true');
  fireEvent.change(screen.getByLabelText('产品编号'), { target: { value: 'DUP-002' } });
  fireEvent.click(screen.getByRole('button', { name: '保存产品' }));
  expect(await screen.findByText('重复产品')).toBeVisible();
  expect((await productRepository.list(false)).map(({ code }) => code)).toContain('DUP-002');
});

it('提交前校验产品编号和名称的共享长度限制', async () => {
  const tooLong = '长'.repeat(PLAN_PACKAGE_V1_LIMITS.maxStringLength + 1);
  render(<ProductLibraryPage />);
  fireEvent.click(screen.getByRole('button', { name: '新建产品' }));
  fireEvent.change(screen.getByLabelText('产品编号'), { target: { value: tooLong } });
  fireEvent.change(screen.getByLabelText('产品名称'), { target: { value: '有效产品' } });
  fireEvent.click(screen.getByRole('button', { name: '保存产品' }));
  expect(await screen.findByText(`产品编号不能超过${PLAN_PACKAGE_V1_LIMITS.maxStringLength}个字符`)).toBeVisible();

  fireEvent.change(screen.getByLabelText('产品编号'), { target: { value: 'VALID-CODE' } });
  fireEvent.change(screen.getByLabelText('产品名称'), { target: { value: tooLong } });
  fireEvent.click(screen.getByRole('button', { name: '保存产品' }));
  expect(await screen.findByText(`产品名称不能超过${PLAN_PACKAGE_V1_LIMITS.maxStringLength}个字符`)).toBeVisible();
  expect(await db.products.count()).toBe(0);
});

it('连续复制默认编号冲突时保留表单，改号后创建独立产品', async () => {
  await productRepository.create({ code: 'BASE', name: '基础产品', tags: ['城市'] });
  await productRepository.create({ code: 'BASE-COPY', name: '已有副本', tags: [] });
  render(<ProductLibraryPage />);
  const card = (await screen.findByText('基础产品')).closest('article')!;
  fireEvent.click(within(card).getByRole('button', { name: '复制产品' }));
  expect(screen.getByLabelText('产品编号')).toHaveValue('BASE-COPY');
  fireEvent.click(screen.getByRole('button', { name: '保存产品' }));
  expect(await screen.findByText('产品编号已存在，请更换编号')).toBeVisible();
  fireEvent.change(screen.getByLabelText('产品编号'), { target: { value: 'BASE-COPY-2' } });
  fireEvent.click(screen.getByRole('button', { name: '保存产品' }));
  expect(await screen.findByText('基础产品（副本）')).toBeVisible();
});

it('快速切换状态时只采用当前标签最新一次列表响应', async () => {
  const activeRequest = deferred<Awaited<ReturnType<typeof productRepository.list>>>();
  const archivedRequest = deferred<Awaited<ReturnType<typeof productRepository.list>>>();
  const active = record('active', 'ACTIVE', '使用中产品', null);
  const archived = record('archived', 'ARCHIVED', '归档产品', new Date().toISOString());
  const repository = { ...productRepository, list: vi.fn((isArchived: boolean) => isArchived ? archivedRequest.promise : activeRequest.promise) };
  render(<ProductLibraryPage repository={repository} />);
  fireEvent.click(screen.getByRole('tab', { name: '已归档' }));
  await act(async () => { archivedRequest.resolve([archived]); await archivedRequest.promise; });
  expect(await screen.findByText('归档产品')).toBeVisible();
  await act(async () => { activeRequest.resolve([active]); await activeRequest.promise; });
  expect(screen.getByText('归档产品')).toBeVisible();
  expect(screen.queryByText('使用中产品')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: '恢复 归档产品' })).toBeVisible();
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

function record(id: string, code: string, name: string, archivedAt: string | null) {
  const now = new Date().toISOString();
  return { id, code, name, tags: [], archivedAt, createdAt: now, updatedAt: now, latestVersion: null };
}
