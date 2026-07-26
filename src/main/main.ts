import { app, BrowserWindow, ipcMain } from 'electron';
import path from 'node:path';
import { openTextFile, registerFileDialogHandlers, saveFile } from './ipc/fileDialogs';
import { resolveRendererTarget } from './rendererTarget';

ipcMain.handle('app:get-version', () => app.getVersion());
let mainWindow: BrowserWindow | undefined;
const rendererTarget = resolveRendererTarget({
  isPackaged: app.isPackaged,
  devServerUrl: process.env.VITE_DEV_SERVER_URL,
  bundledEntry: path.join(__dirname, '../dist/index.html')
});

registerFileDialogHandlers(ipcMain, {
  getExpectedWebContents: () => mainWindow?.webContents,
  getExpectedMainFrameUrl: () => rendererTarget.trustedUrl,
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

  if (rendererTarget.kind === 'url') {
    void mainWindow.loadURL(rendererTarget.url);
  } else {
    void mainWindow.loadFile(rendererTarget.filePath);
  }
});
