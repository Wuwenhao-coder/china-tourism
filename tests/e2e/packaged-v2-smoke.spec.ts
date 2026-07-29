import { expect, test, chromium, type Browser, type CDPSession, type Page } from '@playwright/test';
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const packageVersion = (JSON.parse(readFileSync(path.resolve('package.json'), 'utf8')) as { version: string }).version;
const portableExecutable = path.resolve('release', `旅游商品核价工具-Portable-${packageVersion}.exe`);
const smokeEnabled = process.env.RUN_PACKAGED_V2_SMOKE === '1';

interface PortableSession {
  browser: Browser;
  cdp: CDPSession;
  browserProcessId: number;
  process: ChildProcess;
  page: Page;
}

test.describe('ordinary fresh Portable V2 smoke probe', () => {
  test.skip(!smokeEnabled, 'Set RUN_PACKAGED_V2_SMOKE=1 to launch the packaged Windows app without Chromium sandbox overrides.');

  test('opens the app.asar renderer and exposes both V2 stages', async () => {
    test.setTimeout(90_000);
    expect(packageVersion).toBe('0.1.0');
    expect(existsSync(portableExecutable), `Missing fresh Portable artifact: ${portableExecutable}`).toBe(true);

    const userDataDirectory = await mkdtemp(path.join(os.tmpdir(), 'tour-pricing-packaged-v2-smoke-'));
    let session: PortableSession | undefined;

    try {
      session = await launchPortable(userDataDirectory);
      const consoleProblems: string[] = [];
      session.page.on('console', (message) => {
        if (message.type() === 'warning' || message.type() === 'error') {
          consoleProblems.push(`${message.type()}: ${message.text()}`);
        }
      });
      session.page.on('pageerror', (error) => consoleProblems.push(`pageerror: ${error.message}`));
      await session.page.reload();
      await session.page.waitForLoadState('domcontentloaded');

      expect(session.process.spawnargs).not.toContain('--no-sandbox');
      await expect(session.page).toHaveURL(/^file:\/\/\/.*\/resources\/app\.asar\/dist\/index\.html$/);

      await expect(session.page.locator('.workbench-page')).toBeVisible();
      await expect(session.page.locator('.workbench-stage')).toHaveCount(2);
      await expect(session.page.locator('#screen-one')).toBeVisible();
      await expect(session.page.locator('#screen-two')).toBeVisible();
      await expect(session.page.locator('.pricing-workspace')).toBeVisible();
      await expect(session.page.locator('.pricing-control-panel')).toBeVisible();
      await expect(session.page.locator('.channel-quotes')).toBeVisible();
      await expect(session.page.getByRole('heading', { name: '多平台对应卖价' })).toBeVisible();
      await expect(session.page.locator('.profit-overview')).toBeVisible();
      await expect(session.page.locator('.tier-result-panel')).toBeVisible();

      const evidence = await session.page.evaluate(() => ({
        url: location.href,
        stages: document.querySelectorAll('.workbench-stage').length,
        pricingWorkspace: document.querySelectorAll('.pricing-workspace').length,
        pricingControlPanel: document.querySelectorAll('.pricing-control-panel').length,
        channelQuotes: document.querySelectorAll('.channel-quotes').length,
        profitOverview: document.querySelectorAll('.profit-overview').length,
        tierResultPanel: document.querySelectorAll('.tier-result-panel').length,
        headings: Array.from(document.querySelectorAll('h2,h3'))
          .map((element) => element.textContent?.trim())
          .filter(Boolean)
      }));
      console.log('[packaged-v2-smoke]', JSON.stringify({
        executable: portableExecutable,
        launchArguments: session.process.spawnargs.slice(1),
        consoleProblems,
        ...evidence
      }));
      expect(consoleProblems).toEqual([]);
    } finally {
      if (session) await stopPortable(session);
      await rm(userDataDirectory, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
    }
  });
});

async function launchPortable(userDataDirectory: string): Promise<PortableSession> {
  const port = await reservePort();
  const child = spawn(portableExecutable, [
    `--user-data-dir=${userDataDirectory}`,
    `--remote-debugging-port=${port}`
  ], { stdio: 'ignore', windowsHide: true });

  try {
    await waitForCdp(port, child);
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    const cdp = await browser.newBrowserCDPSession();
    const processInfo = await cdp.send('SystemInfo.getProcessInfo') as {
      processInfo: Array<{ id: number; type: string }>;
    };
    const browserProcessId = processInfo.processInfo.find(({ type }) => type === 'browser')?.id;
    if (!browserProcessId) throw new Error('Portable app did not expose its browser process id');
    const context = browser.contexts()[0];
    if (!context) throw new Error('Portable app did not expose a browser context');
    const page = await waitForFilePage(() => context.pages(), child);
    return { browser, cdp, browserProcessId, process: child, page };
  } catch (error) {
    await terminateProcessTree(child).catch(() => undefined);
    throw error;
  }
}

async function waitForCdp(port: number, child: ChildProcess): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`Portable app exited before startup (${child.exitCode})`);
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (response.ok) return;
    } catch {
      // The portable launcher may still be extracting.
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error('Portable app did not expose its debugging endpoint within 30 seconds');
}

async function waitForFilePage(getPages: () => Page[], child: ChildProcess): Promise<Page> {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`Portable app exited before its window opened (${child.exitCode})`);
    const page = getPages().find((candidate) => candidate.url().startsWith('file://'));
    if (page) return page;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Portable app did not open a local file renderer within 15 seconds');
}

async function stopPortable(session: PortableSession): Promise<void> {
  await settleWithin(session.cdp.send('Browser.close'), 2_000);
  await waitForPidExit(session.browserProcessId, 3_000);
  if (isPidRunning(session.browserProcessId)) await terminatePidTree(session.browserProcessId);
  await settleWithin(session.browser.close(), 2_000);
  await terminateProcessTree(session.process);
}

async function terminateProcessTree(child: ChildProcess): Promise<void> {
  if (!child.pid || child.exitCode !== null) return;
  try {
    await execFileAsync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true });
  } catch {
    if (child.exitCode === null) throw new Error(`Unable to stop portable app process tree ${child.pid}`);
  }
}

async function terminatePidTree(pid: number): Promise<void> {
  try {
    await execFileAsync('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { windowsHide: true });
  } catch {
    if (isPidRunning(pid)) throw new Error(`Unable to stop portable app process tree ${pid}`);
  }
}

function isPidRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function waitForPidExit(pid: number, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline && isPidRunning(pid)) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

async function settleWithin(promise: Promise<unknown>, timeoutMs: number): Promise<void> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    promise.catch(() => undefined),
    new Promise<void>((resolve) => {
      timeout = setTimeout(resolve, timeoutMs);
    })
  ]);
  if (timeout) clearTimeout(timeout);
}

async function reservePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Unable to reserve a debugging port');
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return address.port;
}
