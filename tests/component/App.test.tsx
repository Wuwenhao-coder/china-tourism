import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { App } from '../../src/renderer/App';

it('opens on the pricing workbench', () => {
  render(<App />);
  expect(screen.getByRole('heading', { name: '核价工作台' })).toBeVisible();
});

it('opens the settings page from the navigation', () => {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: '基础资料' }));
  expect(screen.getByRole('heading', { name: '基础资料设置' })).toBeVisible();
});
