// J-me as a desktop app: a small window that can stay on top of anything, a tray icon, two
// hotkeys, and the sound of this computer captured without a share dialog. The engine is the
// same one `npm start` runs, in a process of its own (desktop/host.ts); the window is its page.
//
//   npm run app
import { app, BrowserWindow, Menu, Tray, WebContentsView, screen, desktopCapturer, dialog, globalShortcut, ipcMain, nativeImage, session, shell, systemPreferences, utilityProcess } from 'electron';
import path from 'node:path';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// Installed, the app's files are in an archive (app.asar) and the engine is one bundled file;
// from the J-me folder the engine's TypeScript runs as it is.
const ROOT = app.isPackaged ? app.getAppPath() : path.resolve(HERE, '..');
const ICON = path.join(ROOT, 'extension', 'icons', '128.png');
// The menu-bar icon on a Mac: the chevron alone, black on nothing, as a template image, which
// the system draws light or dark to suit the menu bar (and the @2x file beside it for Retina).
const TRAY_TEMPLATE = path.join(ROOT, 'desktop', 'resources', 'trayTemplate.png');
const HOTKEYS = { show: 'CommandOrControl+Shift+J', listen: 'CommandOrControl+Shift+L' };
const MAC = process.platform === 'darwin';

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
let state = { onTop: true, bounds: null, links: 'inside', ai: 'inside', page: 'https://x.com', updates: true };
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
  // On a Mac a fullscreen video is a space of its own, and a window is seen there only if it may
  // show on every space (without turning the app into a menu-bar-only one, which would lose the
  // Dock icon: skipTransformProcessType).
  if (MAC) win?.setVisibleOnAllWorkspaces(state.onTop, { visibleOnFullScreen: true, skipTransformProcessType: true });
  saveState();
  buildTray();
}

// ---- the reader: a card's link shown beside the cards, in the same window ----
// The window widens to make room (towards the middle of the screen, so the cards stay where
// they are) and goes back when the page is closed. The page runs apart from J-me: its own
// session, no access to the shell, the microphone or the computer's sound.
const READER_PARTITION = 'persist:jme-reader';
const web = (url) => typeof url === 'string' && /^https?:\/\//i.test(url);
let reader = null;
// The reader holds up to three pages at once, each in a tab of its own, so one does not push
// another out: the room (the page opened with the globe: X, a chat), a card's link or video,
// and the hand-off to the person's AI. A page keeps running while another tab is in front (a
// video goes on playing; the room's comments go on being read).
const SLOTS = ['room', 'link', 'ai'];

function sendReader() {
  if (!win || win.isDestroyed()) return;
  if (!reader) { win.webContents.send('jme:reader', { open: false }); return; }
  const wc = reader.view.webContents;
  win.webContents.send('jme:reader', {
    open: true, side: reader.side, panelW: reader.panelW, url: wc.getURL() || reader.url, title: wc.getTitle(),
    canBack: wc.navigationHistory.canGoBack(), canForward: wc.navigationHistory.canGoForward(), loading: wc.isLoading(),
    reading: !!reading && reading.view === reader.view,
    slot: reader.slot,
    tabs: SLOTS.filter((s) => reader.tabs[s]).map((s) => ({ slot: s, title: reader.tabs[s].webContents.getTitle(), active: s === reader.slot, reading: !!reading && reading.view === reader.tabs[s] })),
  });
}

// The room's page is drawn as on a full-width browser. Sites lay themselves out by the width
// they are given, and beside the cards there is less of it: X drops its side column (where the
// live Spaces are listed) below about 1000 points. So the room is drawn a little smaller, as if
// it had 1100 across, and never below three quarters of its size.
const ROOM_WIDTH = 1100;
function fitRoom() {
  if (!reader || !reader.tabs.room) return;
  const w = reader.full ? win.getContentSize()[0] : reader.hole ? reader.hole.width : 0;
  if (!w) return;
  const zoom = w >= ROOM_WIDTH ? 1 : Math.max(0.75, w / ROOM_WIDTH);
  const wc = reader.tabs.room.webContents;
  if (Math.abs(wc.getZoomFactor() - zoom) > 0.005) wc.setZoomFactor(zoom);
}

function placeReader() {
  if (!reader || !win) return;
  fitRoom();
  for (const s of SLOTS) { const v = reader.tabs[s]; if (v) v.setVisible(v === reader.view); }
  if (reader.full) { const [w, h] = win.getContentSize(); reader.view.setBounds({ x: 0, y: 0, width: w, height: h }); }
  else if (reader.hole) reader.view.setBounds(reader.hole);
}

/** One page of the reader: apart from J-me, in the reader's own session. */
function readerView() {
  const view = new WebContentsView({ webPreferences: { partition: READER_PARTITION, sandbox: true, contextIsolation: true, nodeIntegration: false } });
  const wc = view.webContents;
  // Some sites turn away anything that does not look like a plain browser.
  wc.setUserAgent(wc.getUserAgent().replace(/\s(Electron|J-me|j-me)\/\S+/g, ''));
  wc.setWindowOpenHandler(({ url: u }) => { if (web(u) && !ours(u)) void wc.loadURL(u).catch(() => {}); return { action: 'deny' }; });
  const stay = (e, u) => { if (!web(u) || ours(u)) e.preventDefault(); };
  wc.on('will-navigate', stay);
  wc.on('will-redirect', stay);
  for (const ev of ['did-navigate', 'did-navigate-in-page', 'page-title-updated', 'did-start-loading', 'did-stop-loading']) wc.on(ev, sendReader);
  // another page: what is already on it is not a new comment
  for (const ev of ['did-navigate', 'did-navigate-in-page']) wc.on(ev, () => { if (reading && reading.view === view) reading.primed = false; });
  // (a page's size is kept by the site it is on, so it is set again when the page changes)
  for (const ev of ['did-navigate', 'did-finish-load']) wc.on(ev, fitRoom);
  wc.on('enter-html-full-screen', () => { if (reader && reader.view === view) { reader.full = true; placeReader(); } });
  wc.on('leave-html-full-screen', () => { if (reader && reader.view === view) { reader.full = false; placeReader(); } });
  return view;
}

/** Show a page in the reader, in its tab. With no address, the tab is only brought to the front. */
function openReader(url, slot = 'link') {
  if (!win || (url && (!web(url) || ours(url)))) return;
  if (!reader) {
    if (!url) return;
    const fixed = win.isMaximized() || win.isFullScreen();
    const b = win.getBounds();
    const area = screen.getDisplayMatching(b).workArea;
    let panelW = win.getContentBounds().width;
    let side = 'right';
    if (fixed) panelW = Math.min(panelW, Math.max(320, Math.round(b.width / 3)));
    else {
      const readerW = Math.max(380, Math.min(920, area.width - b.width));
      side = b.x + b.width / 2 > area.x + area.width / 2 ? 'left' : 'right';
      const width = Math.min(b.width + readerW, area.width);
      const x = Math.max(area.x, Math.min(side === 'left' ? b.x - readerW : b.x, area.x + area.width - width));
      win.setBounds({ x, y: b.y, width, height: b.height });
    }
    const wide = win.getBounds();
    reader = { view: null, slot, tabs: {}, side, panelW, url, hole: null, full: false, fixed, before: b, wide };
  }
  let view = reader.tabs[slot];
  if (!view) {
    if (!url) return;
    view = reader.tabs[slot] = readerView();
    win.contentView.addChildView(view);
    view.setBounds({ x: 0, y: 0, width: 0, height: 0 });
  }
  reader.view = view;
  reader.slot = slot;
  reader.full = false;
  if (url) { reader.url = url; void view.webContents.loadURL(url).catch(() => {}); }
  placeReader();
  sendReader();
  win.show();
}

/** Close one tab; the reader closes with its last one. */
function closeTab(slot) {
  if (!reader) return;
  const view = reader.tabs[slot];
  if (!view) return;
  const left = SLOTS.filter((s) => s !== slot && reader.tabs[s]);
  if (!left.length) { closeReader(); return; }
  if (reading && reading.view === view) setReading(false);
  if (slot === 'room') { const at = view.webContents.getURL(); if (web(at)) { state.page = at; saveState(); } }
  delete reader.tabs[slot];
  if (win && !win.isDestroyed()) win.contentView.removeChildView(view);
  view.webContents.close();
  if (reader.view === view) openReader('', left[0]);
  else sendReader();
}

function closeReader() {
  if (!reader) return;
  setReading(false);
  const room = reader.tabs.room;
  const at = room ? room.webContents.getURL() : '';
  if (web(at)) { state.page = at; saveState(); }
  const { tabs, side, fixed, before, wide } = reader;
  reader = null;
  const views = SLOTS.map((s) => tabs[s]).filter(Boolean);
  if (win && !win.isDestroyed()) {
    for (const view of views) win.contentView.removeChildView(view);
    if (!fixed && !win.isMaximized() && !win.isFullScreen()) {
      // Back exactly where it was; or, if the window was moved or resized meanwhile, the cards
      // go back to the width they had, where they are now.
      const c = win.getBounds();
      const untouched = c.x === wide.x && c.y === wide.y && c.width === wide.width && c.height === wide.height;
      win.setBounds(untouched ? before : { x: side === 'left' ? c.x + c.width - before.width : c.x, y: c.y, width: before.width, height: c.height });
      state.bounds = win.getBounds();
      saveState();
    }
  }
  for (const view of views) view.webContents.close();
  sendReader();
}

// ---- reading the chat on the reader's page ----
// With the switch on, the comments on the page in the reader (the replies under a live post on
// X) are read every few seconds, and the new ones go to J-me: a song asked for becomes a
// request card, a question a question card. Only what is on the person's own screen is read,
// and only while the switch is on; what was there when it was switched on is not counted.
const READ_PAGE = `(() => {
  const out = [];
  for (const a of document.querySelectorAll('article[data-testid="tweet"]')) {
    const link = a.querySelector('a[href*="/status/"]');
    const text = a.querySelector('[data-testid="tweetText"]');
    const user = a.querySelector('[data-testid="User-Name"] a[href^="/"]');
    if (link && text) out.push({ id: link.getAttribute('href'), who: user ? user.getAttribute('href').slice(1) : '', text: text.innerText });
  }
  return out;
})()`;
// Who is talking in the room, as its page shows it: the handles of the people in the room's
// panel beside whom the page is drawing its moving sound mark. Asked a few times a second while
// the room is open; only a change is passed on. null: the page has no room on it.
const READ_SPEAKERS = `(() => {
  const dock = document.querySelector('[data-testid^="SpaceDock"]');
  if (!dock) return null;
  const SEL = '[data-testid^="UserAvatar-Container-"]';
  const out = [];
  for (const a of dock.querySelectorAll(SEL)) {
    let cell = a;
    while (cell.parentElement && cell.parentElement !== dock && cell.parentElement.querySelectorAll(SEL).length === 1) cell = cell.parentElement;
    if (!cell.querySelector('canvas')) continue;
    const h = a.getAttribute('data-testid').slice(21);
    if (/^[A-Za-z0-9_]{1,15}$/.test(h) && !out.includes(h)) out.push(h);
  }
  return out.slice(0, 6);
})()`;
let spoke = '[]', asking = false;
setInterval(async () => {
  if (asking || !win || win.isDestroyed()) return;
  const room = reader && reader.tabs.room;
  let who = [];
  if (room) {
    asking = true;
    try { const got = await room.webContents.executeJavaScript(READ_SPEAKERS, true); if (Array.isArray(got)) who = got.filter((h) => typeof h === 'string'); } catch {}
    asking = false;
  }
  const now = JSON.stringify(who);
  if (now === spoke || !win || win.isDestroyed()) return;
  spoke = now;
  win.webContents.send('jme:speaking', who);
}, 500);

let reading = null;
async function readOnce() {
  if (!reader || !reading || reading.busy) return;
  const from = reading.view;
  reading.busy = true;
  let found = [];
  try { found = await from.webContents.executeJavaScript(READ_PAGE, true); } catch {}
  if (!reading) return;
  reading.busy = false;
  const fresh = [];
  for (const c of Array.isArray(found) ? found : []) {
    if (!c || typeof c.id !== 'string' || reading.seen.has(c.id)) continue;
    reading.seen.add(c.id);
    if (reading.primed) fresh.push({ who: String(c.who || '').slice(0, 40), text: String(c.text || '').slice(0, 300) });
  }
  reading.primed = true;
  if (fresh.length && win && !win.isDestroyed()) win.webContents.send('jme:comments', fresh);
}
function setReading(on) {
  if (on && reading && reader && reading.view !== reader.view) { clearInterval(reading.timer); reading = null; }   // it moves to the page in front
  if (!!reading === !!on) return;
  if (reading) { clearInterval(reading.timer); reading = null; }
  else if (reader) { reading = { view: reader.view, seen: new Set(), primed: false, busy: false, timer: setInterval(readOnce, 3000) }; void readOnce(); }
  sendReader();
}

/** What was typed in the reader's address line: an address, or words to search for. */
function toUrl(text) {
  const t = String(text || '').trim();
  if (!t) return '';
  if (web(t)) return t;
  if (/^[^\s/]+\.[a-z]{2,}(\/\S*)?$/i.test(t)) return 'https://' + t;
  return 'https://duckduckgo.com/?q=' + encodeURIComponent(t);
}

/** Hand a page to the person's own browser, and step out of its way: a window that stays on
 *  top would cover the page that was just asked for. J-me goes back on top when it is next used. */
function outside(url) {
  if (win && !win.isDestroyed() && state.onTop) {
    win.setAlwaysOnTop(false);
    win.once('focus', () => { if (state.onTop) win.setAlwaysOnTop(true, 'screen-saver'); });
  }
  void shell.openExternal(url);
}

/** A link from a card. It opens beside the cards, and so does a hand-off to the person's AI
 *  (they sign in there once, and it is kept): the window stays on top, so a browser behind it
 *  would not be seen. A link marked as their own (a song on Spotify, which their browser hands
 *  to the app) goes to their browser, and so does everything when they prefer that. */
function openLink(url, kind) {
  if (!web(url) || ours(url)) return;
  if (kind === 'own' || state.links === 'browser' || (kind === 'ai' && state.ai === 'browser')) outside(url);
  else openReader(url, kind === 'ai' ? 'ai' : 'link');
}

// ---- a newer J-me ----
// The installed app asks GitHub, where the releases are, whether there is a newer one: when it
// starts and every six hours after. On Windows the new installer is fetched in the background
// and runs when J-me is closed, so the next opening is the new version; the page shows a line
// with a button to do it now. Elsewhere (a Mac's own updater takes only an app signed with a
// certificate from Apple) the line says there is one and opens the download page. Only the
// request for the release goes out. Settings can switch the asking off.
const RELEASES = 'https://github.com/jmecompanion1234-afk/J-me/releases/latest';
const LATEST = 'https://api.github.com/repos/jmecompanion1234-afk/J-me/releases/latest';
let update = null; // { state: 'ready' (fetched, installs on closing) | 'available' (to download by hand), version }
let updater = null;
const sendUpdate = () => { if (win && !win.isDestroyed()) win.webContents.send('jme:update', update); };
/** Is version a later than b? Numbers between the dots, compared in turn. */
const later = (a, b) => {
  const n = (v) => String(v).replace(/^v/, '').split('.').map((x) => parseInt(x, 10) || 0);
  const [x, y] = [n(a), n(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); }
  return false;
};
async function checkUpdates() {
  // ($JME_UPDATE_URL: a folder of installers served somewhere else, for a test)
  const feed = process.env.JME_UPDATE_URL;
  if (!state.updates || (!app.isPackaged && !feed) || (update && update.state === 'ready')) return;
  try {
    if (process.platform === 'win32') {
      if (!updater) {
        updater = (await import('electron-updater')).default.autoUpdater;
        updater.autoDownload = true;
        updater.autoInstallOnAppQuit = true;
        if (feed) { updater.setFeedURL({ provider: 'generic', url: feed }); updater.forceDevUpdateConfig = true; }
        updater.on('update-downloaded', (info) => { update = { state: 'ready', version: info.version }; sendUpdate(); });
        updater.on('error', (e) => console.error('update:', e && e.message ? e.message : e));
      }
      await updater.checkForUpdates();
    } else {
      const res = await fetch(feed || LATEST, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'J-me' } });
      if (!res.ok) return;
      const tag = (await res.json()).tag_name;
      if (tag && later(tag, app.getVersion())) { update = { state: 'available', version: String(tag).replace(/^v/, '') }; sendUpdate(); }
    }
  } catch (e) {
    console.error('update:', e && e.message ? e.message : e);
  }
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
  // What the window embeds (a video player) turns away anything that does not look like a plain browser.
  ses.setUserAgent(ses.getUserAgent().replace(/\s(Electron|J-me|j-me)\/\S+/g, ''));
  const ALLOWED = new Set(['media', 'display-capture', 'fullscreen', 'clipboard-sanitized-write']);
  ses.setPermissionRequestHandler((wc, permission, cb, details) => {
    const top = ours(details.requestingUrl ?? wc.getURL());
    const ok = permission === 'fullscreen' ? true : top && ALLOWED.has(permission);
    // A Mac asks the person itself, once, before an app may hear the microphone.
    if (ok && MAC && permission === 'media' && (details.mediaTypes ?? []).includes('audio')) {
      systemPreferences.askForMediaAccess('microphone').then((yes) => cb(yes), () => cb(false));
      return;
    }
    cb(ok);
  });
  ses.setPermissionCheckHandler((_wc, permission, requestingOrigin) => permission === 'fullscreen' || (ours(requestingOrigin) && ALLOWED.has(permission)));
  // "This computer's sound": the system's loopback audio, with no share dialog. Windows gives it
  // freely. A Mac (14.2 or later) asks the person once, under Screen & System Audio Recording,
  // and gives nothing until they agree. Elsewhere the request is refused and the page says so;
  // the microphone works everywhere.
  ses.setDisplayMediaRequestHandler((request, callback) => {
    if (!ours(request.securityOrigin) || (process.platform !== 'win32' && !MAC)) { callback({}); return; }
    // (with video asked for and none given, the callback itself throws; the page is told no either way)
    const give = (streams) => { try { callback(streams); } catch (e) { console.error('system sound:', e && e.message ? e.message : e); } };
    if (MAC) {
      // A Mac: the page has to ask for a picture too (a browser insists on one), and a picture of
      // the screen needs the Screen Recording permission, which a fresh install does not have
      // (desktopCapturer then has no screen to give, and the request fails). The page's own frame
      // is a picture that needs no permission, and it is thrown away at once; the sound is the
      // system's loopback. The page is sandboxed and its frame may be gone by now: then nothing.
      give(request.frame ? { video: request.frame, audio: 'loopback' } : {});
      return;
    }
    desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } }).then(
      (sources) => give(sources[0] ? { video: sources[0], audio: 'loopback' } : {}),
      () => give({}),
    );
  });

  // The reader's pages get nothing but fullscreen (for a video), and a download goes to the
  // person's browser, which knows where they keep their files.
  const rses = session.fromPartition(READER_PARTITION);
  rses.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === 'fullscreen'));
  rses.setPermissionCheckHandler((_wc, permission) => permission === 'fullscreen');
  rses.on('will-download', (e, item) => { e.preventDefault(); const u = item.getURL(); if (web(u)) outside(u); });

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
    // On a Mac only a panel (NSWindowStyleMaskNonactivatingPanel, the kind Spotlight is) is drawn
    // over another app's fullscreen video; an ordinary window is hidden under it however it is
    // levelled, unless the app gives up its Dock icon. A panel keeps the icon and takes typing.
    ...(MAC ? { type: 'panel' } : {}),
  });
  win.setMenuBarVisibility(false);
  if (state.onTop) win.setAlwaysOnTop(true, 'screen-saver');
  if (MAC && state.onTop) win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  win.once('ready-to-show', () => win.show());
  // The window's own page only ever shows J-me: a link goes to the reader beside the cards, or
  // to the person's own browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    openLink(url, 'reader');
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (ours(url)) return;
    e.preventDefault();
    openLink(url, 'reader');
  });
  // (with the reader open the window is wider than it should come back as)
  const remember = () => { if (win && !reader && !win.isMinimized() && !win.isFullScreen()) { state.bounds = win.getBounds(); saveState(); } };
  win.on('resized', remember);
  win.on('moved', remember);
  // Closing the window ends J-me: a listening tool should not keep running out of sight.
  win.on('closed', () => { win = null; reader = null; app.quit(); });
  await win.loadURL(origin + '/');
  // `npm run app -- --demo`: the window opens and the demo starts playing.
  if (process.argv.includes('--demo')) setTimeout(() => win?.webContents.executeJavaScript('window.jmeDemo && window.jmeDemo()', true).catch(() => {}), 2500);

  tray = new Tray(MAC ? nativeImage.createFromPath(TRAY_TEMPLATE) : nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }));
  tray.on('click', toggleWindow);
  buildTray();
  globalShortcut.register(HOTKEYS.show, toggleWindow);
  globalShortcut.register(HOTKEYS.listen, toggleListen);

  setTimeout(checkUpdates, 10_000);
  setInterval(checkUpdates, 6 * 60 * 60 * 1000);
}

// The page's requests. Only J-me's own page is answered.
const fromOurs = (e) => ours(e.senderFrame?.url);
// Keep a text (the transcript) where the person says. Resolves to the path, or '' when cancelled.
// A record of the room's page, made when the person asks, to work out how a site shows who is
// talking: the labels of the parts of the page to do with the room and what changes in them over
// ten seconds. It goes nowhere by itself: the person saves it as a file.
ipcMain.handle('jme:inspect-room', async (e) => {
  if (!fromOurs(e) || !reader) return '';
  const view = reader.tabs.room ?? reader.view;
  try { return String(await view.webContents.executeJavaScript(readFileSync(path.join(HERE, 'inspect-page.js'), 'utf8'), true)); } catch (err) { return 'could not read the page: ' + (err && err.message ? err.message : err); }
});
ipcMain.handle('jme:save-text', async (e, name, text) => {
  if (!fromOurs(e) || !win || typeof text !== 'string') return '';
  const safe = String(name || 'J-me transcript').replace(/[\\/:*?"<>|]/g, ' ').slice(0, 80);
  const r = await dialog.showSaveDialog(win, { title: 'Save the transcript', defaultPath: path.join(app.getPath('documents'), safe + '.txt'), filters: [{ name: 'Text', extensions: ['txt'] }] });
  if (r.canceled || !r.filePath) return '';
  writeFileSync(r.filePath, text.replace(/\r?\n/g, process.platform === 'win32' ? '\r\n' : '\n'));
  return r.filePath;
});
ipcMain.handle('jme:pick-folder', async (e) => {
  if (!fromOurs(e) || !win) return '';
  const r = await dialog.showOpenDialog(win, { title: 'Choose the folder of your documents', properties: ['openDirectory'] });
  return r.canceled || !r.filePaths[0] ? '' : r.filePaths[0];
});
ipcMain.handle('jme:get-window', (e) => (fromOurs(e) ? { onTop: state.onTop, links: state.links, ai: state.ai, updates: state.updates, version: app.getVersion(), update, hotkeys: { show: (MAC ? 'Cmd' : 'Ctrl') + '+Shift+J', listen: (MAC ? 'Cmd' : 'Ctrl') + '+Shift+L' } } : null));
// A newer J-me: whether to ask for one, and "do it now" (Windows: close, install, open again;
// elsewhere: the download page, in the person's browser).
ipcMain.handle('jme:set-updates', (e, on) => {
  if (fromOurs(e)) { state.updates = !!on; saveState(); if (state.updates) void checkUpdates(); }
  return state.updates;
});
ipcMain.on('jme:update-now', (e) => {
  if (!fromOurs(e) || !update) return;
  if (update.state === 'ready' && updater) { quitting = true; updater.quitAndInstall(true, true); }
  else outside(RELEASES);
});
ipcMain.handle('jme:set-on-top', (e, on) => { if (fromOurs(e)) setOnTop(on); return state.onTop; });
// Where "Ask ChatGPT / Claude / Perplexity" opens: some sign-ins (Google's) refuse a page inside an app.
ipcMain.handle('jme:set-ai', (e, where) => {
  if (fromOurs(e) && (where === 'inside' || where === 'browser')) { state.ai = where; saveState(); }
  return state.ai;
});
ipcMain.handle('jme:set-links', (e, where) => {
  if (fromOurs(e) && (where === 'inside' || where === 'browser')) { state.links = where; saveState(); if (where === 'browser') closeReader(); }
  return state.links;
});
ipcMain.on('jme:open-link', (e, url, kind) => { if (fromOurs(e)) openLink(url, kind); });
ipcMain.on('jme:reader-bounds', (e, rect) => {
  if (!fromOurs(e) || !reader || !rect) return;
  const n = (v) => Math.max(0, Math.round(Number(v) || 0));
  reader.hole = { x: n(rect.x), y: n(rect.y), width: n(rect.width), height: n(rect.height) };
  placeReader();
});
// A page beside the cards that is not a card's link: the last one that was open (X, to begin with).
// The globe again, with that page in front, closes it.
ipcMain.on('jme:open-page', (e) => {
  if (!fromOurs(e)) return;
  if (reader && reader.slot === 'room') closeTab('room');
  else if (reader && reader.tabs.room) openReader('', 'room');
  else openReader(web(state.page) ? state.page : 'https://x.com', 'room');
});
ipcMain.on('jme:reader-go', (e, text) => { if (fromOurs(e)) { const u = toUrl(text); if (u && !ours(u)) openReader(u, reader ? reader.slot : 'room'); } });
ipcMain.on('jme:reader-do', (e, what) => {
  if (!fromOurs(e) || !reader) return;
  if (typeof what === 'string' && what.startsWith('tab:')) { const slot = what.slice(4); if (SLOTS.includes(slot) && reader.tabs[slot]) openReader('', slot); return; }
  const wc = reader.view.webContents;
  if (what === 'back') { if (wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack(); }
  else if (what === 'forward') { if (wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward(); }
  else if (what === 'reload') wc.reload();
  else if (what === 'external') { const u = wc.getURL() || reader.url; if (web(u)) outside(u); }
  else if (what === 'close') closeTab(reader.slot);
  else if (what === 'read-on') setReading(true);
  else if (what === 'read-off') setReading(false);
});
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
