import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { calculatePricing, type PricingInput } from '../../src/renderer/domain/pricing/calculator';
import { db } from '../../src/renderer/db/database';
import { productRepository } from '../../src/renderer/db/productRepository';
import { versionRepository } from '../../src/renderer/db/versionRepository';
import { ProductDetailPage } from '../../src/renderer/features/products/ProductDetailPage';
import { SaveVersionDialog } from '../../src/renderer/features/products/SaveVersionDialog';

function draft(): PricingInput {
  return {
    capacity: 12,
    staffingMode: 'driverGuide',
    customMaxSellable: 10,
    vehicleSnapshot: {
      id: 'van-12',
      name: '12座商务车',
      capacity: 12,
      defaultMaxSellable: 10,
      prices: { low: 1600, peak: 1800, superPeak: 2200 }
    },
    season: 'peak',
    benchmarkPax: 8,
    pricingMode: { kind: 'markup', rate: 0.2 },
    costs: [{ id: 'coach', name: '车辆费', billingRule: 'fixed', quantity: 1, prices: { low: 1600, peak: 1800, superPeak: 2200 } }],
    platforms: [{ id: 'direct', name: '直销', feeRate: 0 }],
    currencies: [{ code: 'CNY', symbol: '¥', cnyPerUnit: 1 }]
  };
}

beforeEach(async () => {
  await db.delete();
  await db.open();
});

afterEach(async () => {
  await db.delete();
});

it('按最新版本优先显示时间线，并从持久化快照展示完整只读方案', async () => {
  const product = await productRepository.create({ code: 'SH-DT-001', name: '上海市区精品一日游', tags: [] });
  const input: PricingInput = {
    ...draft(),
    staffingMode: 'driverOnly',
    pricingMode: { kind: 'fixed', netUnitQuote: 680 },
    costs: [{
      id: 'coach',
      name: '车辆费',
      billingRule: 'fixed',
      quantity: 1,
      prices: { low: 1700, peak: 1900, superPeak: 2300 }
    }],
    platforms: [{ id: 'snapshot-ota', name: '历史 OTA', feeRate: 0.23 }],
    currencies: [{ code: 'CNY', symbol: '¥', cnyPerUnit: 1 }, { code: 'EUR', symbol: '€', cnyPerUnit: 8.25 }]
  };
  const storedResults = calculatePricing(input);
  const v1 = await versionRepository.saveSnapshot(product.id, '初版报价', input, storedResults);
  const v2 = await versionRepository.saveSnapshot(product.id, '暑期调价', input, storedResults);
  const onOpenDraftFromVersion = vi.fn();

  render(<ProductDetailPage productId={product.id} onOpenDraftFromVersion={onOpenDraftFromVersion} />);

  const versionHeadings = await screen.findAllByRole('heading', { level: 3 });
  expect(versionHeadings.map((heading) => heading.textContent)).toEqual(['V2 · 暑期调价', 'V1 · 初版报价']);
  expect(screen.getAllByRole('button', { name: '只读查看' })).toHaveLength(2);
  expect(screen.getAllByRole('button', { name: '复制为新版本' })).toHaveLength(2);
  expect(screen.getAllByRole('button', { name: '导出方案（后续开放）' })).toHaveLength(2);
  expect(screen.getAllByRole('button', { name: '导出方案（后续开放）' })[0]).toBeDisabled();
  expect(screen.getAllByRole('button', { name: '导出 Excel（后续开放）' })[0]).toBeDisabled();
  expect(screen.getAllByText('12座商务车')).toHaveLength(2);

  fireEvent.click(screen.getAllByRole('button', { name: '复制为新版本' })[0]!);
  expect(onOpenDraftFromVersion).toHaveBeenCalledWith(v2.id);
  expect(onOpenDraftFromVersion).not.toHaveBeenCalledWith(v1.id);

  fireEvent.click(screen.getAllByRole('button', { name: '只读查看' })[0]!);
  const readonly = screen.getByRole('region', { name: 'V2 完整方案' });
  expect(within(readonly).getByText('12 人')).toBeVisible();
  expect(within(readonly).getByText('仅司机')).toBeVisible();
  expect(within(readonly).getByText('预留 1 座')).toBeVisible();
  expect(within(readonly).getByText('车型：12座商务车')).toBeVisible();
  expect(within(readonly).getByRole('heading', { name: '不可变车型快照' })).toBeVisible();
  expect(within(readonly).getByText('车型 ID van-12')).toBeVisible();
  expect(within(readonly).getByText('默认最大可售 10 人')).toBeVisible();
  expect(within(readonly).getByRole('row', { name: '原始车辆主数据价格 1600 1800 2200' })).toBeVisible();
  expect(within(readonly).getByText('固定平台前净价：¥680 / 人')).toBeVisible();
  expect(within(readonly).getByRole('row', { name: '车辆费 — — 固定费用 1 1700 1900 2300' })).toBeVisible();
  expect(within(readonly).getByRole('row', { name: '历史 OTA 23.00%' })).toBeVisible();
  expect(within(readonly).queryByRole('columnheader', { name: '符号' })).not.toBeInTheDocument();
  expect(within(readonly).getByRole('row', { name: 'EUR 8.25 CNY' })).toBeVisible();
  expect(within(readonly).getByRole('heading', { name: '1～10人逐档盈亏' })).toBeVisible();
  expect(within(readonly).getByText('-¥1,220')).toBeVisible();
  expect(within(readonly).getByRole('row', { name: /历史 OTA 23\.00% .*107\.04/ })).toBeVisible();
  expect(readonly).not.toHaveTextContent('€107.04');
  expect(within(readonly).queryByRole('textbox')).not.toBeInTheDocument();
  expect(within(readonly).queryByRole('combobox')).not.toBeInTheDocument();
  expect(within(readonly).queryByRole('radio')).not.toBeInTheDocument();
});

it('仅在提供异步导出契约时启用按钮，并传递所选版本 id', async () => {
  const product = await productRepository.create({ code: 'EXPORT-001', name: '导出契约产品', tags: [] });
  const input = draft();
  const version = await versionRepository.saveSnapshot(product.id, '待导出', input, calculatePricing(input));
  const onExportPlan = vi.fn(async () => undefined);
  const onExportExcel = vi.fn(async () => undefined);
  render(<ProductDetailPage productId={product.id} onOpenDraftFromVersion={() => undefined} onExportPlan={onExportPlan} onExportExcel={onExportExcel} />);

  fireEvent.click(await screen.findByRole('button', { name: '导出方案' }));
  fireEvent.click(screen.getByRole('button', { name: '导出 Excel' }));
  expect(onExportPlan).toHaveBeenCalledWith(version.id);
  expect(onExportExcel).toHaveBeenCalledWith(version.id);
});

it('保存对话框要求版本名称，并只保存一次', async () => {
  let finishSave!: () => void;
  const onSave = vi.fn(() => new Promise<void>((resolve) => { finishSave = resolve; }));
  render(<SaveVersionDialog nextVersion={3} onSave={onSave} />);

  expect(screen.getByRole('heading', { name: '保存为 V3' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '确认保存' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('请输入版本名称');
  expect(onSave).not.toHaveBeenCalled();

  fireEvent.change(screen.getByLabelText('版本名称'), { target: { value: '  暑期报价  ' } });
  fireEvent.change(screen.getByLabelText('版本说明'), { target: { value: '  调整车辆费  ' } });
  fireEvent.click(screen.getByRole('button', { name: '确认保存' }));
  await waitFor(() => expect(onSave).toHaveBeenCalledWith('暑期报价', '调整车辆费'));
  expect(screen.getByRole('button', { name: '正在保存…' })).toBeDisabled();
  fireEvent.submit(screen.getByRole('dialog', { name: '保存为 V3' }));
  expect(onSave).toHaveBeenCalledTimes(1);
  finishSave();
  await waitFor(() => expect(screen.getByRole('button', { name: '已保存' })).toBeDisabled());
});

it('保存失败时保留输入并允许重试', async () => {
  const onSave = vi.fn().mockRejectedValueOnce(new Error('数据库繁忙')).mockResolvedValue(undefined);
  render(<SaveVersionDialog nextVersion={1} onSave={onSave} />);
  fireEvent.change(screen.getByLabelText('版本名称'), { target: { value: '首版' } });
  fireEvent.click(screen.getByRole('button', { name: '确认保存' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('保存失败：数据库繁忙');
  expect(screen.getByLabelText('版本名称')).toHaveValue('首版');
  fireEvent.click(screen.getByRole('button', { name: '重新保存' }));
  await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
});
