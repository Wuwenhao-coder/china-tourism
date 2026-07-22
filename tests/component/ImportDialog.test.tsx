import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ImportDialog } from '../../src/renderer/features/exchange/ImportDialog';
import { PLAN_PACKAGE_V1_LIMITS } from '../../src/renderer/domain/library/schemas';
import { db } from '../../src/renderer/db/database';
import { decodePlanPackage, exportPlanPackage, type TourPlanPackage } from '../../src/renderer/domain/exchange/planPackage';

beforeEach(async () => {
  await db.delete();
  await db.open();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await db.delete();
});

it('reads a local JSON package and reports the imported product', async () => {
  const onImport = vi.fn(async (text: string) => ({
    product: { id: 'imported-product', code: 'SH-DT-001', name: '导入产品', tags: [], archivedAt: null, createdAt: '', updatedAt: '' },
    versions: []
  }));
  const onImported = vi.fn();
  render(<ImportDialog onImport={onImport} onImported={onImported} onCancel={() => undefined} />);

  const file = new File(['{"format":"china-tourism-plan"}'], 'shanghai-plan.json', { type: 'application/json' });
  fireEvent.change(screen.getByLabelText('选择方案文件'), { target: { files: [file] } });
  fireEvent.click(screen.getByRole('button', { name: '开始导入' }));

  await waitFor(() => expect(onImport).toHaveBeenCalledWith('{"format":"china-tourism-plan"}'));
  expect(onImported).toHaveBeenCalledWith(expect.objectContaining({ product: expect.objectContaining({ id: 'imported-product' }) }));
  expect(screen.getByRole('button', { name: '已导入' })).toBeDisabled();
});

it('uses the native text-file bridge and validates selected content before import', async () => {
  const onImport = vi.fn(async () => importedResult('native-product'));
  const openTextFile = vi.fn().mockResolvedValue({ canceled: false, filePath: 'C:\\imports\\native-plan.json', text: '{"format":"china-tourism-plan"}' });
  render(<ImportDialog onImport={onImport} onImported={() => undefined} onCancel={() => undefined} fileApi={{ openTextFile }} />);

  fireEvent.click(screen.getByRole('button', { name: '选择方案文件' }));
  expect(await screen.findByText('已选择：native-plan.json')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '开始导入' }));

  await waitFor(() => expect(openTextFile).toHaveBeenCalledWith({ filters: [
    { name: '旅游方案文件', extensions: ['tourplan'] },
    { name: '兼容旧版 JSON 方案', extensions: ['json'] }
  ] }));
  expect(onImport).toHaveBeenCalledWith('{"format":"china-tourism-plan"}');
});

it('treats cancelling the native plan picker as normal feedback', async () => {
  const openTextFile = vi.fn().mockResolvedValue({ canceled: true });
  render(<ImportDialog onImported={() => undefined} onCancel={() => undefined} fileApi={{ openTextFile }} />);

  fireEvent.click(screen.getByRole('button', { name: '选择方案文件' }));

  expect(await screen.findByRole('status')).toHaveTextContent('已取消选择方案文件');
});

it('retries a failed native plan picker and keeps the successful selection', async () => {
  const openTextFile = vi.fn().mockRejectedValueOnce(new Error('文件被占用')).mockResolvedValue({ canceled: false, filePath: 'C:\\imports\\retry.json', text: '{"format":"china-tourism-plan"}' });
  render(<ImportDialog onImported={() => undefined} onCancel={() => undefined} fileApi={{ openTextFile }} />);

  fireEvent.click(screen.getByRole('button', { name: '选择方案文件' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('读取方案文件失败：文件被占用');
  fireEvent.click(screen.getByRole('button', { name: '重新选择方案文件' }));

  await waitFor(() => expect(openTextFile).toHaveBeenCalledTimes(2));
  expect(await screen.findByText('已选择：retry.json')).toBeVisible();
});

it('shows import errors and keeps the selected file available for retry', async () => {
  const onImport = vi.fn().mockRejectedValueOnce(new Error('方案文件内容不完整或已损坏')).mockResolvedValue({
    product: { id: 'retry-product', code: 'RETRY', name: '重试成功', tags: [], archivedAt: null, createdAt: '', updatedAt: '' },
    versions: []
  });
  render(<ImportDialog onImport={onImport} onImported={() => undefined} onCancel={() => undefined} />);
  const file = new File(['{}'], 'broken.json', { type: 'application/json' });
  fireEvent.change(screen.getByLabelText('选择方案文件'), { target: { files: [file] } });

  fireEvent.click(screen.getByRole('button', { name: '开始导入' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('导入失败：方案文件内容不完整或已损坏');
  fireEvent.click(screen.getByRole('button', { name: '重新导入' }));

  await waitFor(() => expect(onImport).toHaveBeenCalledTimes(2));
});

it('rejects an oversized file before FileReader starts', async () => {
  const read = vi.spyOn(FileReader.prototype, 'readAsText');
  const onImport = vi.fn();
  render(<ImportDialog onImport={onImport} onImported={() => undefined} onCancel={() => undefined} />);
  const file = new File(['x'.repeat(PLAN_PACKAGE_V1_LIMITS.maxFileBytes + 1)], 'oversized.json', { type: 'application/json' });

  fireEvent.change(screen.getByLabelText('选择方案文件'), { target: { files: [file] } });
  fireEvent.click(screen.getByRole('button', { name: '开始导入' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('文件过大或内容异常');
  expect(read).not.toHaveBeenCalled();
  expect(onImport).not.toHaveBeenCalled();
});

it('reads an exactly byte-limited package containing multibyte text and round-trips it', async () => {
  const source: TourPlanPackage = {
    format: 'china-tourism-plan',
    formatVersion: 1,
    exportedAt: '2026-07-21T00:00:00.000Z',
    product: {
      id: 'boundary-product',
      code: 'BOUNDARY-UTF8',
      name: '刚好允许的多字节方案',
      tags: ['中文'],
      archivedAt: null,
      createdAt: '2026-07-21T00:00:00.000Z',
      updatedAt: '2026-07-21T00:00:00.000Z'
    },
    versions: []
  };
  const compact = JSON.stringify(source);
  const compactBytes = new TextEncoder().encode(compact).byteLength;
  const text = `${compact}${' '.repeat(PLAN_PACKAGE_V1_LIMITS.maxFileBytes - compactBytes)}`;
  const file = new File([text], 'boundary.json', { type: 'application/json' });
  const onImported = vi.fn();
  render(<ImportDialog onImported={onImported} onCancel={() => undefined} />);

  expect(file.size).toBe(PLAN_PACKAGE_V1_LIMITS.maxFileBytes);
  fireEvent.change(screen.getByLabelText('选择方案文件'), { target: { files: [file] } });
  fireEvent.click(screen.getByRole('button', { name: '开始导入' }));

  await waitFor(() => expect(onImported).toHaveBeenCalledOnce(), { timeout: 10_000 });
  const imported = onImported.mock.calls[0]![0];
  expect(await db.products.get(imported.product.id)).toEqual(imported.product);
  const reExported = await exportPlanPackage(imported.product.id);
  expect(decodePlanPackage(reExported).product).toEqual(imported.product);
});

it('submits only once while import is pending and locks file replacement and cancel', async () => {
  const pending = deferred<ImportedResult>();
  const onImport = vi.fn(() => pending.promise);
  const onImported = vi.fn();
  const onCancel = vi.fn();
  render(<ImportDialog onImport={onImport} onImported={onImported} onCancel={onCancel} />);
  const file = new File(['{"selected":1}'], 'pending.json', { type: 'application/json' });
  fireEvent.change(screen.getByLabelText('选择方案文件'), { target: { files: [file] } });

  fireEvent.click(screen.getByRole('button', { name: '开始导入' }));
  await waitFor(() => expect(onImport).toHaveBeenCalledOnce());
  fireEvent.submit(screen.getByRole('dialog', { name: '导入方案文件' }));
  fireEvent.click(screen.getByRole('button', { name: '取消' }));

  expect(onImport).toHaveBeenCalledOnce();
  expect(screen.getByLabelText('选择方案文件')).toBeDisabled();
  expect(screen.getByRole('button', { name: '取消' })).toBeDisabled();
  expect(onCancel).not.toHaveBeenCalled();
  pending.resolve(importedResult('pending-product'));
  await waitFor(() => expect(onImported).toHaveBeenCalledWith(expect.objectContaining({ product: expect.objectContaining({ id: 'pending-product' }) })));
});

it('shows a visible file read error without invoking import', async () => {
  vi.spyOn(FileReader.prototype, 'readAsText').mockImplementation(function (this: FileReader) {
    this.dispatchEvent(new ProgressEvent('error'));
  });
  const onImport = vi.fn();
  render(<ImportDialog onImport={onImport} onImported={() => undefined} onCancel={() => undefined} />);
  fireEvent.change(screen.getByLabelText('选择方案文件'), { target: { files: [new File(['{}'], 'unreadable.json')] } });

  fireEvent.click(screen.getByRole('button', { name: '开始导入' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('导入失败：无法读取方案文件');
  expect(onImport).not.toHaveBeenCalled();
});

it('uses only the newly selected file after a failed import', async () => {
  const onImport = vi.fn()
    .mockRejectedValueOnce(new Error('旧文件损坏'))
    .mockResolvedValueOnce(importedResult('new-product'));
  const onImported = vi.fn();
  render(<ImportDialog onImport={onImport} onImported={onImported} onCancel={() => undefined} />);
  const input = screen.getByLabelText('选择方案文件');
  fireEvent.change(input, { target: { files: [new File(['{"source":"old"}'], 'old.json')] } });
  fireEvent.click(screen.getByRole('button', { name: '开始导入' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('旧文件损坏');

  fireEvent.change(input, { target: { files: [new File(['{"source":"new"}'], 'new.json')] } });
  fireEvent.click(screen.getByRole('button', { name: '开始导入' }));

  await waitFor(() => expect(onImport).toHaveBeenCalledTimes(2));
  expect(onImport.mock.calls.map(([text]) => text)).toEqual(['{"source":"old"}', '{"source":"new"}']);
  expect(onImported).toHaveBeenCalledOnce();
  expect(onImported).toHaveBeenCalledWith(expect.objectContaining({ product: expect.objectContaining({ id: 'new-product' }) }));
});

type ImportedResult = Awaited<ReturnType<NonNullable<Parameters<typeof ImportDialog>[0]['onImport']>>>;

function importedResult(id: string): ImportedResult {
  return { product: { id, code: 'CODE', name: '产品', tags: [], archivedAt: null, createdAt: '', updatedAt: '' }, versions: [] };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}
