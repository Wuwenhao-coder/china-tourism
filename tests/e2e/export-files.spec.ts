import { expect, test, type Page } from '@playwright/test';
import { _electron as electron, type ElectronApplication } from 'playwright';
import ExcelJS from 'exceljs';
import type { SaveDialogOptions } from 'electron';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const expectedSheetNames = [
  '产品与版本信息',
  '三季成本明细',
  '人数档盈亏',
  '三季对比',
  '多平台多币种报价',
  '核价参数'
] as const;

test('uses native saves for a dedicated plan file and a readable six-sheet workbook', async () => {
  test.setTimeout(120_000);
  const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), 'tour-pricing-export-files-'));
  const userDataDirectory = path.join(temporaryRoot, 'user-data');
  const planPath = path.join(temporaryRoot, 'SH-DT-EXPORT-V1.tourplan');
  const excelPath = path.join(temporaryRoot, 'SH-DT-EXPORT-V1.xlsx');
  let app: ElectronApplication | undefined;

  try {
    app = await electron.launch({
      args: ['dist-electron/main.js', '--no-sandbox', `--user-data-dir=${userDataDirectory}`]
    });
    const page = await app.firstWindow();

    await createAndSaveVersion(page);
    await page.getByRole('button', { name: '产品库' }).click();
    const productCard = page.locator('article.product-card').filter({
      has: page.getByRole('heading', { name: '上海市区精品一日游', exact: true })
    });
    await productCard.getByRole('button', { name: '查看版本' }).click();
    const versionCard = page.locator('article.version-card').filter({
      has: page.getByRole('heading', { name: 'V1 · 导出验收版', exact: true })
    });

    const planDialog = await captureNativeSave(app, planPath, async () => {
      await versionCard.getByRole('button', { name: '导出方案' }).click();
    });
    expect(planDialog.defaultPath).toMatch(/^tour-plan-[A-Za-z0-9_-]+\.tourplan$/);
    expect(planDialog.filters).toEqual([
      { name: '旅游方案文件', extensions: ['tourplan'] }
    ]);
    const plan = JSON.parse(await readFile(planPath, 'utf8')) as {
      product: { code: string; name: string };
      versions: Array<{ versionNumber: number; name: string }>;
    };
    expect(plan.product).toMatchObject({ code: 'SH-DT-EXPORT', name: '上海市区精品一日游' });
    expect(plan.versions).toEqual([
      expect.objectContaining({ versionNumber: 1, name: '导出验收版' })
    ]);

    const excelDialog = await captureNativeSave(app, excelPath, async () => {
      await versionCard.getByRole('button', { name: '导出 Excel' }).click();
    });
    expect(excelDialog.defaultPath).toBe('tour-pricing-导出验收版-V1.xlsx');
    expect(excelDialog.filters).toEqual([
      { name: 'Excel 工作簿', extensions: ['xlsx'] }
    ]);
    expect((await stat(excelPath)).size).toBeGreaterThan(1_000);

    const workbookBytes = await readFile(excelPath);
    expect([...workbookBytes.subarray(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(workbookBytes as never);
    expect(workbook.worksheets.map(({ name }) => name)).toEqual(expectedSheetNames);
    expect(workbook.getWorksheet('产品与版本信息')?.getCell('B1').value).toBe('上海市区精品一日游');
    expect(workbook.getWorksheet('产品与版本信息')?.getCell('B2').value).toBe('SH-DT-EXPORT');
    expect(workbook.getWorksheet('产品与版本信息')?.getCell('B3').value).toBe('V1');
    expect(workbook.getWorksheet('产品与版本信息')?.getCell('B4').value).toBe('导出验收版');
    expect(workbook.getWorksheet('人数档盈亏')?.rowCount).toBe(21);
  } finally {
    if (app) await app.close().catch(() => app?.process().kill());
    await rm(temporaryRoot, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  }
});

async function createAndSaveVersion(page: Page) {
  await page.getByRole('button', { name: '产品库' }).click();
  await page.getByRole('button', { name: '新建产品' }).click();
  await page.getByLabel('产品编号').fill('SH-DT-EXPORT');
  await page.getByLabel('产品名称').fill('上海市区精品一日游');
  await page.getByRole('button', { name: '保存产品' }).click();
  await expect(page.getByRole('heading', { name: '核价工作台' })).toBeVisible();
  await page.getByRole('button', { name: '保存当前草稿' }).click();
  await expect(page.getByRole('dialog', { name: '保存为 V1' })).toBeVisible();
  await page.getByLabel('版本名称').fill('导出验收版');
  await page.getByRole('button', { name: '确认保存' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'V1 已保存' })).toBeVisible();
}

interface CapturedSaveDialog {
  defaultPath?: string;
  filters?: Array<{ name: string; extensions: string[] }>;
}

async function captureNativeSave(
  app: ElectronApplication,
  savePath: string,
  trigger: () => Promise<void>
): Promise<CapturedSaveDialog> {
  await app.evaluate(({ dialog }, targetPath) => {
    const scope = globalThis as typeof globalThis & {
      __tourPricingLastSaveDialog?: CapturedSaveDialog;
      __tourPricingRestoreSaveDialog?: () => void;
    };
    scope.__tourPricingRestoreSaveDialog?.();
    const original = dialog.showSaveDialog;
    dialog.showSaveDialog = async (options) => {
      const saveOptions = options as SaveDialogOptions;
      scope.__tourPricingLastSaveDialog = {
        defaultPath: saveOptions.defaultPath,
        filters: saveOptions.filters?.map((filter) => ({
          name: filter.name,
          extensions: [...filter.extensions]
        }))
      };
      return { canceled: false, filePath: targetPath };
    };
    scope.__tourPricingRestoreSaveDialog = () => {
      dialog.showSaveDialog = original;
      delete scope.__tourPricingRestoreSaveDialog;
    };
  }, savePath);

  try {
    await trigger();
    await expect.poll(async () => {
      try {
        return (await stat(savePath)).size;
      } catch {
        return 0;
      }
    }, { timeout: 10_000 }).toBeGreaterThan(0);
    return await app.evaluate(() => {
      const scope = globalThis as typeof globalThis & { __tourPricingLastSaveDialog?: CapturedSaveDialog };
      return scope.__tourPricingLastSaveDialog ?? {};
    });
  } finally {
    await app.evaluate(() => {
      const scope = globalThis as typeof globalThis & { __tourPricingRestoreSaveDialog?: () => void };
      scope.__tourPricingRestoreSaveDialog?.();
    }).catch(() => undefined);
  }
}
