'use strict';
// The only door between the app's own page and the app. The game's page doesn't get one.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desk', {
  act: (name, index) => ipcRenderer.invoke('act', String(name), Number.isInteger(index) ? index : null),
  onState: (fn) => { ipcRenderer.on('state', (_e, state) => fn(state)); },
});
