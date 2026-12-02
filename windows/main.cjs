const { app, BrowserWindow, ipcMain, screen } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { MIN_WIDTH, MIN_HEIGHT, loadWindowState, storeWindowState } = require('./window-state.cjs');
const network = require('./network.cjs');

const renderer = path.join(__dirname, 'ui', 'index.html');
const rendererUrl = pathToFileURL(renderer).href;
let window;
let cancelLogo;
let closePreview;

function trusted(event) {
  return window && !window.isDestroyed() && event.sender === window.webContents
    && event.senderFrame?.url === rendererUrl;
}

function send(channel, ...args) {
  if (window && !window.isDestroyed()) window.webContents.send(channel, ...args);
}

function stopConnections() {
  cancelLogo?.();
  closePreview?.();
  cancelLogo = closePreview = undefined;
}

ipcMain.handle('show:read', (event, address, route, image) => {
  if (!trusted(event)) return [0, 'Request unavailable.'];
  return network.read(address, route, image === true);
});
ipcMain.on('show:logo', (event, id, address, port, password) => {
  if (!trusted(event) || !Number.isSafeInteger(id) || window.isMinimized()) return;
  cancelLogo?.();
  try {
    cancelLogo = network.clearToLogo(address, port, password, (code, body) => {
      cancelLogo = undefined;
      send('show:response', id, code, body);
    });
  } catch {
    send('show:response', id, 422, 'Check the PP7 Remote host and port.');
  }
});
ipcMain.on('show:logo-cancel', event => {
  if (trusted(event)) cancelLogo?.();
});
ipcMain.on('show:stage', (event, token, address, port, password, layout) => {
  if (!trusted(event) || !Number.isSafeInteger(token) || typeof layout !== 'string' || !layout || window.isMinimized()) return;
  closePreview?.();
  try {
    closePreview = network.stagePreview(address, port, password, layout,
      (kind, value) => send('show:stage-frame', token, kind, value));
  } catch {
    send('show:stage-frame', token, 'error', 'Check the Stage App host and port.');
  }
});
ipcMain.on('show:stage-close', event => {
  if (trusted(event)) closePreview?.();
});

function createWindow() {
  const file = path.join(app.getPath('userData'), 'window.json');
  const saved = loadWindowState(file, screen);
  window = new BrowserWindow({
    width: 640,
    height: 800,
    ...saved.bounds,
    minWidth: MIN_WIDTH,
    minHeight: MIN_HEIGHT,
    title: 'LifeSHOW',
    icon: path.join(__dirname, 'lifeshow-icon.png'),
    backgroundColor: '#15110f',
    autoHideMenuBar: true,
    show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false }
  });
  window.setMenu(null);
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  window.on('ready-to-show', () => {
    if (saved.maximized) window.maximize();
    window.show();
  });
  let wasMaximized = Boolean(saved.maximized);
  window.on('maximize', () => { wasMaximized = true; });
  window.on('unmaximize', () => { wasMaximized = false; });
  window.on('minimize', () => {
    send('show:pause');
    stopConnections();
  });
  window.on('close', () => {
    const maximized = window.isMinimized() ? wasMaximized : window.isMaximized();
    storeWindowState(file, { bounds: window.getNormalBounds(), maximized });
    stopConnections();
  });
  window.on('closed', () => { window = undefined; });
  window.loadFile(renderer);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.whenReady().then(createWindow);
  app.on('window-all-closed', () => app.quit());
}
