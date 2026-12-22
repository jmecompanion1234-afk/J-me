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
  /** A newer J-me: { state: 'ready' | 'available', version }, when there is one. */
  onUpdate: (f) => ipcRenderer.on('jme:update', (_e, u) => f(u)),
  /** Install it now (Windows), or open the download page. */
  updateNow: () => ipcRenderer.send('jme:update-now'),
  /** Whether J-me asks for a newer version; resolves to what is now set. */
  setUpdates: (on) => ipcRenderer.invoke('jme:set-updates', !!on),
  /** Tell the shell whether J-me is listening (the tray shows it). */
  listening: (on) => ipcRenderer.send('jme:listening', !!on),
  /** Where a card's links open: 'inside' (the reader beside the cards) or 'browser'. */
  /** A native save dialog for a text; resolves to the path, or '' when cancelled. */
  /** A ten-second record of the room's page (labels and what changes), as text; '' with no page open. */
  inspectRoom: () => ipcRenderer.invoke('jme:inspect-room'),
  saveText: (name, text) => ipcRenderer.invoke('jme:save-text', String(name), String(text)),
  setLinks: (where) => ipcRenderer.invoke('jme:set-links', where),
  /** 'inside' or 'browser': where the hand-off to the person's AI opens */
  setAi: (where) => ipcRenderer.invoke('jme:set-ai', where),
  /** Open a link. kind 'ai' (a hand-off to the person's own AI) always goes to their browser. */
  openLink: (url, kind) => ipcRenderer.send('jme:open-link', String(url), kind === 'ai' || kind === 'own' ? kind : 'reader'),
  /** Open (or close) a page beside the cards that is not a card's link. */
  openPage: () => ipcRenderer.send('jme:open-page'),
  /** The reader: the web page shown beside the cards. */
  reader: {
    /** { open, side, panelW, url, title, canBack, canForward, loading } */
    onState: (f) => ipcRenderer.on('jme:reader', (_e, s) => f(s)),
    /** where on the page the web page is drawn: { x, y, width, height } */
    bounds: (rect) => ipcRenderer.send('jme:reader-bounds', rect),
    back: () => ipcRenderer.send('jme:reader-do', 'back'),
    forward: () => ipcRenderer.send('jme:reader-do', 'forward'),
    reload: () => ipcRenderer.send('jme:reader-do', 'reload'),
    external: () => ipcRenderer.send('jme:reader-do', 'external'),
    close: () => ipcRenderer.send('jme:reader-do', 'close'),
    /** bring another of the reader's pages to the front: 'room', 'link' or 'ai' */
    tab: (slot) => ipcRenderer.send('jme:reader-do', 'tab:' + String(slot)),
    /** go to an address, or search for words */
    go: (text) => ipcRenderer.send('jme:reader-go', String(text)),
    /** read the comments on the page (a chat, the replies under a live post) as requests */
    read: (on) => ipcRenderer.send('jme:reader-do', on ? 'read-on' : 'read-off'),
    /** new comments: [{ who, text }] */
    onComments: (f) => ipcRenderer.on('jme:comments', (_e, list) => f(list)),
    /** who the room's page shows as speaking, when it changes: handles, [] for nobody */
    onSpeaking: (f) => ipcRenderer.on('jme:speaking', (_e, who) => f(who)),
  },
});
