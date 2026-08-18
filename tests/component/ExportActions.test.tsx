import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { expect, it, vi } from 'vitest';
import { ExportActions } from '../../src/renderer/features/export/ExportActions';

it('generates Excel bytes before saving them through the narrow native bridge', async () => {
  const createData = vi.fn().mockResolvedValue(new Uint8Array([80, 75, 3, 4]));
  const saveFile = vi.fn().mockResolvedValue({ canceled: false, filePath: 'C:\\exports\\pricing.xlsx' });

  render(<ExportActions actions={[{
    id: 'excel',
    label: '导出 Excel',
    defaultName: 'pricing.xlsx',
    filters: [{ name: 'Excel 工作簿', extensions: ['xlsx'] }],
    createData,
    savedMessage: 'Excel 核价表已保存'
  }]} fileApi={{ saveFile }} />);

  fireEvent.click(screen.getByRole('button', { name: '导出 Excel' }));

  await waitFor(() => expect(saveFile).toHaveBeenCalledWith({
    defaultName: 'pricing.xlsx',
    filters: [{ name: 'Excel 工作簿', extensions: ['xlsx'] }],
    data: new Uint8Array([80, 75, 3, 4])
  }));
  expect(createData.mock.invocationCallOrder[0]).toBeLessThan(saveFile.mock.invocationCallOrder[0]!);
  expect(await screen.findByRole('status')).toHaveTextContent('Excel 核价表已保存');
});

it('treats a cancelled native dialog as normal feedback', async () => {
  const saveFile = vi.fn().mockResolvedValue({ canceled: true });

  render(<ExportActions actions={[{
    id: 'plan',
    label: '导出方案',
    defaultName: 'tour-plan.json',
    filters: [{ name: '方案文件', extensions: ['json'] }],
    createData: async () => new TextEncoder().encode('{"format":"china-tourism-plan"}'),
    savedMessage: '方案文件已保存'
  }]} fileApi={{ saveFile }} />);

  fireEvent.click(screen.getByRole('button', { name: '导出方案' }));

  expect(await screen.findByRole('status')).toHaveTextContent('已取消保存方案文件');
});

it('shows a retryable Chinese error when saving fails', async () => {
  const saveFile = vi.fn().mockRejectedValueOnce(new Error('磁盘空间不足')).mockResolvedValue({ canceled: false });

  render(<ExportActions actions={[{
    id: 'backup',
    label: '导出全量备份',
    defaultName: 'backup.json',
    filters: [{ name: '备份文件', extensions: ['json'] }],
    createData: async () => new TextEncoder().encode('{"backup":true}'),
    savedMessage: '全量备份已保存'
  }]} fileApi={{ saveFile }} />);

  fireEvent.click(screen.getByRole('button', { name: '导出全量备份' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('导出全量备份失败：磁盘空间不足');

  fireEvent.click(screen.getByRole('button', { name: '重试导出全量备份' }));
  await waitFor(() => expect(saveFile).toHaveBeenCalledTimes(2));
  expect(await screen.findByRole('status')).toHaveTextContent('全量备份已保存');
});
