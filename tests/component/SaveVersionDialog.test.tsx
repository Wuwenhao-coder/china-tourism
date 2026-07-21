import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { expect, it, vi } from 'vitest';
import { SaveVersionDialog } from '../../src/renderer/features/products/SaveVersionDialog';

it('作为命名模态框打开、聚焦名称，并在 Escape 后将焦点还给触发按钮', () => {
  function Harness() {
    const [open, setOpen] = useState(false);
    return <><button type="button" onClick={() => setOpen(true)}>打开保存</button>{open && <SaveVersionDialog nextVersion={4} onSave={async () => undefined} onCancel={() => setOpen(false)} />}</>;
  }
  render(<Harness />);
  const trigger = screen.getByRole('button', { name: '打开保存' });
  trigger.focus();
  fireEvent.click(trigger);
  const dialog = screen.getByRole('dialog', { name: '保存为 V4' });
  expect(dialog).toHaveAttribute('aria-modal', 'true');
  expect(screen.getByLabelText('版本名称')).toHaveFocus();
  fireEvent.keyDown(dialog, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
});

it('保存进行中忽略 Escape 和重复提交', async () => {
  const pending = new Promise<void>(() => undefined);
  const onSave = vi.fn(() => pending);
  render(<SaveVersionDialog nextVersion={5} onSave={onSave} onCancel={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('版本名称'), { target: { value: '锁定保存' } });
  const dialog = screen.getByRole('dialog', { name: '保存为 V5' });
  fireEvent.submit(dialog);
  expect(await screen.findByRole('button', { name: '正在保存…' })).toBeDisabled();
  fireEvent.submit(dialog);
  fireEvent.keyDown(dialog, { key: 'Escape' });
  expect(onSave).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('dialog', { name: '保存为 V5' })).toBeVisible();
});
