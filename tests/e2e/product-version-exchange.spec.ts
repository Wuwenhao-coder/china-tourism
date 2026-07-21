import { expect, test, type Page } from '@playwright/test';
import { _electron as electron, type ElectronApplication } from 'playwright';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const productCode = 'SH-DT-001';
const productName = '上海市区精品一日游';
const downloadTimeoutMs = 10_000;

test('saves V1/V2, exchanges one version safely, and restores backups without overwriting', async () => {
  test.setTimeout(120_000);
  const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), 'tour-pricing-e2e-'));
  let app: ElectronApplication | undefined;
  try {
    const sourceUserData = path.join(temporaryRoot, 'source-user-data');
    const targetUserData = path.join(temporaryRoot, 'target-user-data');
    const downloadDirectory = path.join(temporaryRoot, 'downloads');
    await Promise.all([mkdir(sourceUserData), mkdir(targetUserData), mkdir(downloadDirectory)]);

    app = await launchWithUserData(sourceUserData);
    let page = await app.firstWindow();

    await createProduct(page, productCode, productName);
    await saveVersion(page, 1, '初始核价');

    await page.getByRole('button', { name: '产品库' }).click();
    const sourceCard = productCard(page, productName);
    await expect(sourceCard).toBeVisible();
    await sourceCard.getByRole('button', { name: '查看版本' }).click();
    const v1Card = versionCard(page, 'V1 · 初始核价');
    await expect(v1Card).toBeVisible();
    await v1Card.getByRole('button', { name: '复制为新版本' }).click();
    await expect(page.getByRole('status').filter({ hasText: '原版本保持只读' })).toBeVisible();
    await page.getByLabel('车型核载人数').fill('24');
    await expect(page.getByLabel('最大可售人数')).toHaveValue('22');
    await saveVersion(page, 2, '调整车型');

    const firstSourceApp = app;
    app = undefined;
    await closeElectronApp(firstSourceApp);

    app = await launchWithUserData(sourceUserData);
    page = await app.firstWindow();
    await page.getByRole('button', { name: '产品库' }).click();
    await productCard(page, productName).getByRole('button', { name: '查看版本' }).click();

    const persistedV1 = versionCard(page, 'V1 · 初始核价');
    const persistedV2 = versionCard(page, 'V2 · 调整车型');
    await expect(persistedV1).toBeVisible();
    await expect(persistedV2).toBeVisible();
    await persistedV1.getByRole('button', { name: '只读查看' }).click();
    await expect(page.getByLabel('V1 完整方案')).toContainText('核载人数22 人');
    await page.getByLabel('V1 完整方案').getByRole('button', { name: '关闭' }).click();
    await persistedV2.getByRole('button', { name: '只读查看' }).click();
    await expect(page.getByLabel('V2 完整方案')).toContainText('核载人数24 人');
    await page.getByLabel('V2 完整方案').getByRole('button', { name: '关闭' }).click();

    const planPath = path.join(downloadDirectory, 'selected-v1.json');
    await captureNextDownload(app, planPath, async () => {
      await persistedV1.getByRole('button', { name: '导出方案' }).click();
    });
    await expect(page.getByRole('status').filter({ hasText: '方案文件已导出' })).toBeVisible();
    const exportedPlan = JSON.parse(await readFile(planPath, 'utf8')) as {
      product: { code: string };
      versions: Array<{ versionNumber: number; name: string; inputs: { capacity: number } }>;
    };
    expect(exportedPlan.product.code).toBe(productCode);
    expect(exportedPlan.versions).toEqual([
      expect.objectContaining({ versionNumber: 1, name: '初始核价', inputs: expect.objectContaining({ capacity: 22 }) })
    ]);

    await page.getByRole('button', { name: '基础资料' }).click();
    await addVehicle(page, '源库验收车型', 18);
    await page.getByRole('button', { name: '产品库' }).click();
    const backupPath = path.join(downloadDirectory, 'full-backup.json');
    await captureNextDownload(app, backupPath, async () => {
      await page.getByRole('button', { name: '导出全量备份' }).click();
    });
    const exportedBackup = JSON.parse(await readFile(backupPath, 'utf8')) as {
      format: string;
      tables: Record<string, unknown>;
    };
    expect(exportedBackup).toMatchObject({ format: 'china-tourism-backup' });
    for (const tableName of ['vehicles', 'costTemplates', 'platforms', 'currencies', 'products', 'pricingVersions']) {
      expect(Array.isArray(exportedBackup.tables[tableName]), `${tableName} 应为数组`).toBe(true);
    }
    for (const tableName of ['vehicles', 'costTemplates', 'platforms', 'currencies']) {
      expect(exportedBackup.tables[tableName], `${tableName} 应包含基础资料`).not.toHaveLength(0);
    }
    expect(exportedBackup.tables.products).toHaveLength(1);
    expect(exportedBackup.tables.pricingVersions).toHaveLength(2);

    const secondSourceApp = app;
    app = undefined;
    await closeElectronApp(secondSourceApp);

    app = await launchWithUserData(targetUserData);
    page = await app.firstWindow();
    await createProduct(page, productCode, '目标库本机产品');
    await saveVersion(page, 1, '本机版本');
    await page.getByRole('button', { name: '基础资料' }).click();
    await addVehicle(page, '目标库本机车型', 30);
    await page.getByRole('button', { name: '产品库' }).click();

    await page.getByRole('button', { name: '导入方案' }).click();
    await page.getByLabel('选择方案文件').setInputFiles(planPath);
    await page.getByRole('button', { name: '开始导入' }).click();
    await expect(page.getByRole('heading', { name: `${productName}（导入副本）` })).toBeVisible();
    await expect(versionCard(page, 'V1 · 初始核价')).toBeVisible();
    await expect(page.locator('article.version-card')).toHaveCount(1);
    await assertVersionSnapshotsOnDetail(page, [
      { heading: 'V1 · 初始核价', capacity: 22 }
    ]);

    await page.getByRole('button', { name: '返回产品库' }).click();
    await assertProductSnapshots(page, '目标库本机产品', [
      { heading: 'V1 · 本机版本', capacity: 22 }
    ]);
    await expect(productCard(page, '目标库本机产品')).toBeVisible();
    const importedCard = productCard(page, `${productName}（导入副本）`);
    await expect(importedCard).toContainText(`${productCode}-COPY`);

    await importedCard.getByRole('button', { name: `归档 ${productName}（导入副本）` }).click();
    await expect(importedCard).toHaveCount(0);
    await page.getByRole('tab', { name: '已归档' }).click();
    const archivedCard = productCard(page, `${productName}（导入副本）`);
    await expect(archivedCard).toBeVisible();
    await archivedCard.getByRole('button', { name: `恢复 ${productName}（导入副本）` }).click();
    await expect(archivedCard).toHaveCount(0);
    await page.getByRole('tab', { name: '使用中' }).click();
    await expect(productCard(page, `${productName}（导入副本）`)).toBeVisible();

    await page.getByLabel('选择全量备份文件').setInputFiles(backupPath);
    const firstRestore = page.getByRole('status').filter({ hasText: '恢复完成' });
    await expect(firstRestore).toContainText('恢复完成：新增 1 条，创建副本 3 条，跳过相同记录 14 条');
    await expect(firstRestore).toContainText('现有数据未被清空或覆盖');
    await expect(productCard(page, `${productName}（恢复副本）`)).toBeVisible();
    await expect(page.locator('article.product-card')).toHaveCount(3);
    await assertProductSnapshots(page, `${productName}（恢复副本）`, [
      { heading: 'V1 · 初始核价', capacity: 22 },
      { heading: 'V2 · 调整车型', capacity: 24 }
    ]);
    await assertProductSnapshots(page, '目标库本机产品', [
      { heading: 'V1 · 本机版本', capacity: 22 }
    ]);

    await page.getByLabel('选择全量备份文件').setInputFiles(backupPath);
    const secondRestore = page.getByRole('status').filter({ hasText: '恢复完成' });
    await expect(secondRestore).toContainText('恢复完成：新增 0 条，创建副本 0 条，跳过相同记录 18 条');
    await expect(page.locator('article.product-card')).toHaveCount(3);
    await assertProductSnapshots(page, '目标库本机产品', [
      { heading: 'V1 · 本机版本', capacity: 22 }
    ]);
    await page.getByRole('button', { name: '基础资料' }).click();
    await expect(page.getByLabel('源库验收车型车型名称')).toHaveValue('源库验收车型');
    await expect(page.getByLabel('源库验收车型核载人数')).toHaveValue('18');
    await expect(page.getByLabel('目标库本机车型车型名称')).toHaveValue('目标库本机车型');
    await expect(page.getByLabel('目标库本机车型核载人数')).toHaveValue('30');
  } finally {
    const remainingApp = app;
    app = undefined;
    try {
      if (remainingApp) await closeElectronApp(remainingApp);
    } catch {
      // The isolated directory still has to be removed if Electron shutdown fails.
    } finally {
      await rm(temporaryRoot, { recursive: true, force: true });
    }
  }
});

async function launchWithUserData(userDataDirectory: string) {
  return electron.launch({
    args: ['dist-electron/main.js', `--user-data-dir=${userDataDirectory}`]
  });
}

async function closeElectronApp(application: ElectronApplication) {
  const child = application.process();
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      application.close(),
      new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(() => reject(new Error('Electron 未在 5 秒内关闭')), 5_000);
      })
    ]);
  } catch (error) {
    if (child.exitCode === null) child.kill();
    await waitForProcessExit(child, 2_000);
    throw error;
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

async function waitForProcessExit(child: ReturnType<ElectronApplication['process']>, timeoutMs: number) {
  if (child.exitCode !== null) return;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    new Promise<void>((resolve) => child.once('exit', () => resolve())),
    new Promise<void>((resolve) => { timeout = setTimeout(resolve, timeoutMs); })
  ]);
  if (timeout) clearTimeout(timeout);
}

async function captureNextDownload(app: ElectronApplication, savePath: string, trigger: () => Promise<void>) {
  await app.evaluate(({ session }, targetPath) => {
    type DownloadState = {
      done: Promise<string>;
      cancel(): void;
    };
    const scope = globalThis as typeof globalThis & { __tourPricingNextDownload?: DownloadState };
    scope.__tourPricingNextDownload?.cancel();

    let settle!: (state: string) => void;
    const done = new Promise<string>((resolve) => { settle = resolve; });
    let cancel = () => {};
    const onWillDownload = (_event: Electron.Event, item: Electron.DownloadItem) => {
      item.setSavePath(targetPath);
      const onDone = (_doneEvent: Electron.Event, state: string) => {
        item.removeListener('done', onDone);
        settle(state);
      };
      item.once('done', onDone);
      cancel = () => {
        item.removeListener('done', onDone);
        settle('cancelled');
      };
    };
    session.defaultSession.once('will-download', onWillDownload);
    cancel = () => {
      session.defaultSession.removeListener('will-download', onWillDownload);
      settle('cancelled');
    };
    scope.__tourPricingNextDownload = { done, cancel: () => cancel() };
  }, savePath);

  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    await trigger();
    const state = await Promise.race([
      app.evaluate(async () => {
        const scope = globalThis as typeof globalThis & { __tourPricingNextDownload?: { done: Promise<string>; cancel(): void } };
        const pending = scope.__tourPricingNextDownload;
        if (!pending) throw new Error('下载监听未注册');
        return pending.done;
      }),
      new Promise<string>((resolve) => {
        timeout = setTimeout(() => resolve('timed-out'), downloadTimeoutMs);
      })
    ]);
    if (state === 'timed-out') throw new Error(`下载未在 ${downloadTimeoutMs / 1_000} 秒内完成`);
    expect(state).toBe('completed');
  } finally {
    if (timeout) clearTimeout(timeout);
    await app.evaluate(() => {
      const scope = globalThis as typeof globalThis & { __tourPricingNextDownload?: { cancel(): void } };
      scope.__tourPricingNextDownload?.cancel();
      delete scope.__tourPricingNextDownload;
    }).catch(() => undefined);
  }
}

async function addVehicle(page: Page, name: string, capacity: number) {
  await page.getByRole('button', { name: '新增车型' }).click();
  await page.getByLabel('新车型车型名称').fill(name);
  await page.getByLabel(`${name}核载人数`).fill(String(capacity));
  const row = page.getByRole('row').filter({ has: page.getByLabel(`${name}车型名称`) });
  await row.getByRole('button', { name: '保存' }).click();
  await expect(page.getByRole('status').filter({ hasText: `${name}已保存` })).toBeVisible();
}

async function createProduct(page: Page, code: string, name: string) {
  await page.getByRole('button', { name: '产品库' }).click();
  await page.getByRole('button', { name: '新建产品' }).click();
  await page.getByLabel('产品编号').fill(code);
  await page.getByLabel('产品名称').fill(name);
  await page.getByRole('button', { name: '保存产品' }).click();
  await expect(page.getByRole('heading', { name: '核价工作台' })).toBeVisible();
}

async function saveVersion(page: Page, versionNumber: number, name: string) {
  await page.getByRole('button', { name: '保存当前草稿' }).click();
  await expect(page.getByRole('dialog', { name: `保存为 V${versionNumber}` })).toBeVisible();
  await page.getByLabel('版本名称').fill(name);
  await page.getByRole('button', { name: '确认保存' }).click();
  await expect(page.getByRole('status').filter({ hasText: `V${versionNumber} 已保存` })).toBeVisible();
}

function productCard(page: Page, name: string) {
  return page.locator('article.product-card').filter({ has: page.getByRole('heading', { name, exact: true }) });
}

function versionCard(page: Page, heading: string) {
  return page.locator('article.version-card').filter({ has: page.getByRole('heading', { name: heading, exact: true }) });
}

interface ExpectedSnapshot {
  heading: string;
  capacity: number;
}

async function assertProductSnapshots(page: Page, name: string, expected: ExpectedSnapshot[]) {
  await productCard(page, name).getByRole('button', { name: '查看版本' }).click();
  await assertVersionSnapshotsOnDetail(page, expected);
  await page.getByRole('button', { name: '返回产品库' }).click();
}

async function assertVersionSnapshotsOnDetail(page: Page, expected: ExpectedSnapshot[]) {
  await expect(page.locator('article.version-card')).toHaveCount(expected.length);
  for (const snapshot of expected) {
    const card = versionCard(page, snapshot.heading);
    await expect(card).toBeVisible();
    const versionNumber = snapshot.heading.match(/^V(\d+)/)?.[1];
    expect(versionNumber).toBeDefined();
    await card.getByRole('button', { name: '只读查看' }).click();
    const readonly = page.getByLabel(`V${versionNumber} 完整方案`);
    await expect(readonly).toContainText(`核载人数${snapshot.capacity} 人`);
    await readonly.getByRole('button', { name: '关闭' }).click();
  }
}
