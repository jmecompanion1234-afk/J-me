// The few things the J-me page asks the desktop shell for. Everything else goes over the
// engine's WebSocket, the same as in a browser.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('jmeDesktop', {
  platform: process.platform,
  /** A native folder dialog; resolves to the path, or '' when cancelled. */
  pickFolder: () => ipcRenderer.invoke('jme:pick-folder'),
  /** { onTop, hotkeys: { show, listen } } */
  getWindow: () => ipcRenderer.invoke('jme:get-window'),
  setOnTop: (on) => ipcRenderer.invoke('jme:set-on-top', !!on),
  /** The tray changed something about the window. */
  onWindow: (f) => ipcRenderer.on('jme:window', (_e, w) => f(w)),
  /** Tell the shell whether J-me is listening (the tray shows it). */
  listening: (on) => ipcRenderer.send('jme:listening', !!on),
});
