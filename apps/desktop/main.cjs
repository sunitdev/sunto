const {
  app,
  BrowserWindow,
  Menu,
  ipcMain,
  nativeTheme,
  net,
  protocol,
} = require('electron');
const { existsSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

app.setName('Sunto');
const devUrl = !app.isPackaged ? process.env.SUNTO_DEV_URL : undefined;
if (devUrl && devUrl !== 'http://127.0.0.1:5173')
  throw new Error('Unexpected development URL');

// The app is served from app://sunto rather than file://, so its origin
// covers only its own files.
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: { standard: true, secure: true, supportFetchAPI: true },
  },
]);
const rendererRoot = app.isPackaged
  ? path.join(__dirname, 'renderer')
  : path.join(__dirname, '../../packages/app/dist');
// A page with nothing in it, at the app's origin, for moving settings there.
const blankPage = '/__blank';
function serveApp() {
  protocol.handle('app', (request) => {
    const { host, pathname } = new URL(request.url);
    if (host === 'sunto' && pathname === blankPage)
      return new Response('<!doctype html><title>Sunto</title>', {
        headers: { 'content-type': 'text/html' },
      });
    const file = path.normalize(
      path.join(rendererRoot, decodeURIComponent(pathname)),
    );
    if (host !== 'sunto' || !file.startsWith(rendererRoot + path.sep))
      return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
}
// Settings this device kept while the app was served from file:// (the
// daily target and folded areas) move to the app's origin, once.
async function moveSettings(/** @type {BrowserWindow} */ win) {
  const done = path.join(app.getPath('userData'), 'settings-moved-to-app');
  if (existsSync(done)) return;
  try {
    await win.loadFile(path.join(__dirname, 'blank.html'));
    const saved = await win.webContents.executeJavaScript(
      'JSON.stringify(Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith("sunto."))))',
    );
    await win.loadURL(`app://sunto${blankPage}`);
    await win.webContents.executeJavaScript(
      `Object.entries(${saved}).forEach(([k, v]) => { if (localStorage.getItem(k) === null) localStorage.setItem(k, v); })`,
    );
    writeFileSync(done, '');
  } catch (error) {
    console.error('Could not move settings:', error);
  }
}
const { storageRequest, stopStorage } = require('./storage.cjs');
let storageQueue = Promise.resolve();
ipcMain.handle('sunto:storage', (event, options) => {
  if (
    event.senderFrame !== event.sender.mainFrame ||
    !options ||
    !['load', 'save', 'choose', 'disconnect', 'pull', 'push'].includes(
      options.command,
    ) ||
    (options.data !== undefined && typeof options.data !== 'string')
  )
    throw new Error('Invalid storage request');
  const job = storageQueue.then(() =>
    storageRequest(app.getPath('userData'), options),
  );
  storageQueue = job.then(
    () => undefined,
    () => undefined,
  );
  return job;
});
ipcMain.handle('sunto:emoji', (event) => {
  if (event.senderFrame !== event.sender.mainFrame)
    throw new Error('Invalid emoji request');
  app.showEmojiPanel();
});
// Matches the renderer's --bg token so resizing never flashes the wrong color.
const windowBackground = () =>
  nativeTheme.shouldUseDarkColors ? '#2b2b2d' : '#ffffff';
function createWindow() {
  const win = new BrowserWindow({
    width: 1180,
    height: 850,
    minWidth: 390,
    minHeight: 600,
    backgroundColor: windowBackground(),
    title: 'Sunto',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  const updateBackground = () => win.setBackgroundColor(windowBackground());
  nativeTheme.on('updated', updateBackground);
  win.on('closed', () => nativeTheme.off('updated', updateBackground));
  win.webContents.session.setPermissionRequestHandler(
    (_contents, _permission, callback) => callback(false),
  );
  win.webContents.on('did-fail-load', (_event, code, description) =>
    console.error('Renderer failed:', code, description),
  );
  if (process.argv.includes('--smoke-test')) {
    const smoke = async () => {
      // Settings may move through a blank page first.
      if (!/index\.html$|:5173\/?$/.test(win.webContents.getURL())) return;
      win.webContents.off('did-finish-load', smoke);
      try {
        const result = await win.webContents.executeJavaScript(
          `({ title: document.title, heading: document.querySelector('h1')?.textContent, node: typeof window.require, process: typeof window.process, platform: window.sunto?.platform, origin: location.origin })`,
        );
        console.log(JSON.stringify(result));
        if (
          result.title !== 'Sunto' ||
          result.heading !== 'Inbox' ||
          result.node !== 'undefined' ||
          result.process !== 'undefined' ||
          result.platform !== 'macos'
        )
          throw new Error('Desktop smoke check failed');
        app.exit(0);
      } catch (error) {
        console.error(error);
        app.exit(1);
      }
    };
    win.webContents.on('did-finish-load', smoke);
    setTimeout(() => app.exit(1), 20000).unref();
  }
  if (devUrl) void win.loadURL(devUrl);
  else void moveSettings(win).then(() => win.loadURL('app://sunto/index.html'));
}
app.whenReady().then(() => {
  serveApp();
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: 'appMenu' },
      { role: 'editMenu' },
      { role: 'viewMenu' },
      { role: 'windowMenu' },
    ]),
  );
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});
app.on('will-quit', stopStorage);
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
