'use strict';

const { contextBridge, ipcRenderer } = require('electron');

/**
 * Minimal, strictly validated preload bridge exposed to sandboxed renderer pages.
 * Raw `ipcRenderer` and Node.js globals are NEVER exposed to renderer content.
 */
contextBridge.exposeInMainWorld('pspDesktop', {
  isElectron: true,
  appVersion: '1.0.0',

  getAppInfo: () => ipcRenderer.invoke('desktop:get-app-info'),
  getPreferences: () => ipcRenderer.invoke('desktop:get-preferences'),
  savePreferences: (patch) => {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
      return Promise.reject(new Error('Invalid preferences object'));
    }
    return ipcRenderer.invoke('desktop:save-preferences', patch);
  },

  openExternal: (url) => {
    if (typeof url !== 'string' || url.length > 300) {
      return Promise.reject(new Error('Invalid URL'));
    }
    return ipcRenderer.invoke('desktop:open-external', url);
  },

  openUserDataFolder: () => ipcRenderer.invoke('desktop:open-user-data'),
  checkForUpdates: () => ipcRenderer.invoke('desktop:check-updates'),
  emergencyStop: () => ipcRenderer.invoke('desktop:emergency-stop'),

  copyText: (text) => {
    if (typeof text !== 'string' || text.length > 4096) {
      return Promise.reject(new Error('Invalid clipboard text'));
    }
    return ipcRenderer.invoke('desktop:copy-text', text);
  },

  windowAction: (action) => {
    if (!['minimize', 'maximize', 'close', 'hide-to-tray', 'show'].includes(action)) {
      return Promise.reject(new Error('Unsupported window action'));
    }
    return ipcRenderer.invoke('desktop:window-action', action);
  },

  quitApp: () => ipcRenderer.invoke('desktop:quit-app'),

  onSplashStatus: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, payload) => {
      if (payload && typeof payload === 'object') {
        callback(String(payload.message || ''), Boolean(payload.isError));
      }
    };
    ipcRenderer.on('desktop:splash-status', handler);
    return () => ipcRenderer.removeListener('desktop:splash-status', handler);
  },

  onOpenSection: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, section) => {
      if (typeof section === 'string') {
        callback(section);
      }
    };
    ipcRenderer.on('desktop:open-section', handler);
    return () => ipcRenderer.removeListener('desktop:open-section', handler);
  },
});
