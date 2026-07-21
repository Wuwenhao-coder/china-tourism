import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { db } from '../../src/renderer/db/database';
import { productRepository } from '../../src/renderer/db/productRepository';
import { ProductLibraryPage } from '../../src/renderer/features/products/ProductLibraryPage';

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

it('归档失败时给出可见提示，并可重试恢复', async () => {
  const product = await productRepository.create({ code: 'SH-DT-003', name: '外滩夜游', tags: [] });
  const archive = vi.fn().mockRejectedValueOnce(new Error('磁盘暂不可用')).mockResolvedValue(undefined);
  const repository = { ...productRepository, archive };

  render(<ProductLibraryPage repository={repository} />);
  fireEvent.click(await screen.findByRole('button', { name: '归档 外滩夜游' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('归档失败');
  fireEvent.click(screen.getByRole('button', { name: '重试归档' }));
  await waitFor(() => expect(archive).toHaveBeenCalledTimes(2));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(product.id).toBeTruthy();
});
