import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { APP_VERSION } from '../../src/renderer/appVersion';
import { db } from '../../src/renderer/db/database';
import { createFullBackup, inspectFullBackup } from '../../src/renderer/domain/exchange/fullBackup';

it('备份 manifest 使用与 package.json 一致的构建时版本', async () => {
  const packageJson = JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf8')) as { version: string };
  await db.delete();
  await db.open();

  expect(APP_VERSION).toBe(packageJson.version);
  expect(inspectFullBackup(await createFullBackup(APP_VERSION)).appVersion).toBe(packageJson.version);

  await db.delete();
});
