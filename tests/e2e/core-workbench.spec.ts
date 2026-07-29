import { expect, test } from '@playwright/test';
import { _electron as electron, type ElectronApplication } from 'playwright';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

test('22-seat workbench defaults to twenty and accepts sixteen', async () => {
  test.setTimeout(60_000);
  const userDataDirectory = await mkdtemp(path.join(os.tmpdir(), 'tour-pricing-core-e2e-'));
  let app: ElectronApplication | undefined;
  try {
    app = await electron.launch({
      // The managed test host blocks Chromium sandbox subprocess startup.
      // This flag is test-only; packaged user launches do not receive it.
      args: ['dist-electron/main.js', '--no-sandbox', `--user-data-dir=${userDataDirectory}`]
    });
    const page = await app.firstWindow();
    await page.getByLabel('车型核载人数').fill('22');
    await expect(page.getByText('22 核载')).toBeVisible();
    await expect(page.getByText('20 最大可售')).toBeVisible();
    await expect(page.getByText('上限 20')).toBeVisible();
    await expect(page.getByRole('heading', { name: '报价联动中心' })).toBeVisible();
    await expect(page.getByRole('heading', { name: '1～20人逐档盈亏' })).toBeVisible();

    await page.getByLabel('最大可售人数').fill('16');
    await expect(page.getByText('16 最大可售')).toBeVisible();
    await expect(page.getByRole('heading', { name: '1～16人逐档盈亏' })).toBeVisible();
    await expect(page.getByRole('heading', { name: '不同渠道对应卖价' })).toBeVisible();
  } finally {
    if (app) await closeElectronApp(app).catch(() => undefined);
    await rm(userDataDirectory, {
      recursive: true,
      force: true,
      maxRetries: 20,
      retryDelay: 100
    });
  }
});

async function closeElectronApp(app: ElectronApplication): Promise<void> {
  const child = app.process();
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      app.close(),
      new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(() => reject(new Error('Electron did not close within five seconds')), 5_000);
      })
    ]);
  } catch (error) {
    if (child.exitCode === null) child.kill();
    throw error;
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}
