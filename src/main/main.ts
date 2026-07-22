import { app, BrowserWindow, ipcMain } from 'electron';
import path from 'node:path';
import { openTextFile, saveFile } from './ipc/fileDialogs';
import type { OpenTextFileRequest, SaveFileRequest } from '../shared/contracts';

ipcMain.handle('app:get-version', () => app.getVersion());
ipcMain.handle('file:save', (_event, request: SaveFileRequest) => saveFile(request));
ipcMain.handle('file:open-text', (_event, request: OpenTextFileRequest) => openTextFile(request));

app.whenReady().then(() => {
  const win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1080,
    minHeight: 720,
    webPreferences: {
      preload: path.join(__dirname, 'index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    void win.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    void win.loadFile(path.join(__dirname, '../dist/index.html'));
  }
});
