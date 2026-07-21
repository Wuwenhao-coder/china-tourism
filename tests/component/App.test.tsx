import 'fake-indexeddb/auto';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { afterEach, expect, it } from 'vitest';
import { App } from '../../src/renderer/App';
import { calculatePricing, type PricingInput } from '../../src/renderer/domain/pricing/calculator';
import { db } from '../../src/renderer/db/database';
import { productRepository } from '../../src/renderer/db/productRepository';
import { versionRepository } from '../../src/renderer/db/versionRepository';

afterEach(async () => {
  await db.delete();
});

it('opens on the pricing workbench', () => {
  render(<App />);
  expect(screen.getByRole('heading', { name: '核价工作台' })).toBeVisible();
});

it('opens the settings page from the navigation', () => {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: '基础资料' }));
  expect(screen.getByRole('heading', { name: '基础资料设置' })).toBeVisible();
});

it('opens a complete historical draft and saves edits as a new immutable version', async () => {
  await db.delete();
  await db.open();
  const product = await productRepository.create({ code: 'SH-DT-008', name: '历史方案产品', tags: [] });
  const original: PricingInput = {
    capacity: 18,
    customMaxSellable: 16,
    season: 'low',
    benchmarkPax: 8,
    pricingMode: { kind: 'markup', rate: 0.15 },
    costs: [{ id: 'private-guide', name: '专属导游', billingRule: 'fixed', quantity: 1, prices: { low: 900, peak: 1100, superPeak: 1500 } }],
    platforms: [{ id: 'partner', name: '合作渠道', feeRate: 0.12 }],
    currencies: [{ code: 'CNY', symbol: '¥', cnyPerUnit: 1 }, { code: 'EUR', symbol: '€', cnyPerUnit: 8.1 }]
  };
  const first = await versionRepository.saveSnapshot(product.id, '原始方案', original, calculatePricing(original));

  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: '产品库' }));
  fireEvent.click(await screen.findByRole('button', { name: '查看版本' }));
  fireEvent.click(await screen.findByRole('button', { name: '复制为新版本' }));

  expect(await screen.findByLabelText('车型核载人数')).toHaveValue('18');
  expect(screen.getByDisplayValue('专属导游')).toBeVisible();
  expect(screen.getByRole('columnheader', { name: 'EUR' })).toBeVisible();
  fireEvent.change(screen.getByLabelText('车型核载人数'), { target: { value: '20' } });
  fireEvent.click(screen.getByRole('button', { name: '保存当前草稿' }));
  expect(await screen.findByRole('heading', { name: '保存为 V2' })).toBeVisible();
  fireEvent.change(screen.getByLabelText('版本名称'), { target: { value: '调整核载人数' } });
  fireEvent.click(screen.getByRole('button', { name: '确认保存' }));
  expect(await screen.findByText('V2 已保存')).toBeVisible();

  expect((await versionRepository.get(first.id))?.inputs.capacity).toBe(18);
  const versions = await versionRepository.list(product.id);
  expect(versions.map((version) => version.inputs.capacity)).toEqual([18, 20]);
});
