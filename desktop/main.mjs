// J-me as a desktop app: a small window that can stay on top of anything, a tray icon, two
// hotkeys, and the sound of this computer captured without a share dialog. The engine is the
// same one `npm start` runs, in a process of its own (desktop/host.ts); the window is its page.
//
//   npm run app
import { app, BrowserWindow, Menu, Tray, desktopCapturer, dialog, globalShortcut, ipcMain, nativeImage, session, shell, utilityProcess } from 'electron';
import path from 'node:path';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// Installed, the app's files are in an archive (app.asar) and the engine is one bundled file;
// from the J-me folder the engine's TypeScript runs as it is.
const ROOT = app.isPackaged ? app.getAppPath() : path.resolve(HERE, '..');
const ICON = path.join(ROOT, 'extension', 'icons', '128.png');
const HOTKEYS = { show: 'CommandOrControl+Shift+J', listen: 'CommandOrControl+Shift+L' };

app.setName('J-me');
// Settings, session logs and the window's place live in the user's app-data folder
// ($JME_DATA moves them, for a test run).
const DATA = process.env.JME_DATA || app.getPath('userData');
mkdirSync(DATA, { recursive: true });
const WINDOW_FILE = path.join(DATA, 'window.json');

let win = null;
let tray = null;
let host = null;
let origin = '';
let listening = false;
let quitting = false;
let state = { onTop: true, bounds: null };
try { state = { ...state, ...JSON.parse(readFileSync(WINDOW_FILE, 'utf8')) }; } catch {}
const saveState = () => { try { writeFileSync(WINDOW_FILE, JSON.stringify(state)); } catch {} };

const ours = (url) => !!origin && typeof url === 'string' && (url === origin || url.startsWith(origin + '/'));

function startHost() {
  return new Promise((resolve, reject) => {
    host = utilityProcess.fork(app.isPackaged ? path.join(HERE, 'dist', 'host.mjs') : path.join(HERE, 'host.ts'), [], {
      serviceName: 'J-me engine',
      stdio: 'inherit',
      env: { ...process.env, JME_DATA: DATA, JME_ROOT: ROOT },
    });
    host.once('message', (m) => (m && m.port ? resolve(m.port) : reject(new Error((m && m.error) || 'the engine did not start'))));
    host.once('exit', (code) => {
      host = null;
      reject(new Error(`the engine stopped (code ${code})`));
      if (!quitting && win) {
        dialog.showErrorBox('J-me', `The J-me engine stopped (code ${code}). J-me will close.`);
        app.quit();
      }
    });
  });
}

function toggleWindow() {
  if (!win) return;
  if (win.isVisible() && !win.isMinimized() && (win.isFocused() || state.onTop)) win.hide();
  else { win.show(); win.focus(); }
}

/** Flip the listen switch in the page. Run as a user gesture: capture needs one. */
function toggleListen() {
  if (!win) return;
  win.webContents.executeJavaScript('window.jmeToggleListen && window.jmeToggleListen()', true).catch(() => {});
}

function setOnTop(on) {
  state.onTop = !!on;
  // 'screen-saver' keeps it above a fullscreen video as well.
  win?.setAlwaysOnTop(state.onTop, 'screen-saver');
  saveState();
  buildTray();
}

function buildTray() {
  if (!tray) return;
  tray.setToolTip(listening ? 'J-me: listening' : 'J-me');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Show or hide J-me', accelerator: HOTKEYS.show, click: toggleWindow },
    { label: listening ? 'Stop listening' : 'Start listening', accelerator: HOTKEYS.listen, click: toggleListen },
    { label: 'Stay on top', type: 'checkbox', checked: state.onTop, click: (item) => { setOnTop(item.checked); win?.webContents.send('jme:window', { onTop: state.onTop }); } },
    { type: 'separator' },
    { label: 'Quit J-me', click: () => app.quit() },
  ]));
}

async function main() {
  const port = await startHost();
  origin = `http://127.0.0.1:${port}`;

  // The page may use the microphone and the computer's sound; nothing it embeds may.
  const ses = session.defaultSession;
  const ALLOWED = new Set(['media', 'display-capture', 'fullscreen', 'clipboard-sanitized-write']);
  ses.setPermissionRequestHandler((wc, permission, cb, details) => {
    const top = ours(details.requestingUrl ?? wc.getURL());
    cb(permission === 'fullscreen' ? true : top && ALLOWED.has(permission));
  });
  ses.setPermissionCheckHandler((_wc, permission, requestingOrigin) => permission === 'fullscreen' || (ours(requestingOrigin) && ALLOWED.has(permission)));
  // "This computer's sound": the system's loopback audio, no dialog. (Windows. Elsewhere the
  // request is refused and the page says so; the microphone works everywhere.)
  ses.setDisplayMediaRequestHandler((request, callback) => {
    if (!ours(request.securityOrigin) || process.platform !== 'win32') { callback({}); return; }
    desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } }).then(
      (sources) => callback(sources[0] ? { video: sources[0], audio: 'loopback' } : {}),
      () => callback({}),
    );
  });

  const b = state.bounds;
  win = new BrowserWindow({
    width: b?.width ?? 430,
    height: b?.height ?? 780,
    ...(b ? { x: b.x, y: b.y } : {}),
    minWidth: 320,
    minHeight: 360,
    title: 'J-me',
    icon: ICON,
    backgroundColor: '#0f1115',
    autoHideMenuBar: true,
    show: false,
    webPreferences: { preload: path.join(HERE, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.setMenuBarVisibility(false);
  if (state.onTop) win.setAlwaysOnTop(true, 'screen-saver');
  win.once('ready-to-show', () => win.show());
  // Links leave for the person's own browser; the window only ever shows J-me.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (ours(url)) return;
    e.preventDefault();
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
  });
  const remember = () => { if (win && !win.isMinimized() && !win.isFullScreen()) { state.bounds = win.getBounds(); saveState(); } };
  win.on('resized', remember);
  win.on('moved', remember);
  // Closing the window ends J-me: a listening tool should not keep running out of sight.
  win.on('closed', () => { win = null; app.quit(); });
  await win.loadURL(origin + '/');

  tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }));
  tray.on('click', toggleWindow);
  buildTray();
  globalShortcut.register(HOTKEYS.show, toggleWindow);
  globalShortcut.register(HOTKEYS.listen, toggleListen);
}

// The page's requests. Only J-me's own page is answered.
const fromOurs = (e) => ours(e.senderFrame?.url);
ipcMain.handle('jme:pick-folder', async (e) => {
  if (!fromOurs(e) || !win) return '';
  const r = await dialog.showOpenDialog(win, { title: 'Choose the folder of your documents', properties: ['openDirectory'] });
  return r.canceled || !r.filePaths[0] ? '' : r.filePaths[0];
});
ipcMain.handle('jme:get-window', (e) => (fromOurs(e) ? { onTop: state.onTop, hotkeys: { show: 'Ctrl+Shift+J', listen: 'Ctrl+Shift+L' } } : null));
ipcMain.handle('jme:set-on-top', (e, on) => { if (fromOurs(e)) setOnTop(on); return state.onTop; });
ipcMain.on('jme:listening', (e, on) => { if (fromOurs(e)) { listening = !!on; buildTray(); } });

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => { if (win) { win.show(); win.focus(); } });
  app.on('before-quit', () => { quitting = true; });
  app.on('will-quit', () => { globalShortcut.unregisterAll(); host?.kill(); });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(main).catch((e) => {
    console.error(e);
    dialog.showErrorBox('J-me could not start', e && e.message ? e.message : String(e));
    app.quit();
  });
}
