import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { expect, it, vi } from 'vitest';
import { ImportDialog } from '../../src/renderer/features/exchange/ImportDialog';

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
