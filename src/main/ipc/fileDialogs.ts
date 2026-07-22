import { dialog } from 'electron';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { MAX_OPEN_TEXT_FILE_BYTES, type FileResult, type OpenTextFileRequest, type OpenTextFileResult, type SaveFileRequest } from '../../shared/contracts';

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
  getSize: FileSizeReader
): Promise<OpenTextFileResult> {
  const filePath = selected.filePaths[0];
  if (selected.canceled || !filePath) return { canceled: true };

  if (await getSize(filePath) > MAX_OPEN_TEXT_FILE_BYTES) {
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
  const selected = await dialog.showOpenDialog({
    properties: ['openFile'],
    filters: request.filters
  });
  return openSelectedTextFile(selected, (filePath) => readFile(filePath, 'utf8'), async (filePath) => (await stat(filePath)).size);
}
