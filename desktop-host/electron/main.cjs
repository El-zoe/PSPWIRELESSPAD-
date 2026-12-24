'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  clipboard,
  dialog,
  ipcMain,
  nativeImage,
  session,
  shell,
} = require('electron');
const { createUpdateManager } = require('./updater.cjs');

const APP_NAME = 'PSP Wireless Pad';
const APP_VERSION = '1.0.0';
const DEFAULT_PORT = 8765;

// Strictly allowlisted external links that may open in the system browser
const ALLOWED_EXTERNAL_URLS = new Set([
  'https://github.com/nefarius/ViGEmBus/releases/tag/v1.22.0',
  'https://github.com/cgutman/WinUHid',
  'https://www.ppsspp.org/',
]);

let mainWindow = null;
let splashWindow = null;
let tray = null;
let hostInstance = null;
let hostOrigin = null;
let isQuitting = false;
let minimizeToTray = true;
let lastTrayState = {
  pin: '------',
  ip: 'Pending',
  port: DEFAULT_PORT,
  connected: false,
  deviceName: null,
  activeBackend: 'keyboard',
  overallStatus: 'disabled',
};

const updateManager = createUpdateManager(APP_VERSION);

function resolveIconPath(fileName) {
  const candidates = [
    path.join(__dirname, '..', 'build', fileName),
    typeof process.resourcesPath === 'string'
      ? path.join(process.resourcesPath, 'build', fileName)
      : null,
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p)) || candidates[0];
}

function getPreferredWindowIcon() {
  const icoPath = resolveIconPath(process.platform === 'win32' ? 'icon.ico' : 'icon-256.png');
  if (fs.existsSync(icoPath)) {
    return icoPath;
  }
  return resolveIconPath('icon.png');
}

function getTrayImage() {
  const iconPath = resolveIconPath(
    process.platform === 'win32' ? 'icon.ico' : 'tray-icon.png'
  );
  if (fs.existsSync(iconPath)) {
    const img = nativeImage.createFromPath(iconPath);
    if (!img.isEmpty()) {
      return process.platform === 'win32' ? img : img.resize({ width: 20, height: 20 });
    }
  }
  return nativeImage.createEmpty();
}

function isTrustedSender(event) {
  const senderUrl = event?.senderFrame?.url || event?.sender?.getURL?.() || '';
  if (!senderUrl) return false;
  if (hostOrigin && senderUrl.startsWith(hostOrigin + '/')) return true;
  if (hostOrigin && senderUrl === hostOrigin) return true;
  const splashFileUrl = pathToFileURL(path.join(__dirname, 'splash.html')).href;
  if (senderUrl === splashFileUrl) return true;
  return false;
}

function sendSplashStatus(message, isError = false) {
  if (splashWindow && !splashWindow.isDestroyed()) {
    splashWindow.webContents.send('desktop:splash-status', { message, isError });
  }
}

function buildContentSecurityPolicy(port) {
  return [
    "default-src 'self'",
    `connect-src 'self' http://127.0.0.1:${port} http://localhost:${port} ws://127.0.0.1:${port} ws://localhost:${port}`,
    "img-src 'self' data: file:",
    "style-src 'self' 'unsafe-inline'",
    "script-src 'self' 'unsafe-inline'",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    "form-action 'self'",
  ].join('; ');
}

function createSplashWindow() {
  splashWindow = new BrowserWindow({
    width: 390,
    height: 310,
    frame: false,
    transparent: false,
    backgroundColor: '#0c0e12',
    resizable: false,
    maximizable: false,
    minimizable: false,
    show: true,
    center: true,
    alwaysOnTop: true,
    icon: getPreferredWindowIcon(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  splashWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  splashWindow.webContents.on('will-navigate', (event) => {
    event.preventDefault();
  });

  splashWindow.loadFile(path.join(__dirname, 'splash.html'));
  splashWindow.on('closed', () => {
    splashWindow = null;
  });
}

function showAndFocusMainWindow(section = null) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  if (section) {
    mainWindow.webContents.send('desktop:open-section', section);
  }
}

function refreshTrayMenu() {
  if (!tray || tray.isDestroyed()) return;
  const statusLine = lastTrayState.connected
    ? `Connected: ${lastTrayState.deviceName || 'Controller'}`
    : 'Waiting for phone';
  const ipLine = `${lastTrayState.ip}:${lastTrayState.port}`;

  tray.setToolTip(
    `${APP_NAME} v${APP_VERSION}\n${statusLine}\n${ipLine} · PIN ${lastTrayState.pin}`
  );

  const menu = Menu.buildFromTemplate([
    { label: `${APP_NAME} v${APP_VERSION}`, enabled: false },
    { label: `Status: ${statusLine}`, enabled: false },
    { label: `Address: ${ipLine}`, enabled: false },
    { label: `Pairing PIN: ${lastTrayState.pin}`, enabled: false },
    { type: 'separator' },
    {
      label: 'Open Dashboard',
      click: () => showAndFocusMainWindow(),
    },
    {
      label: 'First-Launch Setup Wizard',
      click: () => showAndFocusMainWindow('setup'),
    },
    {
      label: 'Emergency Stop (Release All Inputs)',
      click: () => {
        if (hostInstance) hostInstance.emergencyStop();
      },
    },
    { type: 'separator' },
    {
      label: 'Open User Data Folder',
      click: () => {
        if (hostInstance?.paths?.userDataDir) {
          shell.openPath(hostInstance.paths.userDataDir);
        }
      },
    },
    {
      label: 'About PSP Wireless Pad',
      click: () => showAndFocusMainWindow('about'),
    },
    { type: 'separator' },
    {
      label: 'Exit Application',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(menu);
}

function createTray() {
  if (tray && !tray.isDestroyed()) return;
  tray = new Tray(getTrayImage());
  tray.on('double-click', () => showAndFocusMainWindow());
  tray.on('click', () => {
    if (process.platform !== 'darwin') {
      showAndFocusMainWindow();
    }
  });
  refreshTrayMenu();
}

function attachWebContentsSecurity(webContents, allowedOrigin) {
  webContents.setWindowOpenHandler(({ url }) => {
    if (ALLOWED_EXTERNAL_URLS.has(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  webContents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });

  webContents.on('will-navigate', (event, targetUrl) => {
    if (!allowedOrigin || !targetUrl.startsWith(allowedOrigin)) {
      event.preventDefault();
      if (ALLOWED_EXTERNAL_URLS.has(targetUrl)) {
        shell.openExternal(targetUrl).catch(() => {});
      }
    }
  });
}

function createMainWindow(port) {
  hostOrigin = `http://127.0.0.1:${port}`;
  const cspHeader = buildContentSecurityPolicy(port);

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const responseHeaders = { ...details.responseHeaders };
    if (details.url.startsWith(hostOrigin)) {
      responseHeaders['Content-Security-Policy'] = [cspHeader];
      responseHeaders['X-Content-Type-Options'] = ['nosniff'];
      responseHeaders['Referrer-Policy'] = ['no-referrer'];
    }
    callback({ responseHeaders });
  });

  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => {
    callback(false);
  });

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: `${APP_NAME} v${APP_VERSION}`,
    backgroundColor: '#0c0e12',
    autoHideMenuBar: true,
    icon: getPreferredWindowIcon(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      spellcheck: false,
    },
  });

  attachWebContentsSecurity(mainWindow.webContents, hostOrigin);

  mainWindow.on('close', (event) => {
    if (!isQuitting && minimizeToTray) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.once('ready-to-show', () => {
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.close();
    }
    mainWindow.show();
    mainWindow.focus();
  });

  mainWindow.loadURL(`${hostOrigin}/`);
}

function registerIpcHandlers() {
  ipcMain.handle('desktop:get-app-info', (event) => {
    if (!isTrustedSender(event)) throw new Error('Untrusted IPC origin');
    return hostInstance ? hostInstance.getInfo() : { appName: APP_NAME, version: APP_VERSION };
  });

  ipcMain.handle('desktop:get-preferences', async (event) => {
    if (!isTrustedSender(event)) throw new Error('Untrusted IPC origin');
    const mod = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'preferencesConfig.js')).href);
    return mod.loadPreferences(hostInstance.paths.preferencesPath, hostInstance.paths.configDir).preferences;
  });

  ipcMain.handle('desktop:save-preferences', async (event, patch) => {
    if (!isTrustedSender(event)) throw new Error('Untrusted IPC origin');
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
      throw new Error('Invalid preferences payload');
    }
    const mod = await import(pathToFileURL(path.join(__dirname, '..', 'src', 'preferencesConfig.js')).href);
    const saved = mod.savePreferences(
      patch,
      hostInstance.paths.preferencesPath,
      hostInstance.paths.configDir
    );
    minimizeToTray = Boolean(saved.minimizeToTray);
    return saved;
  });

  ipcMain.handle('desktop:open-external', async (event, url) => {
    if (!isTrustedSender(event)) throw new Error('Untrusted IPC origin');
    if (!ALLOWED_EXTERNAL_URLS.has(url)) {
      throw new Error('URL is not on the verified external allowlist.');
    }
    await shell.openExternal(url);
    return { ok: true };
  });

  ipcMain.handle('desktop:open-user-data', async (event) => {
    if (!isTrustedSender(event)) throw new Error('Untrusted IPC origin');
    if (hostInstance?.paths?.userDataDir) {
      await shell.openPath(hostInstance.paths.userDataDir);
      return { ok: true };
    }
    return { ok: false };
  });

  ipcMain.handle('desktop:check-updates', async (event) => {
    if (!isTrustedSender(event)) throw new Error('Untrusted IPC origin');
    return updateManager.checkForUpdates();
  });

  ipcMain.handle('desktop:emergency-stop', (event) => {
    if (!isTrustedSender(event)) throw new Error('Untrusted IPC origin');
    if (!hostInstance) return { ok: false };
    return { ok: true, snapshot: hostInstance.emergencyStop() };
  });

  ipcMain.handle('desktop:copy-text', (event, text) => {
    if (!isTrustedSender(event)) throw new Error('Untrusted IPC origin');
    if (typeof text !== 'string' || text.length > 4096) {
      throw new Error('Invalid clipboard content');
    }
    clipboard.writeText(text);
    return { ok: true };
  });

  ipcMain.handle('desktop:window-action', (event, action) => {
    if (!isTrustedSender(event)) throw new Error('Untrusted IPC origin');
    if (!mainWindow || mainWindow.isDestroyed()) return { ok: false };
    if (action === 'minimize') mainWindow.minimize();
    else if (action === 'maximize') {
      if (mainWindow.isMaximized()) mainWindow.unmaximize();
      else mainWindow.maximize();
    } else if (action === 'hide-to-tray') mainWindow.hide();
    else if (action === 'show') showAndFocusMainWindow();
    else if (action === 'close') {
      if (minimizeToTray) mainWindow.hide();
      else {
        isQuitting = true;
        app.quit();
      }
    }
    return { ok: true };
  });

  ipcMain.handle('desktop:quit-app', (event) => {
    if (!isTrustedSender(event)) throw new Error('Untrusted IPC origin');
    isQuitting = true;
    app.quit();
    return { ok: true };
  });
}

async function shutdownHostSafely() {
  if (hostInstance) {
    const inst = hostInstance;
    hostInstance = null;
    try {
      await inst.stop();
    } catch (err) {
      console.error('[shutdown] Error stopping host:', err?.message || err);
    }
  }
  if (tray && !tray.isDestroyed()) {
    tray.destroy();
    tray = null;
  }
}

async function startDesktopApp() {
  // Enforce single running instance so duplicate hosts never conflict on port 8765
  const hasLock = app.requestSingleInstanceLock();
  if (!hasLock) {
    app.quit();
    return;
  }

  app.on('second-instance', () => {
    showAndFocusMainWindow();
  });

  app.setName(APP_NAME);
  app.setAppUserModelId('com.pspwirelesspad.desktop');

  await app.whenReady();
  createSplashWindow();
  registerIpcHandlers();

  try {
    sendSplashStatus('Initializing user data & wireless host...');
    const serverModUrl = pathToFileURL(path.join(__dirname, '..', 'src', 'server.js')).href;
    const prefsModUrl = pathToFileURL(path.join(__dirname, '..', 'src', 'preferencesConfig.js')).href;
    const { startDesktopHost } = await import(serverModUrl);
    const { loadPreferences } = await import(prefsModUrl);

    const userDataDir = app.getPath('userData');
    const isPackaged = app.isPackaged;
    const resourcesDir = isPackaged ? process.resourcesPath : path.resolve(__dirname, '..');
    const nativeDir = isPackaged
      ? path.join(process.resourcesPath, 'native')
      : path.resolve(__dirname, '..', 'native');
    const defaultConfigDir = isPackaged
      ? path.join(process.resourcesPath, 'config')
      : path.resolve(__dirname, '..', 'config');

    const prefsResult = loadPreferences(
      path.join(userDataDir, 'config', 'desktop-preferences.json'),
      path.join(userDataDir, 'config')
    );
    minimizeToTray = Boolean(prefsResult.preferences.minimizeToTray);
    const targetPort = Number(process.env.PSP_PAD_PORT || prefsResult.preferences.savedPort || DEFAULT_PORT);

    hostInstance = await startDesktopHost({
      port: targetPort,
      isPackaged,
      isElectron: true,
      resourcesDir,
      nativeDir,
      defaultConfigDir,
      userDataDir,
      onStatusChange: (status) => {
        const primaryAddr = status.addresses && status.addresses.length > 0
          ? status.addresses[0].address
          : 'No LAN IP';
        lastTrayState = {
          pin: status.pin,
          ip: primaryAddr,
          port: status.port,
          connected: Boolean(status.connected),
          deviceName: status.deviceName || null,
          activeBackend: status.activeBackend || 'keyboard',
          overallStatus: status.overallStatus || 'disabled',
        };
        refreshTrayMenu();
      },
    });

    sendSplashStatus('Starting desktop dashboard...');
    createTray();
    createMainWindow(hostInstance.port);
  } catch (err) {
    const message = err?.message || String(err);
    sendSplashStatus(`Startup failed: ${message}`, true);
    dialog.showErrorBox(
      `${APP_NAME} — Startup Error`,
      `Unable to start the local desktop host:\n\n${message}\n\nMake sure port ${DEFAULT_PORT} is not already in use.`
    );
    await shutdownHostSafely();
    app.quit();
  }

  app.on('activate', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      showAndFocusMainWindow();
    } else if (hostInstance) {
      createMainWindow(hostInstance.port);
    }
  });

  app.on('before-quit', () => {
    isQuitting = true;
  });

  app.on('will-quit', (event) => {
    if (hostInstance) {
      event.preventDefault();
      shutdownHostSafely().finally(() => {
        app.exit(0);
      });
    }
  });

  app.on('window-all-closed', () => {
    if (isQuitting) {
      app.quit();
    }
  });
}

startDesktopApp();
