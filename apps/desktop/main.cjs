const {
  app,
  BrowserWindow,
  Menu,
  ipcMain,
  nativeTheme,
  net,
  protocol,
  shell,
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
  // Links in notes open in the browser or mail app, never in the window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?:\/\/|mailto:)/i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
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
// A menu item that sends `command` to the window, which the app runs as it
// would from the keyboard. The shortcuts match packages/app/src/commands.ts.
/**
 * @param {string} label
 * @param {string} name
 * @param {string} [accelerator]
 */
const command = (label, name, accelerator) => ({
  label,
  accelerator,
  click: () => {
    const win =
      BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
    win?.webContents.send('sunto:command', name);
  },
});
/** @type {Electron.MenuItemConstructorOptions[]} */
const menu = [
  {
    label: 'Sunto',
    submenu: [
      { role: 'about' },
      { type: 'separator' },
      command('Settings…', 'show-settings', 'CmdOrCtrl+,'),
      { type: 'separator' },
      { role: 'services' },
      { type: 'separator' },
      { role: 'hide' },
      { role: 'hideOthers' },
      { role: 'unhide' },
      { type: 'separator' },
      { role: 'quit' },
    ],
  },
  {
    label: 'File',
    submenu: [
      command('New To-Do', 'new-todo', 'CmdOrCtrl+N'),
      command('New Project', 'new-project', 'Shift+CmdOrCtrl+N'),
      command('New Area', 'new-area'),
      { type: 'separator' },
      { role: 'close' },
    ],
  },
  {
    label: 'Edit',
    submenu: [
      { role: 'undo' },
      { role: 'redo' },
      { type: 'separator' },
      { role: 'cut' },
      { role: 'copy' },
      { role: 'paste' },
      { role: 'pasteAndMatchStyle' },
      { role: 'delete' },
      { role: 'selectAll' },
      { type: 'separator' },
      command('Find…', 'find', 'CmdOrCtrl+F'),
      { type: 'separator' },
      {
        label: 'Speech',
        submenu: [{ role: 'startSpeaking' }, { role: 'stopSpeaking' }],
      },
    ],
  },
  {
    label: 'To-Do',
    submenu: [
      command('Complete', 'complete', 'CmdOrCtrl+K'),
      { type: 'separator' },
      command('Due Today', 'today', 'CmdOrCtrl+T'),
      command('Due Tomorrow', 'tomorrow', 'Shift+CmdOrCtrl+T'),
      command('Set Date…', 'set-date', 'Shift+CmdOrCtrl+D'),
      { type: 'separator' },
      command('Move to Another List…', 'move', 'Shift+CmdOrCtrl+M'),
      command('Add Checklist', 'checklist', 'Shift+CmdOrCtrl+C'),
      { type: 'separator' },
      command('Move to Trash', 'trash'),
    ],
  },
  {
    label: 'Go',
    submenu: [
      command('Inbox', 'show-inbox', 'CmdOrCtrl+1'),
      command('Today', 'show-today', 'CmdOrCtrl+2'),
      command('Today’s Goal', 'show-goal', 'CmdOrCtrl+3'),
      command('Logbook', 'show-logbook', 'CmdOrCtrl+4'),
      command('Trash', 'show-trash', 'CmdOrCtrl+5'),
      { type: 'separator' },
      command('Search', 'find'),
    ],
  },
  { role: 'viewMenu' },
  { role: 'windowMenu' },
  {
    role: 'help',
    submenu: [command('Keyboard Shortcuts', 'shortcuts', 'CmdOrCtrl+/')],
  },
];
app.whenReady().then(() => {
  serveApp();
  Menu.setApplicationMenu(Menu.buildFromTemplate(menu));
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});
app.on('will-quit', stopStorage);
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
