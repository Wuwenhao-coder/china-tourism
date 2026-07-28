import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { resolveRendererTarget } from '../../../src/main/rendererTarget';

const bundledEntry = path.join('C:\\', 'Program Files', 'Tour Pricing', 'resources', 'app.asar', 'dist', 'index.html');

describe('resolveRendererTarget', () => {
  it('ignores a development-server environment variable in a packaged process', () => {
    const target = resolveRendererTarget({
      isPackaged: true,
      devServerUrl: 'https://attacker.example/renderer',
      bundledEntry
    });

    expect(target).toEqual({
      kind: 'file',
      trustedUrl: pathToFileURL(bundledEntry).href,
      filePath: bundledEntry
    });
  });

  it.each([
    'https://attacker.example:5173',
    'http://localhost.example:5173',
    'file:///tmp/fake-index.html',
    'javascript:alert(1)',
    'not a url'
  ])('rejects a non-loopback development renderer URL: %s', (devServerUrl) => {
    expect(() => resolveRendererTarget({
      isPackaged: false,
      devServerUrl,
      bundledEntry
    })).toThrow('Development renderer URL must be an explicit loopback HTTP(S) URL');
  });

  it.each([
    'http://localhost:5173',
    'http://127.0.0.1:5173/app',
    'https://[::1]:5173'
  ])('accepts an explicit loopback development renderer URL: %s', (devServerUrl) => {
    expect(resolveRendererTarget({
      isPackaged: false,
      devServerUrl,
      bundledEntry
    })).toEqual({
      kind: 'url',
      trustedUrl: new URL(devServerUrl).href,
      url: new URL(devServerUrl).href
    });
  });
});
