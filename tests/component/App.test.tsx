import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { App } from '../../src/renderer/App';

it('opens on the pricing workbench', () => {
  render(<App />);
  expect(screen.getByRole('heading', { name: '核价工作台' })).toBeVisible();
});
