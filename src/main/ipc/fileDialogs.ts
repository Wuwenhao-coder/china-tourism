import { dialog } from 'electron';
import { readFile, stat, writeFile } from 'node:fs/promises';
import {
  MAX_BACKUP_FILE_BYTES,
  MAX_PLAN_FILE_BYTES,
  type FileFilter,
  type FileResult,
  type OpenTextFileRequest,
  type OpenTextFileResult,
  type SaveFileRequest
} from '../../shared/contracts';

const MAX_SAVE_FILE_BYTES = 50 * 1024 * 1024;
const MAX_FILTERS = 5;
const MAX_EXTENSIONS_PER_FILTER = 8;
const MAX_FILENAME_LENGTH = 120;
const OPEN_TEXT_OPERATIONS: Readonly<Record<OpenTextFileRequest['kind'], {
  filters: FileFilter[];
  maxBytes: number;
}>> = Object.freeze({
  plan: {
    filters: [
      { name: '旅游方案文件', extensions: ['tourplan'] },
      { name: '兼容旧版 JSON 方案', extensions: ['json'] }
    ],
    maxBytes: MAX_PLAN_FILE_BYTES
  },
  backup: {
    filters: [
      { name: '旅游核价全量备份', extensions: ['tourbackup'] },
      { name: '兼容旧版 JSON 备份', extensions: ['json'] }
    ],
    maxBytes: MAX_BACKUP_FILE_BYTES
  }
});

interface SaveDialogSelection {
  canceled: boolean;
  filePath?: string;
}

interface OpenDialogSelection {
  canceled: boolean;
  filePaths: string[];
}

type FileWriter = (path: string, data: Uint8Array) => Promise<unknown>;
type TextReader = (path: string) => Promise<string>;
type FileSizeReader = (path: string) => Promise<number>;

interface IpcMainRegistrar {
  handle(channel: string, handler: (event: unknown, request: unknown) => Promise<unknown>): void;
  removeHandler(channel: string): void;
}

interface FileDialogHandlerDependencies {
  getExpectedWebContents(): unknown;
  getExpectedMainFrameUrl(): string;
  saveFile(request: SaveFileRequest): Promise<FileResult>;
  openTextFile(request: OpenTextFileRequest): Promise<OpenTextFileResult>;
}

export async function writeSelectedFile(
  selected: SaveDialogSelection,
  data: Uint8Array,
  writer: FileWriter
): Promise<FileResult> {
  if (selected.canceled || !selected.filePath) return { canceled: true };

  await writer(selected.filePath, data);
  return { canceled: false, filePath: selected.filePath };
}

export async function openSelectedTextFile(
  selected: OpenDialogSelection,
  reader: TextReader,
  getSize: FileSizeReader,
  maxBytes: number
): Promise<OpenTextFileResult> {
  const filePath = selected.filePaths[0];
  if (selected.canceled || !filePath) return { canceled: true };

  if (await getSize(filePath) > maxBytes) {
    throw new Error('文件过大或内容异常');
  }

  return { canceled: false, filePath, text: await reader(filePath) };
}

export async function saveFile(request: SaveFileRequest): Promise<FileResult> {
  const selected = await dialog.showSaveDialog({
    defaultPath: request.defaultName,
    filters: request.filters
  });
  return writeSelectedFile(selected, request.data, writeFile);
}

export async function openTextFile(request: OpenTextFileRequest): Promise<OpenTextFileResult> {
  const operation = OPEN_TEXT_OPERATIONS[request.kind];
  const selected = await dialog.showOpenDialog({
    properties: ['openFile'],
    filters: operation.filters
  });
  return openSelectedTextFile(
    selected,
    (filePath) => readFile(filePath, 'utf8'),
    async (filePath) => (await stat(filePath)).size,
    operation.maxBytes
  );
}

export function registerFileDialogHandlers(
  ipcMain: IpcMainRegistrar,
  dependencies: FileDialogHandlerDependencies
): void {
  ipcMain.removeHandler('file:save');
  ipcMain.removeHandler('file:open-text');

  ipcMain.handle('file:save', async (event, request) => {
    assertTrustedMainFrame(event, dependencies);
    assertSaveFileRequest(request);
    return dependencies.saveFile(request);
  });
  ipcMain.handle('file:open-text', async (event, request) => {
    assertTrustedMainFrame(event, dependencies);
    assertOpenTextFileRequest(request);
    return dependencies.openTextFile(request);
  });
}

function assertTrustedMainFrame(event: unknown, dependencies: Pick<FileDialogHandlerDependencies, 'getExpectedWebContents' | 'getExpectedMainFrameUrl'>): void {
  if (!isTrustedMainFrame(event, dependencies)) {
    throw new Error('无权访问本机文件功能');
  }
}

function isTrustedMainFrame(event: unknown, dependencies: Pick<FileDialogHandlerDependencies, 'getExpectedWebContents' | 'getExpectedMainFrameUrl'>): boolean {
  if (!isRecord(event) || !isRecord(event.senderFrame)) return false;

  const expectedContents = dependencies.getExpectedWebContents();
  if (!isRecord(expectedContents) || event.sender !== expectedContents || !isRecord(expectedContents.mainFrame)) return false;

  const senderFrame = event.senderFrame;
  const expectedFrame = expectedContents.mainFrame;
  return senderFrame.parent === null
    && typeof senderFrame.frameTreeNodeId === 'number'
    && senderFrame.frameTreeNodeId === expectedFrame.frameTreeNodeId
    && typeof senderFrame.url === 'string'
    && matchesExpectedRendererUrl(senderFrame.url, dependencies.getExpectedMainFrameUrl());
}

function matchesExpectedRendererUrl(actual: string, expected: string): boolean {
  try {
    const actualUrl = new URL(actual);
    const expectedUrl = new URL(expected);
    return expectedUrl.protocol === 'file:'
      ? actualUrl.href === expectedUrl.href
      : actualUrl.origin === expectedUrl.origin;
  } catch {
    return false;
  }
}

function assertSaveFileRequest(value: unknown): asserts value is SaveFileRequest {
  if (!isRecord(value) || !isPlainFilename(value.defaultName) || !isFileFilters(value.filters) || !isBoundedBinary(value.data)) {
    throw new Error('文件请求无效');
  }
}

function assertOpenTextFileRequest(value: unknown): asserts value is OpenTextFileRequest {
  if (
    !isRecord(value) ||
    Object.keys(value).length !== 1 ||
    (value.kind !== 'plan' && value.kind !== 'backup')
  ) {
    throw new Error('文件请求无效');
  }
}

function isPlainFilename(value: unknown): value is string {
  return typeof value === 'string'
    && value.length > 0
    && value.length <= MAX_FILENAME_LENGTH
    && value.trim() === value
    && value !== '.'
    && value !== '..'
    && !/[<>:"/\\|?*\u0000-\u001F]/.test(value);
}

function isFileFilters(value: unknown): value is FileFilter[] {
  return Array.isArray(value)
    && value.length > 0
    && value.length <= MAX_FILTERS
    && value.every((filter) => isRecord(filter)
      && typeof filter.name === 'string'
      && filter.name.trim() === filter.name
      && filter.name.length > 0
      && filter.name.length <= 80
      && !/[\u0000-\u001F]/.test(filter.name)
      && Array.isArray(filter.extensions)
      && filter.extensions.length > 0
      && filter.extensions.length <= MAX_EXTENSIONS_PER_FILTER
      && filter.extensions.every((extension) => typeof extension === 'string' && /^[A-Za-z0-9]{1,10}$/.test(extension)));
}

function isBoundedBinary(value: unknown): value is Uint8Array {
  return value instanceof Uint8Array && value.byteLength > 0 && value.byteLength <= MAX_SAVE_FILE_BYTES;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
