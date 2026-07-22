import { app, BrowserWindow, ipcMain } from 'electron';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { openTextFile, registerFileDialogHandlers, saveFile } from './ipc/fileDialogs';

ipcMain.handle('app:get-version', () => app.getVersion());
let mainWindow: BrowserWindow | undefined;
const rendererEntryUrl = process.env.VITE_DEV_SERVER_URL ?? pathToFileURL(path.join(__dirname, '../dist/index.html')).href;

registerFileDialogHandlers(ipcMain, {
  getExpectedWebContents: () => mainWindow?.webContents,
  getExpectedMainFrameUrl: () => rendererEntryUrl,
  saveFile,
  openTextFile
});

app.whenReady().then(() => {
  mainWindow = new BrowserWindow({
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

  mainWindow.on('closed', () => { mainWindow = undefined; });

  if (process.env.VITE_DEV_SERVER_URL) {
    void mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }
});
