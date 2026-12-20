const { contextBridge, ipcRenderer } = require('electron');
const CH = ['changed', 'go', 'popup', 'toast', 'look'];
contextBridge.exposeInMainWorld('czujka', {
  call: async (name, ...args) => { const r = await ipcRenderer.invoke('czujka', name, ...args); if (!r.ok) throw new Error(r.error); return r.value; },
  on: (ch, fn) => { if (CH.includes(ch)) ipcRenderer.on(ch, (_e, ...a) => fn(...a)); },
});
