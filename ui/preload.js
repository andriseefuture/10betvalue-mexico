const { contextBridge, ipcRenderer } = require('electron');

// Expose protected methods that allow the renderer process to use
// the ipcRenderer without exposing the entire object
contextBridge.exposeInMainWorld('electronAPI', {
  loadSettings: () => ipcRenderer.invoke('load-settings'),
  saveSettings: (settings) => ipcRenderer.invoke('save-settings', settings),
  loadAccounts: () => ipcRenderer.invoke('load-accounts'),
  saveAccounts: (accounts) => ipcRenderer.invoke('save-accounts', accounts),
  startBot: () => ipcRenderer.send('start-bot'),
  stopBot: () => ipcRenderer.send('stop-bot'),
  onLog: (callback) => ipcRenderer.on('log', (event, data) => callback(data)),
  onBotStatus: (callback) => ipcRenderer.on('bot-status', (event, data) => callback(data)),
});


