import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { afterEach, expect, it, vi } from 'vitest';
import { ImportDialog } from '../../src/renderer/features/exchange/ImportDialog';
import { PLAN_PACKAGE_V1_LIMITS } from '../../src/renderer/domain/library/schemas';

afterEach(() => vi.restoreAllMocks());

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
