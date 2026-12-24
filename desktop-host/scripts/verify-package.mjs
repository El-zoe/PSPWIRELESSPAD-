import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`Package verification failed: ${msg}`);
  }
}

const requiredFiles = [
  'package.json',
  'electron-builder.yml',
  'electron/main.cjs',
  'electron/preload.cjs',
  'electron/splash.html',
  'electron/updater.cjs',
  'src/appPaths.js',
  'src/preferencesConfig.js',
  'src/server.js',
  'src/dashboardHtml.js',
  'native/win-sendinput.ps1',
  'native/WinSendInput.cs',
  'config/key-mappings.json',
  'config/analog-settings.json',
  'build/icon.ico',
  'build/icon.png',
  'build/icon-256.png',
  'build/tray-icon.png',
  'build/icon.svg',
  'installer/installer.nsh',
  'scripts/build-installer.ps1',
  'build-windows.bat',
  'WINDOWS_INSTALLER_GUIDE.md',
];

for (const rel of requiredFiles) {
  assert(fs.existsSync(path.join(ROOT, rel)), `Missing required file: ${rel}`);
}

// Verify package.json metadata
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
assert(pkg.version === '1.0.0', `Expected version 1.0.0, found ${pkg.version}`);
assert(pkg.main === 'electron/main.cjs', 'package.json main must point to electron/main.cjs');
assert(Boolean(pkg.optionalDependencies?.vigemclient), 'vigemclient must remain optional');

// Verify binary Windows ICO header
const ico = fs.readFileSync(path.join(ROOT, 'build/icon.ico'));
assert(ico.length > 1000, 'icon.ico appears unexpectedly small');
assert(ico.readUInt16LE(0) === 0 && ico.readUInt16LE(2) === 1, 'Invalid ICO header magic');
const count = ico.readUInt16LE(4);
assert(count >= 5, `Expected multi-resolution icon.ico (>=5 entries), found ${count}`);

// Verify Electron security invariants
const mainSrc = fs.readFileSync(path.join(ROOT, 'electron/main.cjs'), 'utf8');
assert(mainSrc.includes('contextIsolation: true'), 'contextIsolation must be true');
assert(mainSrc.includes('nodeIntegration: false'), 'nodeIntegration must be false');
assert(mainSrc.includes('sandbox: true'), 'sandbox must be true');
assert(mainSrc.includes('requestSingleInstanceLock'), 'Single instance lock required');
assert(mainSrc.includes('Content-Security-Policy'), 'CSP header enforcement required');
assert(mainSrc.includes('setWindowOpenHandler'), 'Window open blocking required');
assert(mainSrc.includes('will-navigate'), 'Navigation blocking required');

const builderYml = fs.readFileSync(path.join(ROOT, 'electron-builder.yml'), 'utf8');
assert(builderYml.includes('PSP-Wireless-Pad-Setup-${version}.${ext}'), 'Installer artifactName must match');
assert(builderYml.includes('deleteAppDataOnUninstall: false'), 'User data must persist across uninstall/upgrade');
assert(builderYml.includes('createDesktopShortcut: true'), 'Desktop shortcut required');
assert(builderYml.includes('createStartMenuShortcut: true'), 'Start menu shortcut required');
assert(builderYml.includes('publish: []'), 'Unverified auto-update publishing must stay disabled');
assert(!/^\s+publisherName:/m.test(builderYml), 'Deprecated win.publisherName breaks electron-builder v26 schema');
assert(builderYml.includes('include: installer/installer.nsh'), 'NSIS config must include installer/installer.nsh');

// Verify custom NSIS script safety invariants
const nshSrc = fs.readFileSync(path.join(ROOT, 'installer/installer.nsh'), 'utf8');
assert(nshSrc.includes('profile=private'), 'NSIS firewall rule must be scoped strictly to profile=private');
assert(!/profile=(public|any)\b/i.test(nshSrc), 'NSIS firewall rule must never allow public/any profiles');
assert(!/ViGEmBus/i.test(nshSrc.replace(/;.*$/gm, '')), 'NSIS script must never install ViGEmBus driver');
assert(nshSrc.includes('customUnInstall'), 'NSIS script must clean up optional firewall rule on uninstall');

console.log('Package verification PASSED:');
console.log(`  - All ${requiredFiles.length} required desktop packaging assets present`);
console.log(`  - Windows icon.ico valid (${count} resolutions, ${ico.length} bytes)`);
console.log('  - Electron security invariants, NSIS hooks & installer guide verified');
console.log('  - Note: Compiling PSP-Wireless-Pad-Setup-1.0.0.exe requires running `build-windows.bat` on Windows or the GitHub Actions windows-latest workflow.');
