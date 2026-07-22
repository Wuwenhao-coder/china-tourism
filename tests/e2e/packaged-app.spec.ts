import { expect, test, chromium, type Browser, type Page } from '@playwright/test';
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const packageVersion = (JSON.parse(readFileSync(path.resolve('package.json'), 'utf8')) as { version: string }).version;
const portableExecutable = path.resolve('release', `旅游商品核价工具-Portable-${packageVersion}.exe`);

interface PortableSession {
  browser: Browser;
  process: ChildProcess;
  page: Page;
}

test('portable app starts without a dev server and persists local data after restart', async () => {
  test.setTimeout(120_000);
  const userDataDirectory = await mkdtemp(path.join(os.tmpdir(), 'tour-pricing-packaged-e2e-'));
  let session: PortableSession | undefined;

  try {
    session = await launchPortable(userDataDirectory);
    await expect(session.page).toHaveURL(/^file:\/\//);
    await expect(session.page.getByRole('heading', { name: '核价工作台' })).toBeVisible();

    await session.page.getByRole('button', { name: '基础资料' }).click();
    await addVehicle(session.page, '免安装版持久化测试车', 19);

    const firstSession = session;
    session = undefined;
    await stopPortable(firstSession);

    session = await launchPortable(userDataDirectory);
    await expect(session.page).toHaveURL(/^file:\/\//);
    await session.page.getByRole('button', { name: '基础资料' }).click();
    await expect(session.page.getByLabel('免安装版持久化测试车车型名称')).toHaveValue('免安装版持久化测试车');
    await expect(session.page.getByLabel('免安装版持久化测试车核载人数')).toHaveValue('19');
  } finally {
    if (session) await stopPortable(session).catch(() => undefined);
    await rm(userDataDirectory, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  }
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
    const context = browser.contexts()[0];
    if (!context) throw new Error('Portable app did not expose a browser context');
    const page = await waitForFilePage(() => context.pages(), child);
    return { browser, process: child, page };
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
      // The portable launcher is still extracting or the Electron child is starting.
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
  await session.browser.close().catch(() => undefined);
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

async function addVehicle(page: Page, name: string, capacity: number) {
  await page.getByRole('button', { name: '新增车型' }).click();
  await page.getByLabel('新车型车型名称').fill(name);
  await page.getByLabel(`${name}核载人数`).fill(String(capacity));
  const row = page.getByRole('row').filter({ has: page.getByLabel(`${name}车型名称`) });
  await row.getByRole('button', { name: '保存' }).click();
  await expect(page.getByRole('status').filter({ hasText: `${name}已保存` })).toBeVisible();
}
