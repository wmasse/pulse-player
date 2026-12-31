// The small set of things the page is allowed to ask the app to do.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('player', {
  onMedia: cb => ipcRenderer.on('media', (_e, m) => cb(m)),
  onMode: cb => ipcRenderer.on('mode', (_e, m) => cb(m)),
  onKey: cb => ipcRenderer.on('key', (_e, k) => cb(k)),
  setMode: m => ipcRenderer.send('mode', m),
  control: c => ipcRenderer.send('control', c),
  window: a => ipcRenderer.send('window', a),
  baseVol: v => ipcRenderer.send('basevol', v),
  lib: { list: () => ipcRenderer.invoke('lib:list'), add: kind => ipcRenderer.invoke('lib:add', kind), read: p => ipcRenderer.invoke('lib:read', p) }
});
