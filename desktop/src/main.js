'use strict';
// Fantasy Code RPG as a desktop app. One window: the app's own page (pick a guild, see what's
// missing, updates) and, below a slim bar, the game's page served by the same local server as
// `fcrpg play`. The game's page has no way to reach the app or the computer except through that server.
const { app, BrowserWindow, WebContentsView, Menu, clipboard, dialog, ipcMain, session, shell } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { Game } = require('./game');
const { Settings } = require('./settings');
const { AUTO_INSTALL, Updates } = require('./updates');
const { gameEnv } = require('./env');
const { gitStatus, makeSavePoint, savePoints, startSavePoints, tooBroad, unsaved } = require('./folders');
const { WIN } = require('./git');
const { LINKS, commandText, openWindow } = require('./tools');
const { say } = require('./shell/words');

const BAR = 36;
const SHELL_PAGE = path.join(__dirname, 'shell', 'index.html');

// Packaged: the npm package and Node sit beside the app. From source: this repository and your Node.
const root = app.isPackaged ? path.join(process.resourcesPath, 'game') : path.join(__dirname, '..', '..');
const where = app.isPackaged
  ? { node: path.join(process.resourcesPath, 'node', WIN ? 'node.exe' : 'node'), entry: path.join(root, 'dist', 'cli.js'), host: path.join(process.resourcesPath, 'host', 'host.mjs') }
  : { node: process.env.FCRPG_NODE || 'node', entry: path.join(root, 'src', 'cli.ts'), host: path.join(__dirname, 'host.mjs') };

// Programs come from the PATH, not from the current folder (see env.js).
if (WIN) process.env.NoDefaultCurrentDirectoryInExePath = '1';

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.setAppUserModelId('io.github.ishboogoo.fantasy-code-rpg');
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(open);
}

let win = null;
let view = null;          // the game's page, while a guild is open
let settings = null;
let leaving = false;      // the player (or Windows) has decided to close
let asking = null;        // the question on screen, if any
let question = 0;
let checks = { git: null, ais: null, busy: false };
let checkedAt = 0;
let playing = null;       // { name, practice }
let opening = false;

const game = new Game(where, { onExit: (reason) => { closeView(); void tell('crashTitle', 'crashBody', reason); } });

const updates = new Updates({
  autoInstall: AUTO_INSTALL,
  currentVersion: () => app.getVersion(),
  load: () => {
    // Only the installed Windows app can replace itself. A Mac app would need Apple signing first.
    // AUTO_INSTALL stays off until the app is code-signed, so this path is unused until then.
    if (!AUTO_INSTALL || !WIN || !app.isPackaged || !fs.existsSync(path.join(process.resourcesPath, 'app-update.yml'))) return null;
    return require('electron-updater').autoUpdater;
  },
  busy: () => game.busy(),
  beforeInstall: async () => { leaving = true; await game.stop(); },
  changed: push,
});

const lang = () => settings.data.lang ?? (app.getLocale().startsWith('ja') ? 'ja' : 'en');
const t = (key, vars) => say(lang(), key, vars);

// ---------- what the app's page shows ----------

function state() {
  return {
    lang: lang(), windows: WIN, version: app.getVersion(),
    art: pathToFileURL(path.join(root, 'assets', 'scenes')).href, font: pathToFileURL(path.join(root, 'src', 'web', 'fonts', 'dotgothic16.css')).href,
    recent: settings.data.recent.map((dir) => ({ name: path.basename(dir), dir })),
    checks, playing, opening, update: updates.state,
    ask: asking && { id: asking.id, title: asking.title, body: asking.body, detail: asking.detail, buttons: asking.buttons },
  };
}
function push() {
  if (win && !win.isDestroyed()) win.webContents.send('state', state());
}

/** Show a question on the app's page and wait for the button. Closing it any other way counts as the last button. */
function ask(title, body, buttons, detail = '') {
  if (asking) asking.answer(asking.buttons.length - 1);
  return new Promise((resolve) => {
    asking = { id: ++question, title, body, detail, buttons, answer: (i) => { asking = null; layout(); push(); resolve(i); } };
    layout();
    push();
    if (win && !win.isDestroyed()) win.webContents.focus();
  });
}
const tell = (title, body, detail) => ask(t(title), t(body), [t('ok')], detail);

// ---------- window ----------

function open() {
  settings = new Settings(path.join(app.getPath('userData'), 'settings.json'));
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
    { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'togglefullscreen' }] },
  ]));
  lockDown(session.defaultSession, () => false);

  const [width, height] = settings.data.size ?? [1240, 740];
  win = new BrowserWindow({
    width, height, minWidth: 768, minHeight: 432, show: false, autoHideMenuBar: true, backgroundColor: '#090d1a',
    title: 'Fantasy Code RPG', icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
  });
  keepIn(win.webContents, (url) => url === pathToFileURL(SHELL_PAGE).href);
  win.loadFile(SHELL_PAGE);
  win.once('ready-to-show', () => { win.show(); void check(); });
  win.webContents.on('did-finish-load', push);
  for (const e of ['resize', 'enter-full-screen', 'leave-full-screen', 'maximize', 'unmaximize']) win.on(e, layout);
  win.on('close', (e) => {
    if (!win.isMaximized() && !win.isFullScreen()) settings.set({ size: win.getSize() });
    if (leaving) return;
    e.preventDefault();
    void leave();
  });
  // Coming back from an installer or a sign-in window: look again.
  win.on('focus', () => { if (!playing && Date.now() - checkedAt > 5000) void check(); });
  // Windows is shutting down or signing out: no questions, just stop everything.
  win.on('query-session-end', () => { leaving = true; });
  win.on('session-end', () => { leaving = true; void game.stop(); });

  setTimeout(() => void updates.check(), 15_000);
  setInterval(() => void updates.check(), 6 * 60 * 60 * 1000);
  // The Windows layout test asks the app to resize itself. An outside SetWindowPos can
  // report the new size during a battle while the page still sees the old one.
  const resizeFile = process.env.FCRPG_RESIZE_FILE;
  if (resizeFile) {
    let last = '';
    setInterval(() => {
      let text = '';
      try { text = fs.readFileSync(resizeFile, 'utf8').trim(); } catch { return; }
      if (!text || !win || win.isDestroyed()) return;
      const [w, h] = text.split('x').map(Number);
      if (!(w >= 768 && h >= 432)) return;
      const [gw, gh] = win.getSize();
      if (text !== last || gw !== w || gh !== h) {
        last = text;
        if (win.isMinimized()) win.restore();
        if (win.isMaximized()) win.unmaximize();
        win.setResizable(true);
        win.setSize(w, h);
      }
      const [nw, nh] = win.getSize();
      fs.writeFileSync(`${resizeFile}.size`, `${nw}x${nh}`);
    }, 100);
  }
}

app.on('before-quit', (e) => { if (!leaving && win) { e.preventDefault(); void leave(); } });
app.on('window-all-closed', () => app.quit());

/** Close the app: ask first if a battle is under way, then stop the game and all it started. */
async function leave() {
  if (!(await mayStop())) return;
  leaving = true;
  await game.stop();
  app.quit();
}
let deciding = false;
async function mayStop() {
  if (deciding) return false;
  deciding = true;
  try {
    if (!(await game.busy())) return true;
    return (await ask(t('stopTitle'), t('stopBody'), [t('stopYes'), t('stopNo')])) === 0;
  } finally { deciding = false; }
}

// ---------- the game's page ----------

/** Pages stay where they were opened; links that leave go to the player's own browser, https only. */
function keepIn(contents, allowed) {
  const stay = (e, url) => { if (!allowed(url ?? e.url)) e.preventDefault(); };
  contents.on('will-navigate', stay);
  contents.on('will-frame-navigate', (e) => stay(e));
  contents.on('will-redirect', stay);
  contents.on('will-attach-webview', (e) => e.preventDefault());
  contents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
}

/** No camera, microphone, location, notifications, USB…: a page gets only what `allow` names. */
function lockDown(ses, allow) {
  ses.setSpellCheckerLanguages([]); // otherwise Chromium downloads a dictionary from Google at every first start
  ses.setSpellCheckerEnabled(false);
  ses.setPermissionRequestHandler((_c, permission, done, d) => done(allow(permission, d.requestingUrl)));
  ses.setPermissionCheckHandler((_c, permission, origin) => allow(permission, origin));
}

function showView(link) {
  const ses = session.fromPartition('persist:game');
  const ours = (url) => { try { return new URL(url).origin === link.origin; } catch { return false; } };
  // Copying a share code, and the game's own screenshot button, are all it needs.
  lockDown(ses, (permission, url) => ['clipboard-sanitized-write', 'display-capture'].includes(permission) && ours(url));
  // The screenshot button may capture the game's page and nothing else on the screen.
  ses.setDisplayMediaRequestHandler((request, done) => {
    done(view && request.frame === view.webContents.mainFrame ? { video: request.frame } : {});
  });
  view = new WebContentsView({ webPreferences: { session: ses, contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false } });
  view.setBackgroundColor('#090d1a');
  keepIn(view.webContents, ours);
  win.contentView.addChildView(view);
  layout();
  return view.webContents.loadURL(link.url).then(() => { layout(); view?.webContents.focus(); });
}

function closeView() {
  playing = null;
  if (view) {
    if (win && !win.isDestroyed()) win.contentView.removeChildView(view);
    view.webContents.close();
    view = null;
  }
  push();
}

function layout() {
  if (!win || win.isDestroyed() || !view) return;
  const { width, height } = win.getContentBounds();
  const top = win.isFullScreen() ? 0 : BAR;
  view.setBounds({ x: 0, y: top, width, height: Math.max(0, height - top) });
  view.setVisible(!asking);
}

// ---------- opening a guild ----------

async function start(dir, practice) {
  if (opening || playing) return;
  opening = true;
  push();
  try {
    const link = await game.start({ dir, practice });
    playing = { name: practice ? null : path.basename(dir), practice };
    if (!practice) settings.remember(dir);
    await showView(link);
  } catch (e) {
    await game.stop();
    closeView();
    opening = false;
    void tell('startFailTitle', 'crashBody', e.message);
  } finally { opening = false; push(); }
}

/** Where this computer keeps Desktop, Documents and so on, wherever OneDrive or the player moved them. */
function catchAlls() {
  return ['home', 'desktop', 'documents', 'downloads', 'pictures', 'music', 'videos', 'appData'].flatMap((n) => {
    try { const d = app.getPath(n); return [d, fs.existsSync(d) ? fs.realpathSync(d) : d]; } catch { return []; }
  });
}

async function openProject(dir) {
  if (opening || playing) return;
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) { settings.forget(dir); return tell('goneTitle', 'goneBody', dir); }
  if ([dir, fs.realpathSync(dir)].some((d) => tooBroad(d, { home: os.homedir(), known: catchAlls() }))) return tell('broadTitle', 'broadBody', dir);
  const { status, git } = await gitStatus(await gameEnv());
  if (status !== 'ready') {
    if ((await ask(t('needGitTitle'), t('needGitBody'), [t('gitGet'), t('cancel')])) === 0) getGit();
    return;
  }
  if ((await savePoints(dir, git)) !== 'ready') {
    const pick = await ask(t('saveTitle'), t('saveBody'), [t('saveYes'), t('saveNo'), t('cancel')], dir);
    if (pick === 2) return;
    if (pick === 0) {
      try { await startSavePoints(dir, git); } catch (e) { return tell('saveFailTitle', 'saveFailBody', e.message); }
    } else if ((await ask(t('noSaveTitle'), t('noSaveBody'), [t('openAnyway'), t('cancel')], dir)) !== 0) return;
  } else if (await unsaved(dir, git)) {
    const pick = await ask(t('latestTitle'), t('latestBody'), [t('latestYes'), t('latestNo'), t('cancel')], dir);
    if (pick === 2) return;
    if (pick === 0) {
      try { await makeSavePoint(dir, git); } catch (e) { return tell('latestFailTitle', 'latestFailBody', e.message); }
    }
  }
  return start(dir, false);
}

// ---------- what this computer has ----------

async function check() {
  if (checks.busy) return;
  checks = { ...checks, busy: true };
  push();
  const env = await gameEnv();
  const [git, ais] = await Promise.all([
    gitStatus(env),
    game.doctor(app.getPath('userData')).then(
      (cards) => cards.map((c) => ({ id: c.id, label: c.label, status: c.status })),
      () => 'failed',
    ),
  ]);
  checkedAt = Date.now();
  checks = { git: { status: git.status }, ais, busy: false };
  push();
}

function getGit() { void shell.openExternal(WIN ? LINKS.git : LINKS.gitOther); }

async function setUp(what) {
  const command = commandText(what);
  if (!WIN) { clipboard.writeText(command); return tell('copyTitle', 'copyBody', command); }
  const [title, body] = what === 'install' ? ['installTitle', 'installBody'] : ['loginTitle', 'loginBody'];
  if ((await ask(t(title), t(body), [t('continue'), t('cancel')], command)) !== 0) return;
  openWindow(what, { env: await gameEnv(), cwd: os.homedir() });
}

// ---------- the page's buttons ----------

const ACTIONS = {
  state: () => {},
  answer: (i) => { if (asking && i !== null && i >= 0 && i < asking.buttons.length) asking.answer(i); },
  practice: () => start(app.getPath('userData'), true),
  open: async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] });
    if (!r.canceled && r.filePaths[0]) await openProject(r.filePaths[0]);
  },
  recent: (i) => { const dir = settings.data.recent[i]; if (dir) return openProject(dir); },
  forget: (i) => { const dir = settings.data.recent[i]; if (dir) settings.forget(dir); },
  leave: async () => { if (playing && (await mayStop())) { await game.stop(); closeView(); void check(); } },
  check: () => check(),
  git: () => getGit(),
  install: () => setUp('install'),
  login: () => setUp('login'),
  lang: () => settings.set({ lang: lang() === 'ja' ? 'en' : 'ja' }),
  update: async () => {
    if (!AUTO_INSTALL) {
      if (updates.state.status === 'available' && updates.state.url) return shell.openExternal(updates.state.url);
      return updates.check();
    }
    if (updates.state.status !== 'ready') return updates.check();
    if ((await updates.install()) === 'busy') await tell('updBusyTitle', 'updBusyBody');
  },
};

ipcMain.handle('act', (event, name, index) => {
  // Only the app's own page may press these.
  if (!win || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame) return null;
  if (!Object.hasOwn(ACTIONS, name)) return null;
  Promise.resolve(ACTIONS[name](index)).catch((e) => tell('startFailTitle', 'crashBody', e.message)).finally(push);
  return state();
});
