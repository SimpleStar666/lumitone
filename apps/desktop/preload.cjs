const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('lumitone', Object.freeze({
  isDesktop: true,
  platform: process.platform,
  version: '1.0.0',
  saveImage: (payload) => ipcRenderer.invoke('lumitone:save-image', payload),
}));