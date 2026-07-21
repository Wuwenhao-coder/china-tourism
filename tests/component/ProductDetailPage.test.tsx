import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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
    customMaxSellable: 10,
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

it('按最新版本优先显示时间线，并提供只读、复制和导出动作', async () => {
  const product = await productRepository.create({ code: 'SH-DT-001', name: '上海市区精品一日游', tags: [] });
  const input = draft();
  const v1 = await versionRepository.saveSnapshot(product.id, '初版报价', input, calculatePricing(input));
  const v2 = await versionRepository.saveSnapshot(product.id, '暑期调价', input, calculatePricing(input));
  const onOpenDraftFromVersion = vi.fn();

  render(<ProductDetailPage productId={product.id} onOpenDraftFromVersion={onOpenDraftFromVersion} />);

  const versionHeadings = await screen.findAllByRole('heading', { level: 3 });
  expect(versionHeadings.map((heading) => heading.textContent)).toEqual(['V2 · 暑期调价', 'V1 · 初版报价']);
  expect(screen.getAllByRole('button', { name: '只读查看' })).toHaveLength(2);
  expect(screen.getAllByRole('button', { name: '复制为新版本' })).toHaveLength(2);
  expect(screen.getAllByRole('button', { name: '导出方案' })).toHaveLength(2);
  expect(screen.getAllByRole('button', { name: '导出 Excel' })).toHaveLength(2);

  fireEvent.click(screen.getAllByRole('button', { name: '复制为新版本' })[0]!);
  expect(onOpenDraftFromVersion).toHaveBeenCalledWith(v2.id);
  expect(onOpenDraftFromVersion).not.toHaveBeenCalledWith(v1.id);

  fireEvent.click(screen.getAllByRole('button', { name: '只读查看' })[0]!);
  expect(screen.getByRole('heading', { name: 'V2 完整方案' })).toBeVisible();
  expect(screen.getByRole('row', { name: '车辆费 固定费用 1 1600 1800 2200' })).toBeVisible();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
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
  expect(onSave).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('button', { name: '正在保存…' })).toBeDisabled();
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
