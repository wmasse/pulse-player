// The small set of things the page is allowed to ask the app to do.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('player', {
  onMedia: cb => ipcRenderer.on('media', (_e, m) => cb(m)),
  onMode: cb => ipcRenderer.on('mode', (_e, m) => cb(m)),
  onKey: cb => ipcRenderer.on('key', (_e, k) => cb(k)),
  setMode: m => ipcRenderer.send('mode', m),
  control: c => ipcRenderer.send('control', c),
  window: a => ipcRenderer.send('window', a)
});
