const { contextBridge, ipcRenderer } = require('electron');
const CH = ['changed', 'go', 'popup', 'toast', 'look', 'lang'];
contextBridge.exposeInMainWorld('czujka', {
  call: (name, ...args) => ipcRenderer.invoke('czujka', name, ...args),
  on: (ch, fn) => { if (CH.includes(ch)) ipcRenderer.on(ch, (_e, ...a) => fn(...a)); },
});
