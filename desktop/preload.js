const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('chronote', {
 startMove: point => ipcRenderer.send('move-start', point),
 move: point => ipcRenderer.send('move-update', point),
 endMove: dragged => ipcRenderer.send('move-end', dragged),
 toggle: () => ipcRenderer.send('toggle'),
 menu: () => ipcRenderer.send('menu'),
 onStatus: callback => ipcRenderer.on('status', (_event, state, message) => callback(state, message)),
 onCaptureState: callback => ipcRenderer.on('capture-state', (_event, state) => callback(state))
});
