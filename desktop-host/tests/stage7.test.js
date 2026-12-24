import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  APP_NAME,
  APP_VERSION,
  assertConfinedToDir,
  ensureUserConfigSeeded,
  inspectNativeHelperFiles,
  resolveAppPaths,
} from '../src/appPaths.js';
import { loadAnalogConfig, saveAnalogConfig } from '../src/analogConfig.js';
import { BackendManager } from '../src/backendManager.js';
import { renderDashboardHtml } from '../src/dashboardHtml.js';
import { loadMappingConfig } from '../src/mappingConfig.js';
import { NativeWinSendInputBackend } from '../src/nativeWinHelper.js';
import {
  loadPreferences,
  savePreferences,
  sanitizePreferences,
} from '../src/preferencesConfig.js';
import { loadGameProfiles, saveGameProfiles } from '../src/profilesConfig.js';
import { VirtualGamepadBackend } from '../src/virtualGamepadBackend.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DESKTOP_ROOT = path.resolve(__dirname, '..');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('app paths resolve packaged resources vs mutable userData and preserve edits on upgrade', () => {
  const userDataDir = makeTempDir('psp-pad-userdata-');
  try {
    const paths = resolveAppPaths({
      isPackaged: true,
      resourcesDir: DESKTOP_ROOT,
      userDataDir,
    });

    assert.equal(paths.appName, 'PSP Wireless Pad');
    assert.equal(paths.version, '1.0.0');
    assert.equal(paths.userDataDir, userDataDir);
    assert.equal(paths.configDir, path.join(userDataDir, 'config'));
    assert.ok(paths.nativeDir.endsWith(path.sep + 'native'));

    // First-launch seeding copies default templates into userData
    const firstSeed = ensureUserConfigSeeded(paths);
    assert.ok(firstSeed.seeded.includes('key-mappings.json'));
    assert.ok(firstSeed.seeded.includes('analog-settings.json'));
    assert.equal(fs.existsSync(paths.keyMappingsPath), true);
    assert.equal(fs.existsSync(paths.analogSettingsPath), true);

    // Simulate user customizing key-mappings.json in userData
    const customized = JSON.parse(fs.readFileSync(paths.keyMappingsPath, 'utf8'));
    customized.mappings.CROSS = 'KeyZ';
    fs.writeFileSync(paths.keyMappingsPath, JSON.stringify(customized, null, 2), 'utf8');

    // Simulate app upgrade re-running seed -> MUST preserve user edits!
    const upgradeSeed = ensureUserConfigSeeded(paths);
    assert.equal(upgradeSeed.seeded.length, 0);
    assert.ok(upgradeSeed.preserved.includes('key-mappings.json'));

    const loaded = loadMappingConfig(paths.keyMappingsPath, paths.configDir);
    assert.equal(loaded.mappings.CROSS, 'KeyZ');
  } finally {
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
});

test('path confinement blocks directory traversal across config helpers', () => {
  const baseDir = makeTempDir('psp-pad-confine-');
  try {
    const outside = path.resolve(baseDir, '..', 'evil.json');
    assert.throws(() => assertConfinedToDir(outside, baseDir, 'Test'));
    assert.throws(() => loadMappingConfig(outside, baseDir));
    assert.throws(() => loadAnalogConfig(outside, baseDir));
    assert.throws(() => loadGameProfiles(outside, baseDir));
    assert.throws(() => loadPreferences(outside, baseDir));
  } finally {
    fs.rmSync(baseDir, { recursive: true, force: true });
  }
});

test('preferences, analog settings, and game profiles persist atomically inside userData', () => {
  const userDataDir = makeTempDir('psp-pad-persist-');
  const configDir = path.join(userDataDir, 'config');
  try {
    const prefPath = path.join(configDir, 'desktop-preferences.json');
    const saved = savePreferences(
      {
        firstLaunchComplete: true,
        minimizeToTray: false,
        preferredBackend: 'virtual-gamepad',
        savedPort: 9001,
        customLayouts: [
          {
            id: 'tablet-wide',
            name: 'Tablet Wide',
            controls: { CROSS: { xPct: 85, yPct: 70, scale: 1.2, opacity: 0.9 } },
          },
        ],
      },
      prefPath,
      configDir
    );
    assert.equal(saved.firstLaunchComplete, true);
    assert.equal(saved.minimizeToTray, false);
    assert.equal(saved.preferredBackend, 'virtual-gamepad');
    assert.equal(saved.savedPort, 9001);

    const reloaded = loadPreferences(prefPath, configDir).preferences;
    assert.equal(reloaded.savedPort, 9001);
    assert.equal(reloaded.customLayouts[0].id, 'tablet-wide');

    // Invalid port falls back cleanly
    const clean = sanitizePreferences({ savedPort: 80 });
    assert.equal(clean.savedPort, 8765);

    // Analog & profile persistence in isolated userData dir
    const anPath = path.join(configDir, 'analog-settings.json');
    saveAnalogConfig({ deadzone: 0.14, smoothing: 0.25 }, anPath, configDir);
    assert.equal(loadAnalogConfig(anPath, configDir).settings.deadzone, 0.14);

    const profPath = path.join(configDir, 'game-profiles.json');
    saveGameProfiles(
      {
        activeProfileId: 'g-1',
        profiles: [
          { id: 'g-1', name: 'Monster Hunter', backendPreference: 'keyboard', analog: { deadzone: 0.1 } },
        ],
      },
      profPath,
      configDir
    );
    assert.equal(loadGameProfiles(profPath, configDir).activeProfileId, 'g-1');
  } finally {
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
});

test('packaged native helper files, driver detection honesty, and keyboard fallback safety', async () => {
  const helper = inspectNativeHelperFiles(path.join(DESKTOP_ROOT, 'native'));
  assert.equal(helper.ps1Exists, true, 'win-sendinput.ps1 must exist for packaging');
  assert.equal(helper.csExists, true, 'WinSendInput.cs must exist for packaging');
  assert.equal(helper.available, true);

  const nativeBackend = new NativeWinSendInputBackend(null, {
    nativeDir: path.join(DESKTOP_ROOT, 'native'),
  });
  assert.equal(nativeBackend.getInfo().ps1Available, true);

  // Non-Windows Linux preview honestly refuses to simulate Windows SendInput or ViGEmBus
  const vg = new VirtualGamepadBackend({ platformOverride: 'linux' });
  assert.equal(vg.getInfo().status, 'unavailable');
  assert.equal(await vg.start(), false);

  const userDataDir = makeTempDir('psp-pad-safety-');
  try {
    const paths = resolveAppPaths({ userDataDir, resourcesDir: DESKTOP_ROOT });
    ensureUserConfigSeeded(paths);
    const mgr = new BackendManager({
      configDir: paths.configDir,
      keyConfigPath: paths.keyMappingsPath,
      analogConfigPath: paths.analogSettingsPath,
      nativeDir: paths.nativeDir,
      virtualGamepad: vg,
    });
    // Injection MUST start disabled by default
    assert.notEqual(mgr.getOverallStatus(), 'ready');
    mgr.emergencyStop();
    assert.equal(mgr.getOverallStatus(), 'emergency_stopped');
    mgr.dispose();
  } finally {
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
});

test('Electron security hardening, single-instance lock, updater safety, and ICO assets', () => {
  const mainSrc = fs.readFileSync(path.join(DESKTOP_ROOT, 'electron/main.cjs'), 'utf8');
  const preloadSrc = fs.readFileSync(path.join(DESKTOP_ROOT, 'electron/preload.cjs'), 'utf8');
  const updaterSrc = fs.readFileSync(path.join(DESKTOP_ROOT, 'electron/updater.cjs'), 'utf8');
  const builderYml = fs.readFileSync(path.join(DESKTOP_ROOT, 'electron-builder.yml'), 'utf8');

  // Electron security checks
  assert.ok(mainSrc.includes('contextIsolation: true'));
  assert.ok(mainSrc.includes('nodeIntegration: false'));
  assert.ok(mainSrc.includes('sandbox: true'));
  assert.ok(mainSrc.includes('webSecurity: true'));
  assert.ok(mainSrc.includes('requestSingleInstanceLock()'));
  assert.ok(mainSrc.includes('isTrustedSender(event)'));
  assert.ok(mainSrc.includes('Content-Security-Policy'));
  assert.ok(mainSrc.includes('will-navigate'));
  assert.ok(mainSrc.includes('will-attach-webview'));
  assert.ok(mainSrc.includes('setWindowOpenHandler'));
  assert.ok(mainSrc.includes('Exit Application'));

  // Preload must NOT expose raw ipcRenderer
  assert.ok(preloadSrc.includes('contextBridge.exposeInMainWorld'));
  assert.ok(!preloadSrc.includes('ipcRenderer,'));
  assert.ok(!preloadSrc.includes('eval('));

  // Updater must NOT auto-download or auto-install from unverified sources
  assert.ok(updaterSrc.includes('autoUpdateEnabled: false'));
  assert.ok(updaterSrc.includes('autoDownload: false'));
  assert.ok(updaterSrc.includes('SmartScreen'));

  // Packaging metadata
  const pkg = JSON.parse(fs.readFileSync(path.join(DESKTOP_ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, APP_VERSION);
  assert.equal(pkg.main, 'electron/main.cjs');
  assert.ok(pkg.scripts['desktop:dev']);
  assert.ok(pkg.scripts['build:win:portable']);
  assert.ok(pkg.scripts['build:win:installer']);
  assert.ok(pkg.scripts['build:prod']);
  assert.ok(builderYml.includes('PSP-Wireless-Pad-Setup-${version}.${ext}'));
  assert.ok(builderYml.includes('deleteAppDataOnUninstall: false'));
  assert.ok(builderYml.includes('runAfterFinish: true'));
  assert.ok(builderYml.includes('createDesktopShortcut: true'));
  assert.ok(builderYml.includes('createStartMenuShortcut: true'));
  assert.ok(builderYml.includes('publish: []'));
  assert.ok(!/^\s+publisherName:/m.test(builderYml));

  // Valid multi-size Windows icon.ico
  const ico = fs.readFileSync(path.join(DESKTOP_ROOT, 'build/icon.ico'));
  assert.equal(ico.readUInt16LE(0), 0);
  assert.equal(ico.readUInt16LE(2), 1);
  assert.ok(ico.readUInt16LE(4) >= 5);
});

test('dashboard HTML renders Stage 7 branding v1.0.0, 8-step wizard, firewall, and about views', () => {
  const html = renderDashboardHtml({
    isLoopback: true,
    pin: '654321',
    port: 8765,
    addresses: [],
    hostName: 'WIN11-PC',
    appVersion: APP_VERSION,
    isDesktopApp: true,
  });

  const requiredLabels = [
    APP_NAME,
    `v${APP_VERSION}`,
    'First-Launch Setup Wizard',
    '1. Welcome',
    '2. System',
    '3. Mode',
    '4. Driver',
    '5. Connect',
    '6. Test',
    '7. PPSSPP',
    '8. Finish',
    'About PSP Wireless Pad',
    'Windows Private Network Firewall Guidance',
    '-Profile Private',
    'Update Readiness &amp; Code Signing',
    'SmartScreen',
    'Exit Application',
  ];
  for (const label of requiredLabels) {
    assert.ok(html.includes(label), `Missing Stage 7 UI label: ${label}`);
  }
});

test('automated NSIS installer script, zero-terminal packager, and guide enforce safety defaults', () => {
  const builderYml = fs.readFileSync(path.join(DESKTOP_ROOT, 'electron-builder.yml'), 'utf8');
  const nshSrc = fs.readFileSync(path.join(DESKTOP_ROOT, 'installer/installer.nsh'), 'utf8');
  const ps1Src = fs.readFileSync(path.join(DESKTOP_ROOT, 'scripts/build-installer.ps1'), 'utf8');
  const batSrc = fs.readFileSync(path.join(DESKTOP_ROOT, 'build-windows.bat'), 'utf8');
  const guideSrc = fs.readFileSync(path.join(DESKTOP_ROOT, 'WINDOWS_INSTALLER_GUIDE.md'), 'utf8');

  // electron-builder.yml hooks custom NSIS script
  assert.ok(builderYml.includes('include: installer/installer.nsh'));

  // NSIS custom hooks safety invariants
  assert.ok(nshSrc.includes('!macro customInit'));
  assert.ok(nshSrc.includes('!macro customInstall'));
  assert.ok(nshSrc.includes('!macro customUnInstall'));
  assert.ok(nshSrc.includes('com.pspwirelesspad.desktop'));
  assert.ok(nshSrc.includes('MB_YESNO'));
  assert.ok(nshSrc.includes('/SD IDNO'));
  assert.ok(nshSrc.includes('profile=private'));
  assert.ok(!/profile=(public|any)\b/i.test(nshSrc));
  assert.ok(!/ViGEmBus/i.test(nshSrc.replace(/;.*$/gm, '')));

  // PowerShell builder script checks Node 18+, builds, checksums, opens Explorer
  assert.ok(ps1Src.includes('OpenJS.NodeJS.LTS'));
  assert.ok(ps1Src.includes('npm run build:prod'));
  assert.ok(ps1Src.includes('npm test'));
  assert.ok(ps1Src.includes('CSC_IDENTITY_AUTO_DISCOVERY'));
  assert.ok(ps1Src.includes('npm run build:win'));
  assert.ok(ps1Src.includes('SHA256SUMS.txt'));
  assert.ok(ps1Src.includes('build-installer.log'));
  assert.ok(ps1Src.includes('explorer.exe'));

  // Batch launcher delegates cleanly to PowerShell script
  assert.ok(batSrc.includes('scripts\\build-installer.ps1'));

  // Installer guide covers all 3 paths and security expectations
  assert.ok(guideSrc.includes('PSP-Wireless-Pad-Setup-1.0.0.exe'));
  assert.ok(guideSrc.includes('build-windows.bat'));
  assert.ok(guideSrc.includes('GitHub Actions'));
  assert.ok(guideSrc.includes('SHA256SUMS.txt'));
  assert.ok(guideSrc.includes('profile') || guideSrc.includes('Private'));
  assert.ok(guideSrc.includes('%APPDATA%\\PSP Wireless Pad\\'));
});

