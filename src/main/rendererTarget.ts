import { pathToFileURL } from 'node:url';

export type RendererTarget =
  | { kind: 'file'; trustedUrl: string; filePath: string }
  | { kind: 'url'; trustedUrl: string; url: string };

interface ResolveRendererTargetOptions {
  isPackaged: boolean;
  devServerUrl?: string;
  bundledEntry: string;
}

export function resolveRendererTarget({
  isPackaged,
  devServerUrl,
  bundledEntry
}: ResolveRendererTargetOptions): RendererTarget {
  if (!isPackaged && devServerUrl !== undefined) {
    const url = parseLoopbackDevelopmentUrl(devServerUrl);
    return { kind: 'url', trustedUrl: url.href, url: url.href };
  }

  return {
    kind: 'file',
    trustedUrl: pathToFileURL(bundledEntry).href,
    filePath: bundledEntry
  };
}

function parseLoopbackDevelopmentUrl(value: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('Development renderer URL must be an explicit loopback HTTP(S) URL');
  }

  const loopbackHosts = new Set(['localhost', '127.0.0.1', '[::1]']);
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    !loopbackHosts.has(url.hostname.toLowerCase()) ||
    url.username !== '' ||
    url.password !== ''
  ) {
    throw new Error('Development renderer URL must be an explicit loopback HTTP(S) URL');
  }

  return url;
}
