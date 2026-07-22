import { contextBridge, ipcRenderer } from 'electron';
import type { AppApi } from '../shared/contracts';

const api: AppApi = {
  getAppVersion: () => ipcRenderer.invoke('app:get-version'),
  saveFile: (request) => ipcRenderer.invoke('file:save', request),
  openTextFile: (request) => ipcRenderer.invoke('file:open-text', request)
};

contextBridge.exposeInMainWorld('appApi', api);
