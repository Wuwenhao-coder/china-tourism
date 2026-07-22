import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { db } from '../../src/renderer/db/database';
import { productRepository } from '../../src/renderer/db/productRepository';
import { ProductLibraryPage } from '../../src/renderer/features/products/ProductLibraryPage';
import { APP_VERSION } from '../../src/renderer/appVersion';
import { PLAN_PACKAGE_V1_LIMITS } from '../../src/renderer/domain/library/schemas';

beforeEach(async () => {
  await db.delete();
  await db.open();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await db.delete();
});

it('归档只改变产品状态，恢复后历史版本仍完整保留', async () => {
  const product = await productRepository.create({ code: 'ARCHIVE-1', name: '可归档产品', tags: [] });
  await db.pricingVersions.add({
    id: 'immutable-version', productId: product.id, versionNumber: 1, name: '历史版本', description: '', createdAt: product.createdAt,
    schemaVersion: 1, inputs: { capacity: 3, customMaxSellable: 1, season: 'low', benchmarkPax: 1, pricingMode: { kind: 'markup', rate: 0 }, costs: [], platforms: [], currencies: [] },
    results: { maxSellable: 1, benchmarkUnitCost: 0, netUnitQuote: 0, breakEvenPax: 1, tiers: [{ pax: 1, totalCost: 0, unitCost: 0, netRevenue: 0, profit: 0, status: 'breakEven' }], platforms: [] }
  });

  render(<ProductLibraryPage />);
  fireEvent.click(await screen.findByRole('button', { name: '归档 可归档产品' }));
  fireEvent.click(screen.getByRole('tab', { name: '已归档' }));
  fireEvent.click(await screen.findByRole('button', { name: '恢复 可归档产品' }));

  expect(await db.pricingVersions.get('immutable-version')).toBeDefined();
  expect(await db.products.get(product.id)).toMatchObject({ archivedAt: null });
});

it('明确说明恢复不会清空现有数据，完成后展示中文摘要并刷新列表', async () => {
  const createBackup = vi.fn().mockResolvedValue('{"backup":true}');
  const restoreBackup = vi.fn().mockResolvedValue({ mode: 'merge', added: 3, copied: 2, skipped: 1, tables: {} });
  const downloadBackup = vi.fn();
  const file = new File(['{"backup":true}'], 'tour-backup.json', { type: 'application/json' });

  render(<ProductLibraryPage backupActions={{ create: createBackup, restore: restoreBackup, download: downloadBackup }} />);

  expect(screen.getByText('恢复只会安全合并，不会清空现有数据，也不会覆盖本机记录。')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '导出全量备份' }));
  await waitFor(() => expect(createBackup).toHaveBeenCalledWith(APP_VERSION));
  expect(downloadBackup).toHaveBeenCalledWith('{"backup":true}', expect.stringMatching(/^china-tourism-backup-\d{4}-\d{2}-\d{2}\.tourbackup$/));
  await waitFor(() => expect(screen.getByLabelText('选择全量备份文件')).toBeEnabled());

  fireEvent.change(screen.getByLabelText('选择全量备份文件'), { target: { files: [file] } });
  await waitFor(() => expect(restoreBackup).toHaveBeenCalledWith('{"backup":true}', 'merge'));
  expect(await screen.findByRole('status')).toHaveTextContent('恢复完成：新增 3 条，创建副本 2 条，跳过相同记录 1 条。现有数据未被清空或覆盖。');
});

it('uses the native bridge to save and safely merge a selected full backup', async () => {
  const create = vi.fn().mockResolvedValue('{"backup":true}');
  const restore = vi.fn().mockResolvedValue({ mode: 'merge', added: 1, copied: 0, skipped: 0, tables: {} });
  const saveFile = vi.fn().mockResolvedValue({ canceled: false, filePath: 'C:\\backups\\full.json' });
  const openTextFile = vi.fn().mockResolvedValue({ canceled: false, filePath: 'C:\\backups\\full.json', text: '{"backup":true}' });

  render(<ProductLibraryPage backupActions={{ create, restore, download: vi.fn() }} fileApi={{ saveFile, openTextFile }} />);

  fireEvent.click(screen.getByRole('button', { name: '导出全量备份' }));
  await waitFor(() => expect(saveFile).toHaveBeenCalledWith(expect.objectContaining({
    filters: [
      { name: '旅游核价全量备份', extensions: ['tourbackup'] },
      { name: '兼容旧版 JSON 备份', extensions: ['json'] }
    ],
    data: new TextEncoder().encode('{"backup":true}')
  })));
  expect(await screen.findByRole('status')).toHaveTextContent('全量备份已保存');

  fireEvent.click(screen.getByRole('button', { name: '选择全量备份文件' }));
  await waitFor(() => expect(openTextFile).toHaveBeenCalledWith({ filters: [
    { name: '旅游核价全量备份', extensions: ['tourbackup'] },
    { name: '兼容旧版 JSON 备份', extensions: ['json'] }
  ] }));
  await waitFor(() => expect(restore).toHaveBeenCalledWith('{"backup":true}', 'merge'));
});

it('treats cancelling the native backup picker as normal feedback', async () => {
  render(<ProductLibraryPage backupActions={{ create: vi.fn(), restore: vi.fn(), download: vi.fn() }} fileApi={{ saveFile: vi.fn(), openTextFile: vi.fn().mockResolvedValue({ canceled: true }) }} />);

  fireEvent.click(screen.getByRole('button', { name: '选择全量备份文件' }));

  expect(await screen.findByText('已取消选择全量备份文件')).toHaveAttribute('role', 'status');
});

it('retries a failed native backup export with the same generated backup', async () => {
  const create = vi.fn().mockResolvedValue('{"backup":true}');
  const saveFile = vi.fn().mockRejectedValueOnce(new Error('磁盘空间不足')).mockResolvedValue({ canceled: false });
  render(<ProductLibraryPage backupActions={{ create, restore: vi.fn(), download: vi.fn() }} fileApi={{ saveFile, openTextFile: vi.fn() }} />);

  fireEvent.click(screen.getByRole('button', { name: '导出全量备份' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('备份失败：磁盘空间不足');
  fireEvent.click(screen.getByRole('button', { name: '重试导出全量备份' }));

  await waitFor(() => expect(saveFile).toHaveBeenCalledTimes(2));
  expect(await screen.findByText('全量备份已保存')).toBeVisible();
  expect(create).toHaveBeenCalledTimes(2);
});

it('retries a failed native backup picker and restores the selected text', async () => {
  const restore = vi.fn().mockResolvedValue({ mode: 'merge', added: 1, copied: 0, skipped: 0, tables: {} });
  const openTextFile = vi.fn().mockRejectedValueOnce(new Error('文件被占用')).mockResolvedValue({ canceled: false, filePath: 'C:\\backups\\full.json', text: '{"backup":true}' });
  render(<ProductLibraryPage backupActions={{ create: vi.fn(), restore, download: vi.fn() }} fileApi={{ saveFile: vi.fn(), openTextFile }} />);

  fireEvent.click(screen.getByRole('button', { name: '选择全量备份文件' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('恢复失败：文件被占用');
  fireEvent.click(screen.getByRole('button', { name: '重新选择并恢复' }));

  await waitFor(() => expect(openTextFile).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(restore).toHaveBeenCalledWith('{"backup":true}', 'merge'));
});

it('恢复失败时显示错误且不显示成功摘要', async () => {
  const restoreBackup = vi.fn().mockRejectedValue(new Error('备份已损坏'));
  const file = new File(['bad'], 'bad.json', { type: 'application/json' });
  render(<ProductLibraryPage backupActions={{ create: vi.fn(), restore: restoreBackup, download: vi.fn() }} />);

  fireEvent.change(screen.getByLabelText('选择全量备份文件'), { target: { files: [file] } });

  expect(await screen.findByRole('alert')).toHaveTextContent('恢复失败：备份已损坏');
  expect(screen.queryByText(/现有数据未被清空或覆盖/)).not.toBeInTheDocument();
});

it('超过共享字节上限的备份在 FileReader 前拒绝', async () => {
  const readAsText = vi.spyOn(FileReader.prototype, 'readAsText');
  const restoreBackup = vi.fn();
  const oversized = new File([], 'oversized.json', { type: 'application/json' });
  Object.defineProperty(oversized, 'size', { value: PLAN_PACKAGE_V1_LIMITS.maxFileBytes + 1 });
  render(<ProductLibraryPage backupActions={{ create: vi.fn(), restore: restoreBackup, download: vi.fn() }} />);

  fireEvent.change(screen.getByLabelText('选择全量备份文件'), { target: { files: [oversized] } });

  expect(await screen.findByRole('alert')).toHaveTextContent('文件过大或内容异常');
  expect(readAsText).not.toHaveBeenCalled();
  expect(restoreBackup).not.toHaveBeenCalled();
});
