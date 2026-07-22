export interface FileFilter {
  name: string;
  extensions: string[];
}

export interface SaveFileRequest {
  defaultName: string;
  filters: FileFilter[];
  data: Uint8Array;
}

export interface OpenTextFileRequest {
  filters: FileFilter[];
}

export interface FileResult {
  canceled: boolean;
  filePath?: string;
}

export interface OpenTextFileResult extends FileResult {
  text?: string;
}

export const MAX_OPEN_TEXT_FILE_BYTES = 5 * 1024 * 1024;

export interface AppApi {
  getAppVersion(): Promise<string>;
  saveFile(request: SaveFileRequest): Promise<FileResult>;
  openTextFile(request: OpenTextFileRequest): Promise<OpenTextFileResult>;
}

declare global {
  interface Window {
    appApi: AppApi;
  }
}
