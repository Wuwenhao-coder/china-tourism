import { expect, test } from '@playwright/test';
import { _electron as electron } from 'playwright';

test('22-seat workbench defaults to twenty and accepts sixteen', async () => {
  const app = await electron.launch({ args: ['dist-electron/main.js'] });
  try {
    const page = await app.firstWindow();
    await page.getByLabel('车型核载人数').fill('22');
    await expect(page.getByText('计算范围：1～20人')).toBeVisible();
    await expect(page.getByRole('heading', { name: '1～20人逐档盈亏' })).toBeVisible();

    await page.getByLabel('最大可售人数').fill('16');
    await expect(page.getByText('计算范围：1～16人')).toBeVisible();
    await expect(page.getByRole('heading', { name: '1～16人逐档盈亏' })).toBeVisible();
    await expect(page.getByRole('heading', { name: '第4区｜平台与币种报价' })).toBeVisible();
  } finally {
    await app.close();
  }
});
