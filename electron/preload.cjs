const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('rigview', {
  isElectron: true,
  platform: process.platform,
  onFrames: (cb) => ipcRenderer.on('dmx:frames', (_e, frames) => cb(frames)),
  onStatus: (cb) => ipcRenderer.on('dmx:status', (_e, s) => cb(s)),
  onMenu: (cb) => ipcRenderer.on('menu', (_e, c) => cb(c)),
  onRequestClose: (cb) => ipcRenderer.on('app:request-close', () => cb()),
  configureDmx: (cfg) => ipcRenderer.invoke('dmx:configure', cfg),
  setSacnUniverses: (list) => ipcRenderer.invoke('dmx:sacnUniverses', list),
  interfaces: () => ipcRenderer.invoke('dmx:interfaces'),
  openFile: () => ipcRenderer.invoke('file:open'),
  importFile: (opts) => ipcRenderer.invoke('file:import', opts),
  saveFile: (args) => ipcRenderer.invoke('file:save', args),
  exportFile: (args) => ipcRenderer.invoke('file:export', args),
  confirmClose: () => ipcRenderer.invoke('app:confirmClose'),
  setTitle: (t) => ipcRenderer.invoke('app:setTitle', t),
  openExternal: (u) => ipcRenderer.invoke('app:openExternal', u),
});
