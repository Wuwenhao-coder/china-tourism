import { expect, test, type Page } from '@playwright/test';
import { _electron as electron, type ElectronApplication } from 'playwright';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const viewports = [
  { width: 1280, height: 720, screenshot: 'workbench-v2-1280x720.png' },
  { width: 1600, height: 900, screenshot: 'workbench-v2-1600.png' },
  { width: 1920, height: 1080, screenshot: 'workbench-v2-1920.png' }
] as const;

test('workbench remains readable and uses the two-stage responsive layout', async () => {
  test.setTimeout(120_000);
  const userDataDirectory = await mkdtemp(path.join(os.tmpdir(), 'tour-pricing-layout-e2e-'));
  const screenshotDirectory = path.resolve('artifacts', 'design-qa');
  const consoleProblems: string[] = [];
  let app: ElectronApplication | undefined;

  try {
    await mkdir(screenshotDirectory, { recursive: true });
    app = await electron.launch({
      // The managed test host blocks Chromium sandbox subprocess startup.
      // This flag is test-only; packaged user launches do not receive it.
      args: ['dist-electron/main.js', '--no-sandbox', `--user-data-dir=${userDataDirectory}`]
    });
    const page = await app.firstWindow();
    page.on('console', (message) => {
      if (message.type() === 'warning' || message.type() === 'error') {
        consoleProblems.push(`${message.type()}: ${message.text()}`);
      }
    });
    page.on('pageerror', (error) => consoleProblems.push(`pageerror: ${error.message}`));

    await page.setViewportSize(viewports[0]);
    await configureWorkbench(page, screenshotDirectory);

    for (const viewport of viewports) {
      await page.setViewportSize(viewport);
      await page.locator('#screen-one').scrollIntoViewIfNeeded();
      await expect(page.getByRole('heading', { name: '多平台对应卖价' })).toBeVisible();
      await expect(page.locator('.channel-quotes')).not.toContainText(/[¥$₩]/);
      await expect(page.locator('.channel-quotes')).toHaveClass(/is-single-platform/);
      for (const code of ['CNY', 'USD', 'JPY', 'KRW']) {
        await expect(page.locator('.channel-quotes').getByText(new RegExp(`^${code} `))).toBeVisible();
      }

      const singlePlatformLayout = await page.locator('.channel-quotes').evaluate((element) => {
        const picker = element.querySelector('.platform-picker select');
        const card = element.querySelector('.channel-quote-card');
        const currencyList = element.querySelector('.channel-currency-list');
        const pickerBounds = picker?.getBoundingClientRect();
        const cardBounds = card?.getBoundingClientRect();
        const listBounds = currencyList?.getBoundingClientRect();
        return {
          clientWidth: element.clientWidth,
          scrollWidth: element.scrollWidth,
          pickerRight: pickerBounds?.right ?? null,
          panelRight: element.getBoundingClientRect().right,
          currencyListBottom: listBounds?.bottom ?? null,
          cardBottom: cardBounds?.bottom ?? null
        };
      });
      expect(singlePlatformLayout.scrollWidth).toBeLessThanOrEqual(singlePlatformLayout.clientWidth + 1);
      expect(singlePlatformLayout.pickerRight).not.toBeNull();
      expect(singlePlatformLayout.pickerRight!).toBeLessThanOrEqual(singlePlatformLayout.panelRight);
      expect(singlePlatformLayout.currencyListBottom).not.toBeNull();
      expect(singlePlatformLayout.currencyListBottom!).toBeLessThanOrEqual(singlePlatformLayout.cardBottom!);

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow, `${viewport.width}px document overflow`).toBeLessThanOrEqual(1);

      const costRegion = page.getByRole('region', { name: '成本项目明细' });
      const costBounds = await costRegion.boundingBox();
      const stageBounds = await page.locator('#screen-one').boundingBox();
      expect(costBounds).not.toBeNull();
      expect(stageBounds).not.toBeNull();
      expect(
        Math.abs((costBounds!.x + costBounds!.width) - (stageBounds!.x + stageBounds!.width)),
        `${viewport.width}px cost-table right edge`
      ).toBeLessThanOrEqual(32);

      const costScroll = await costRegion.evaluate((element) => ({
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
        overflowX: getComputedStyle(element).overflowX
      }));
      if (viewport.width === 1280) {
        expect(costScroll.scrollWidth).toBeGreaterThan(costScroll.clientWidth);
      } else {
        expect(costScroll.scrollWidth).toBeGreaterThanOrEqual(costScroll.clientWidth);
      }
      expect(costScroll.overflowX).toBe('auto');

      if (viewport.width === 1280) {
        const readonlyCostName = page.getByLabel('车辆费用名称（只读）');
        const editableCostName = page
          .locator('.cost-table tbody tr:not(:has(.cost-name-readonly)) td:first-child input')
          .first();
        const readonlyBounds = await readonlyCostName.boundingBox();
        const editableBounds = await editableCostName.boundingBox();
        const fieldStyles = await Promise.all([
          readonlyCostName.evaluate(readCostFieldStyle),
          editableCostName.evaluate(readCostFieldStyle)
        ]);
        console.log('[workbench-readonly-cost]', JSON.stringify({
          readonlyBounds,
          editableBounds,
          readonlyStyle: fieldStyles[0],
          editableStyle: fieldStyles[1]
        }));
        expect(readonlyBounds).not.toBeNull();
        expect(editableBounds).not.toBeNull();
        expect(Math.abs(readonlyBounds!.height - editableBounds!.height)).toBeLessThanOrEqual(1);
        expect(fieldStyles[0].fontSize).toBe(fieldStyles[1].fontSize);
        expect(fieldStyles[0].borderRadius).toBe(fieldStyles[1].borderRadius);
        expect(fieldStyles[0].paddingLeft).toBe(fieldStyles[1].paddingLeft);
        expect(fieldStyles[0].paddingRight).toBe(fieldStyles[1].paddingRight);
        expect(fieldStyles[0].backgroundColor).toBe('rgb(244, 246, 249)');
        expect(fieldStyles[1].backgroundColor).toBe('rgb(255, 255, 255)');
        await page.locator('.cost-stage-card').screenshot({
          path: path.join(screenshotDirectory, 'workbench-v2-vehicle-cost-readonly.png')
        });
      }

      const profitScroll = await page.locator('.profit-overview .profit-trend').evaluate((element) => ({
        clientHeight: element.clientHeight,
        scrollHeight: element.scrollHeight,
        overflowY: getComputedStyle(element).overflowY
      }));
      expect(profitScroll.scrollHeight).toBeGreaterThan(profitScroll.clientHeight);
      expect(profitScroll.overflowY).toBe('auto');

      const deterministicLongTrendValue = page
        .locator('.profit-overview .trend-value')
        .filter({ hasText: /^亏 ¥5,625,000$/ });
      await expect(
        deterministicLongTrendValue,
        `${viewport.width}px should render the deterministic long non-zero trend value`
      ).toHaveCount(1);
      const longTrendValueLayout = await deterministicLongTrendValue.evaluate((element) => {
        const valueBounds = element.getBoundingClientRect();
        const trend = element.closest('.profit-trend');
        const trendBounds = trend?.getBoundingClientRect();
        return {
          text: element.textContent?.trim(),
          clientWidth: element.clientWidth,
          scrollWidth: element.scrollWidth,
          clientHeight: element.clientHeight,
          scrollHeight: element.scrollHeight,
          left: valueBounds.left,
          right: valueBounds.right,
          top: valueBounds.top,
          bottom: valueBounds.bottom,
          visibleLeft: trendBounds?.left ?? null,
          visibleRight: trend ? (trendBounds?.left ?? 0) + trend.clientWidth : null,
          visibleTop: trendBounds?.top ?? null,
          visibleBottom: trend ? (trendBounds?.top ?? 0) + trend.clientHeight : null
        };
      });
      console.log('[workbench-long-trend]', JSON.stringify({
        viewport: viewport.width,
        ...longTrendValueLayout
      }));
      expect(longTrendValueLayout.text).toBe('亏 ¥5,625,000');
      expect(longTrendValueLayout.scrollWidth).toBeLessThanOrEqual(longTrendValueLayout.clientWidth + 1);
      expect(longTrendValueLayout.scrollHeight).toBeLessThanOrEqual(longTrendValueLayout.clientHeight + 1);
      expect(longTrendValueLayout.visibleLeft).not.toBeNull();
      expect(longTrendValueLayout.visibleRight).not.toBeNull();
      expect(longTrendValueLayout.visibleTop).not.toBeNull();
      expect(longTrendValueLayout.visibleBottom).not.toBeNull();
      expect(longTrendValueLayout.left).toBeGreaterThanOrEqual(longTrendValueLayout.visibleLeft!);
      expect(longTrendValueLayout.right).toBeLessThanOrEqual(longTrendValueLayout.visibleRight!);
      expect(longTrendValueLayout.top).toBeGreaterThanOrEqual(longTrendValueLayout.visibleTop!);
      expect(longTrendValueLayout.bottom).toBeLessThanOrEqual(longTrendValueLayout.visibleBottom!);

      const trendHorizontalLayout = await page.locator('.profit-overview .profit-trend').evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        const visibleRight = bounds.left + element.clientWidth - 8;
        const values = Array.from(element.querySelectorAll('.trend-value')).map((value) => {
          const valueBounds = value.getBoundingClientRect();
          return { text: value.textContent?.trim(), right: valueBounds.right };
        });
        return {
          clientWidth: element.clientWidth,
          scrollWidth: element.scrollWidth,
          visibleRight,
          overflowingValues: values.filter(({ right }) => right > visibleRight + 1)
        };
      });
      console.log('[workbench-trend-width]', JSON.stringify({ viewport: viewport.width, ...trendHorizontalLayout }));
      expect.soft(trendHorizontalLayout.scrollWidth).toBeLessThanOrEqual(trendHorizontalLayout.clientWidth + 1);
      expect.soft(trendHorizontalLayout.overflowingValues).toEqual([]);

      const tierScroll = await page.locator('.tier-result-panel .table-scroll').evaluate((element) => ({
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
        clientHeight: element.clientHeight,
        scrollHeight: element.scrollHeight,
        overflowX: getComputedStyle(element).overflowX,
        overflowY: getComputedStyle(element).overflowY
      }));
      console.log('[workbench-tier-fit]', JSON.stringify({ viewport: viewport.width, ...tierScroll }));
      expect.soft(tierScroll.scrollWidth).toBeLessThanOrEqual(tierScroll.clientWidth + 1);
      expect(tierScroll.scrollHeight).toBeGreaterThan(tierScroll.clientHeight);
      expect(tierScroll.overflowY).toBe('auto');

      const smallText = await page.locator('.workbench-page *').evaluateAll((elements) =>
        elements
          .filter((element) => {
            const style = getComputedStyle(element);
            return style.visibility !== 'hidden' &&
              style.display !== 'none' &&
              Boolean(element.textContent?.trim());
          })
          .map((element) => ({
            text: element.textContent?.trim().slice(0, 40),
            size: Number.parseFloat(getComputedStyle(element).fontSize)
          }))
          .filter(({ size }) => size < 12)
      );
      expect(smallText, `${viewport.width}px visible text below 12px`).toEqual([]);

      const statusSymbols = await page.locator('.profit-state').evaluateAll((elements) =>
        elements.map((element) => getComputedStyle(element, '::before').content)
      );
      expect(statusSymbols.length).toBeGreaterThan(0);
      expect(
        statusSymbols.filter((symbol) => symbol !== '""'),
        `${viewport.width}px profit status decorations must be encoding-safe CSS shapes`
      ).toEqual([]);

      const rowBounds = await panelBounds(page);
      for (const panel of Object.values(rowBounds)) {
        expect(panel).not.toBeNull();
        expect(panel!.x).toBeGreaterThanOrEqual(stageBounds!.x - 1);
        expect(panel!.x + panel!.width).toBeLessThanOrEqual(stageBounds!.x + stageBounds!.width + 1);
      }

      if (viewport.width >= 1600) {
        expect(rowBounds.pricing!.x).toBeLessThan(rowBounds.channel!.x);
        expect(rowBounds.pricing!.x + rowBounds.pricing!.width).toBeLessThanOrEqual(rowBounds.channel!.x);
        expect(rowBounds.profit!.x).toBeLessThan(rowBounds.tiers!.x);
        expect(rowBounds.profit!.x + rowBounds.profit!.width).toBeLessThanOrEqual(rowBounds.tiers!.x);
        const topPanelHeightDifference = Math.abs(rowBounds.pricing!.height - rowBounds.channel!.height);
        const topPanelBottomDifference = Math.abs(
          (rowBounds.pricing!.y + rowBounds.pricing!.height) -
          (rowBounds.channel!.y + rowBounds.channel!.height)
        );
        console.log('[workbench-top-panel-alignment]', JSON.stringify({
          viewport: viewport.width,
          heightDifference: topPanelHeightDifference,
          bottomDifference: topPanelBottomDifference
        }));
        expect(topPanelHeightDifference).toBeLessThanOrEqual(2);
        expect(topPanelBottomDifference).toBeLessThanOrEqual(2);
        expect(Math.abs(
          (rowBounds.profit!.y + rowBounds.profit!.height) -
          (rowBounds.tiers!.y + rowBounds.tiers!.height)
        )).toBeLessThanOrEqual(2);

        const tierFill = await page.locator('.tier-result-panel').evaluate((element) => {
          const panelBounds = element.getBoundingClientRect();
          const panelStyle = getComputedStyle(element);
          const tableScrollBounds = element.querySelector('.table-scroll')?.getBoundingClientRect();
          const innerBottom = panelBounds.bottom - Number.parseFloat(panelStyle.paddingBottom);
          return {
            panelBottom: panelBounds.bottom,
            tableScrollBottom: tableScrollBounds?.bottom ?? null,
            innerBottom,
            bottomGap: tableScrollBounds ? innerBottom - tableScrollBounds.bottom : null
          };
        });
        console.log('[workbench-tier-fill]', JSON.stringify({ viewport: viewport.width, ...tierFill }));
        expect(tierFill.bottomGap).not.toBeNull();
        expect(tierFill.bottomGap!).toBeGreaterThanOrEqual(0);
        expect.soft(tierFill.bottomGap!).toBeLessThanOrEqual(24);

        const kpiLayout = await page.locator('.profit-metrics').evaluate((element) => {
          const bounds = element.getBoundingClientRect();
          const trendBounds = document.querySelector('.profit-overview .profit-trend')?.getBoundingClientRect();
          const style = getComputedStyle(element);
          return {
            display: style.display,
            gridTemplateColumns: style.gridTemplateColumns,
            cardBackgrounds: Array.from(element.children).map((child) => getComputedStyle(child).backgroundColor),
            childCount: element.children.length,
            height: bounds.height,
            trendGap: trendBounds ? trendBounds.top - bounds.bottom : null
          };
        });
        console.log('[workbench-kpis]', JSON.stringify({ viewport: viewport.width, ...kpiLayout }));
        expect(kpiLayout.display).toBe('grid');
        expect(kpiLayout.gridTemplateColumns.trim().split(/\s+/)).toHaveLength(2);
        expect(kpiLayout.childCount).toBe(4);
        expect(kpiLayout.cardBackgrounds.every((color) => color !== 'rgba(0, 0, 0, 0)')).toBe(true);
        expect(kpiLayout.height).toBeLessThanOrEqual(180);
        expect(kpiLayout.trendGap).not.toBeNull();
        expect(kpiLayout.trendGap!).toBeGreaterThanOrEqual(0);
        expect(kpiLayout.trendGap!).toBeLessThanOrEqual(24);
      }

      console.log('[workbench-layout]', JSON.stringify({
        viewport,
        documentOverflow: overflow,
        costRightEdgeDifference: Math.abs(
          (costBounds!.x + costBounds!.width) - (stageBounds!.x + stageBounds!.width)
        ),
        costScroll,
        profitScroll,
        tierScroll,
        minimumVisibleFontSize: await minimumVisibleFontSize(page),
        panelBounds: rowBounds
      }));

      await page.screenshot({
        path: path.join(screenshotDirectory, viewport.screenshot),
        fullPage: true
      });
    }

    console.log('[workbench-console]', JSON.stringify(consoleProblems));
    expect(consoleProblems).toEqual([]);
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

async function configureWorkbench(page: Page, screenshotDirectory: string): Promise<void> {
  await expect(page.getByRole('heading', { name: '核价工作台' })).toBeVisible();
  await addVisualVehicle(page, screenshotDirectory);
  await page.getByLabel('车型核载人数').fill('45');
  await expect(page.getByText('43 最大可售')).toBeVisible();
  await page.getByRole('button', { name: '仅司机' }).click();
  await expect(page.getByLabel('最大可售人数')).toHaveValue('44');
  await expect(page.getByText('44 最大可售')).toBeVisible();
  await page.getByRole('button', { name: '司机＋导游' }).click();
  await expect(page.getByLabel('最大可售人数')).toHaveValue('43');
  await page.getByLabel('最大可售人数').fill('43');
  await page.getByLabel('定价基准人数').selectOption('20');
  await page.getByRole('button', { name: '旺季', exact: true }).click();
  await page.getByLabel('车辆费旺季单价').fill('6000000');
  await page.getByRole('radio', { name: '按成本加价' }).check();
  await page.getByLabel('成本加价率（%）').fill('25');
  await page.getByRole('button', { name: '单平台' }).click();
  await page.getByRole('button', { name: '当前季节' }).click();
  await expect(page.getByRole('heading', { name: '1～43人逐档盈亏' })).toBeVisible();
}

async function addVisualVehicle(page: Page, screenshotDirectory: string): Promise<void> {
  const name = '45座视觉验收巴士';
  await page.getByRole('button', { name: '基础资料' }).click();
  await page.getByRole('button', { name: '新增车型' }).click();
  await page.getByLabel('新车型车型名称').fill(name);
  await page.getByLabel(`${name}核载人数`).fill('45');
  const row = page.getByRole('row').filter({ has: page.getByLabel(`${name}车型名称`) });
  await row.getByRole('button', { name: '保存' }).click();
  await expect(page.getByRole('status').filter({ hasText: `${name}已保存` })).toBeVisible();
  await page.getByRole('button', { name: '币种汇率' }).click();
  const currencyTable = page.locator('.settings-panel table');
  await expect(currencyTable.getByRole('columnheader')).toHaveCount(4);
  await expect(currencyTable.getByRole('columnheader', { name: '符号' })).toHaveCount(0);
  await expect(page.getByLabel('美元符号')).toHaveCount(0);
  await page.locator('.settings-panel').screenshot({
    path: path.join(screenshotDirectory, 'settings-currency-no-symbol.png')
  });
  await page.getByRole('button', { name: '核价工作台' }).click();
  await page.getByLabel('选择车型').selectOption({ label: name });
  await expect(page.getByLabel('车辆费用名称（只读）')).toHaveValue('车辆费用');
}

function readCostFieldStyle(element: Element) {
  const style = getComputedStyle(element);
  return {
    fontSize: style.fontSize,
    borderRadius: style.borderRadius,
    paddingLeft: style.paddingLeft,
    paddingRight: style.paddingRight,
    backgroundColor: style.backgroundColor
  };
}

async function panelBounds(page: Page) {
  return {
    pricing: await page.locator('.pricing-control-panel').boundingBox(),
    channel: await page.locator('.channel-quotes').boundingBox(),
    profit: await page.locator('.profit-overview').boundingBox(),
    tiers: await page.locator('.tier-result-panel').boundingBox()
  };
}

async function minimumVisibleFontSize(page: Page): Promise<number> {
  return page.locator('.workbench-page *').evaluateAll((elements) => Math.min(
    ...elements
      .filter((element) => {
        const style = getComputedStyle(element);
        return style.visibility !== 'hidden' &&
          style.display !== 'none' &&
          Boolean(element.textContent?.trim());
      })
      .map((element) => Number.parseFloat(getComputedStyle(element).fontSize))
  ));
}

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
