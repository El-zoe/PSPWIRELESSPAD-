import fs from 'node:fs';
import path from 'node:path';
import {
  APP_VERSION,
  assertConfinedToDir,
  resolveAppPaths,
} from './appPaths.js';

const DEFAULT_PATHS = resolveAppPaths();
export const DEFAULT_PREFERENCES_PATH = DEFAULT_PATHS.preferencesPath;

export const DEFAULT_PREFERENCES = Object.freeze({
  version: 1,
  appVersion: APP_VERSION,
  firstLaunchComplete: false,
  minimizeToTray: true,
  startMinimized: false,
  preferredBackend: 'keyboard', // 'keyboard' | 'virtual-gamepad'
  savedPort: 8765,
  customLayouts: [],
  notes: '',
});

function sanitizeCustomLayouts(raw) {
  if (!Array.isArray(raw)) return [];
  const clean = [];
  for (const item of raw.slice(0, 20)) {
    if (!item || typeof item !== 'object') continue;
    const id = String(item.id || '')
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 48);
    const name = String(item.name || '').trim().slice(0, 48);
    if (!id || !name) continue;
    const controls = {};
    if (item.controls && typeof item.controls === 'object' && !Array.isArray(item.controls)) {
      for (const [key, val] of Object.entries(item.controls).slice(0, 32)) {
        if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
        if (!/^[a-zA-Z0-9_-]{1,24}$/.test(key)) continue;
        if (val && typeof val === 'object' && !Array.isArray(val)) {
          controls[key] = {
            xPct: typeof val.xPct === 'number' && Number.isFinite(val.xPct) ? Math.max(0, Math.min(100, val.xPct)) : 50,
            yPct: typeof val.yPct === 'number' && Number.isFinite(val.yPct) ? Math.max(0, Math.min(100, val.yPct)) : 50,
            scale: typeof val.scale === 'number' && Number.isFinite(val.scale) ? Math.max(0.5, Math.min(2, val.scale)) : 1,
            opacity: typeof val.opacity === 'number' && Number.isFinite(val.opacity) ? Math.max(0.2, Math.min(1, val.opacity)) : 1,
          };
        }
      }
    }
    clean.push({ id, name, controls });
  }
  return clean;
}

export function sanitizePreferences(raw, fallback = DEFAULT_PREFERENCES) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const portNum = Number(src.savedPort);
  const savedPort =
    Number.isInteger(portNum) && portNum >= 1024 && portNum <= 65535
      ? portNum
      : fallback.savedPort;

  return {
    version: 1,
    appVersion: APP_VERSION,
    firstLaunchComplete:
      typeof src.firstLaunchComplete === 'boolean'
        ? src.firstLaunchComplete
        : fallback.firstLaunchComplete,
    minimizeToTray:
      typeof src.minimizeToTray === 'boolean'
        ? src.minimizeToTray
        : fallback.minimizeToTray,
    startMinimized:
      typeof src.startMinimized === 'boolean'
        ? src.startMinimized
        : fallback.startMinimized,
    preferredBackend:
      src.preferredBackend === 'virtual-gamepad'
        ? 'virtual-gamepad'
        : src.preferredBackend === 'keyboard'
          ? 'keyboard'
          : fallback.preferredBackend,
    savedPort,
    customLayouts:
      src.customLayouts !== undefined
        ? sanitizeCustomLayouts(src.customLayouts)
        : fallback.customLayouts,
    notes:
      typeof src.notes === 'string'
        ? src.notes.trim().slice(0, 200)
        : fallback.notes,
  };
}

/**
 * Loads desktop application preferences from the user-data config directory.
 * Always confines file access to `baseDir` with a trailing `path.sep` check.
 */
export function loadPreferences(
  customPath = DEFAULT_PREFERENCES_PATH,
  baseDir = path.dirname(path.resolve(customPath))
) {
  const resolved = assertConfinedToDir(customPath, baseDir, 'Preferences path');
  if (!fs.existsSync(resolved)) {
    return {
      source: 'defaults',
      configPath: resolved,
      preferences: { ...DEFAULT_PREFERENCES, customLayouts: [] },
    };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(resolved, 'utf8'));
    return {
      source: 'file',
      configPath: resolved,
      preferences: sanitizePreferences(raw, DEFAULT_PREFERENCES),
    };
  } catch {
    return {
      source: 'defaults',
      configPath: resolved,
      preferences: { ...DEFAULT_PREFERENCES, customLayouts: [] },
    };
  }
}

/**
 * Atomically saves desktop application preferences inside the confined user-data
 * directory (write temp file then rename) so crashes/power-loss never corrupt config.
 */
export function savePreferences(
  patch,
  customPath = DEFAULT_PREFERENCES_PATH,
  baseDir = path.dirname(path.resolve(customPath))
) {
  const resolved = assertConfinedToDir(customPath, baseDir, 'Preferences path');
  const existing = loadPreferences(resolved, baseDir).preferences;
  const merged = sanitizePreferences(
    { ...existing, ...(patch && typeof patch === 'object' ? patch : {}) },
    existing
  );
  const dir = path.dirname(resolved);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${resolved}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(merged, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpPath, resolved);
  return merged;
}
