import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const APP_NAME = 'PSP Wireless Pad';
export const APP_VERSION = '1.0.0';
export const APP_ROOT_DIR = path.resolve(__dirname, '..');

/**
 * Verifies that `targetPath` resolves strictly inside `baseDir` using a
 * trailing path.sep boundary check to prevent directory traversal.
 */
export function assertConfinedToDir(targetPath, baseDir, label = 'Path') {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(targetPath);
  if (
    resolvedTarget !== resolvedBase &&
    !resolvedTarget.startsWith(resolvedBase + path.sep)
  ) {
    throw new Error(`${label} must reside inside ${resolvedBase}.`);
  }
  return resolvedTarget;
}

/**
 * Resolves packaged vs development resource paths and mutable user-data paths.
 *
 * - Read-only resources (`native/`, default `config/`) resolve from
 *   `process.resourcesPath` when packaged by Electron/electron-builder.
 * - Mutable user data (`key-mappings.json`, `analog-settings.json`,
 *   `game-profiles.json`, `desktop-preferences.json`, `controller-layouts.json`)
 *   lives in `%APPDATA%\PSP Wireless Pad\config\` on Windows desktop installs so
 *   settings always survive upgrades and never write into Program Files.
 * - Standalone CLI dev mode (`node src/server.js`) defaults to `desktop-host/`
 *   unless `PSP_PAD_USER_DATA` or `options.userDataDir` is supplied.
 */
export function resolveAppPaths(options = {}) {
  const isPackaged = Boolean(options.isPackaged);
  const resourcesRoot = options.resourcesDir
    ? path.resolve(options.resourcesDir)
    : isPackaged && typeof process.resourcesPath === 'string'
      ? path.resolve(process.resourcesPath)
      : APP_ROOT_DIR;

  // Native helper binaries/scripts MUST reside outside app.asar so Windows can spawn them
  const nativeCandidates = [
    options.nativeDir ? path.resolve(options.nativeDir) : null,
    path.resolve(resourcesRoot, 'native'),
    path.resolve(APP_ROOT_DIR, 'native'),
    typeof process.resourcesPath === 'string'
      ? path.resolve(process.resourcesPath, 'app.asar.unpacked', 'native')
      : null,
  ].filter(Boolean);

  const nativeDir =
    nativeCandidates.find((dir) => fs.existsSync(dir)) || nativeCandidates[0];

  const defaultConfigCandidates = [
    options.defaultConfigDir ? path.resolve(options.defaultConfigDir) : null,
    path.resolve(resourcesRoot, 'config'),
    path.resolve(APP_ROOT_DIR, 'config'),
  ].filter(Boolean);

  const defaultConfigDir =
    defaultConfigCandidates.find((dir) => fs.existsSync(dir)) ||
    defaultConfigCandidates[0];

  const envUserData =
    typeof process.env.PSP_PAD_USER_DATA === 'string' &&
    process.env.PSP_PAD_USER_DATA.trim()
      ? process.env.PSP_PAD_USER_DATA.trim()
      : null;

  const userDataDir = path.resolve(
    options.userDataDir || envUserData || APP_ROOT_DIR
  );
  const configDir = path.resolve(userDataDir, 'config');

  return {
    appName: APP_NAME,
    version: APP_VERSION,
    isPackaged,
    appRootDir: APP_ROOT_DIR,
    resourcesRoot,
    nativeDir,
    defaultConfigDir,
    userDataDir,
    configDir,
    keyMappingsPath: path.resolve(configDir, 'key-mappings.json'),
    analogSettingsPath: path.resolve(configDir, 'analog-settings.json'),
    gameProfilesPath: path.resolve(configDir, 'game-profiles.json'),
    preferencesPath: path.resolve(configDir, 'desktop-preferences.json'),
    layoutsPath: path.resolve(configDir, 'controller-layouts.json'),
  };
}

/**
 * Ensures the mutable user-data config directory exists and copies missing
 * read-only default templates from `defaultConfigDir` WITHOUT overwriting
 * existing user edits (safe across application upgrades).
 */
export function ensureUserConfigSeeded(paths) {
  fs.mkdirSync(paths.configDir, { recursive: true });
  const seeded = [];
  const preserved = [];
  const seedFiles = ['key-mappings.json', 'analog-settings.json'];

  for (const fileName of seedFiles) {
    const target = assertConfinedToDir(
      path.resolve(paths.configDir, fileName),
      paths.configDir,
      fileName
    );
    if (fs.existsSync(target)) {
      preserved.push(fileName);
      continue;
    }
    const source = path.resolve(paths.defaultConfigDir, fileName);
    if (fs.existsSync(source)) {
      fs.copyFileSync(source, target);
      seeded.push(fileName);
    }
  }

  return { seeded, preserved };
}

/**
 * Checks whether the native Windows SendInput helper files exist at `nativeDir`.
 */
export function inspectNativeHelperFiles(nativeDir) {
  const resolvedDir = path.resolve(nativeDir);
  const exePath = path.resolve(resolvedDir, 'WinSendInput.exe');
  const ps1Path = path.resolve(resolvedDir, 'win-sendinput.ps1');
  const csPath = path.resolve(resolvedDir, 'WinSendInput.cs');
  return {
    nativeDir: resolvedDir,
    exeExists: fs.existsSync(exePath),
    ps1Exists: fs.existsSync(ps1Path),
    csExists: fs.existsSync(csPath),
    exePath,
    ps1Path,
    csPath,
    available: fs.existsSync(exePath) || fs.existsSync(ps1Path),
  };
}
