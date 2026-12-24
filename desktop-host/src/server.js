import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { URL, fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import {
  APP_NAME,
  APP_VERSION,
  ensureUserConfigSeeded,
  inspectNativeHelperFiles,
  resolveAppPaths,
} from './appPaths.js';
import { BackendManager } from './backendManager.js';
import { HostControllerState } from './controllerState.js';
import { renderDashboardHtml } from './dashboardHtml.js';
import { StructuredLogger } from './logger.js';
import { getNetworkAddresses } from './network.js';
import { PerformanceMonitor } from './perfMonitor.js';
import { loadPreferences, savePreferences } from './preferencesConfig.js';
import { loadGameProfiles, saveGameProfiles } from './profilesConfig.js';
import {
  CLIENT_TIMEOUT_MS,
  HEARTBEAT_INTERVAL_MS,
  MAX_PAYLOAD_BYTES,
  PROTOCOL_VERSION,
  parseClientMessage,
} from './protocol.js';
import { PairingSecurity, isLoopbackAddress } from './security.js';
import { DRIVER_METADATA } from './virtualGamepadBackend.js';

const DASHBOARD_MIN_INTERVAL_MS = 33; // ~30 Hz max during continuous analog sweeps

function buildDashboardCsp(port) {
  return [
    "default-src 'self'",
    `connect-src 'self' http://127.0.0.1:${port} http://localhost:${port} ws://127.0.0.1:${port} ws://localhost:${port}`,
    "img-src 'self' data:",
    "style-src 'self' 'unsafe-inline'",
    "script-src 'self' 'unsafe-inline'",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    "form-action 'self'",
  ].join('; ');
}

function buildFirewallCommand(port) {
  return `New-NetFirewallRule -DisplayName "PSP Wireless Pad Host" -Direction Inbound -Action Allow -Protocol TCP -LocalPort ${port} -Profile Private`;
}

function readJsonBody(req, maxBytes = 2048) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, body) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  });
  res.end(JSON.stringify(body));
}

function requireLocalDashboardPost(req, res, loopback) {
  if (!loopback || req.headers['x-requested-with'] !== 'dashboard') {
    sendJson(res, 403, {
      error: 'Host and input backend controls are allowed only from localhost dashboard.',
    });
    return false;
  }
  return true;
}

/**
 * Starts the PSP Wireless Pad desktop host server.
 * Supports both standalone CLI execution (`node src/server.js`) and in-process
 * embedding inside the packaged Electron Windows application.
 */
export async function startDesktopHost(options = {}) {
  const PORT = Number(
    options.port || process.env.PORT || process.env.PSP_PAD_PORT || 8765
  );
  const HOST = options.bindHost || process.env.PSP_PAD_BIND || '0.0.0.0';
  const HOST_NAME = os.hostname();
  const paths = resolveAppPaths({
    isPackaged: options.isPackaged,
    resourcesDir: options.resourcesDir,
    nativeDir: options.nativeDir,
    defaultConfigDir: options.defaultConfigDir,
    userDataDir: options.userDataDir,
  });

  // Ensure mutable user-data config directory exists and seed missing defaults
  const seedResult = ensureUserConfigSeeded(paths);

  const security = new PairingSecurity(
    options.pin !== undefined ? options.pin : process.env.PSP_PAD_PIN
  );
  const state = new HostControllerState();
  const logger = new StructuredLogger();
  const perf = new PerformanceMonitor();
  let profilesStore = loadGameProfiles(paths.gameProfilesPath, paths.configDir);
  let prefsStore = loadPreferences(paths.preferencesPath, paths.configDir);

  let activeControllerSocket = null;
  let activeControllerLastSeen = 0;
  let activeControllerMaxSeq = 0;
  let dashboardBroadcastTimer = null;
  let lastDashboardBroadcastAt = 0;
  let stopped = false;

  const dashboardClients = new Set();
  const onStatusChange =
    typeof options.onStatusChange === 'function' ? options.onStatusChange : () => {};

  const backends = new BackendManager({
    configDir: paths.configDir,
    keyConfigPath: paths.keyMappingsPath,
    analogConfigPath: paths.analogSettingsPath,
    nativeDir: paths.nativeDir,
    onEvent(kind, message) {
      state.pushEvent(kind, message);
      const level =
        kind === 'error' ? 'error' : kind === 'reset' ? 'safety' : 'info';
      logger.log(level, 'backend', message);
      broadcastDashboard(true);
    },
  });

  // Restore saved backend preference ONLY as selected (output remains strictly disabled by default)
  if (prefsStore.preferences.preferredBackend === 'virtual-gamepad') {
    backends.selectBackend('virtual-gamepad');
  }

  function buildAppInfo() {
    const helperFiles = inspectNativeHelperFiles(paths.nativeDir);
    const vg = backends.virtualGamepad.getInfo();
    return {
      appName: APP_NAME,
      version: APP_VERSION,
      isPackaged: paths.isPackaged,
      isElectron: Boolean(options.isElectron),
      hostName: HOST_NAME,
      port: PORT,
      bindHost: HOST,
      platform: process.platform,
      arch: process.arch,
      nodeVersion: process.version,
      paths: {
        userDataDir: paths.userDataDir,
        configDir: paths.configDir,
        nativeDir: paths.nativeDir,
        keyMappingsPath: paths.keyMappingsPath,
        analogSettingsPath: paths.analogSettingsPath,
        gameProfilesPath: paths.gameProfilesPath,
        preferencesPath: paths.preferencesPath,
      },
      configSeed: seedResult,
      nativeHelper: helperFiles,
      virtualGamepad: {
        status: vg.status,
        windowsVersion: vg.windowsVersion,
        windowsSupported: vg.windowsSupported,
        bindingAvailable: vg.bindingAvailable,
        driverAvailable: vg.driverAvailable,
        controllerConnected: vg.controllerConnected,
        lastError: vg.lastError,
        driverInfo: DRIVER_METADATA,
      },
      firewall: {
        port: PORT,
        profile: 'Private',
        command: buildFirewallCommand(PORT),
        note: 'Allow TCP port only on Windows Private networks. Never expose to Public networks or disable Windows Defender Firewall.',
      },
      update: {
        currentVersion: APP_VERSION,
        channel: 'manual-verified-only',
        autoUpdateEnabled: false,
        policy:
          'Automatic downloads from unverified sources are disabled. Updates require signed releases verified over HTTPS.',
        codeSigningNote:
          'Unsigned Windows builds may trigger Windows Defender SmartScreen ("Windows protected your PC") until signed with an OV/EV code-signing certificate.',
      },
    };
  }

  function buildSystemCheck() {
    const helper = inspectNativeHelperFiles(paths.nativeDir);
    const vg = backends.virtualGamepad.getInfo();
    const addresses = getNetworkAddresses(PORT);
    const isWindows = process.platform === 'win32';
    const isX64 = process.arch === 'x64';
    return {
      checkedAt: new Date().toISOString(),
      checks: [
        {
          id: 'os',
          label: 'Operating System (Windows 10/11 64-bit recommended)',
          status: isWindows && vg.windowsSupported ? 'ok' : isWindows ? 'warn' : 'info',
          detail: `${vg.windowsVersion} · ${process.arch}`,
        },
        {
          id: 'arch',
          label: 'Architecture',
          status: isX64 ? 'ok' : 'warn',
          detail: `${process.arch} (Windows installer targets x64)`,
        },
        {
          id: 'network',
          label: 'Local Wi-Fi / Hotspot IPv4 Address',
          status: addresses.length > 0 ? 'ok' : 'warn',
          detail:
            addresses.length > 0
              ? `${addresses.length} LAN/hotspot address(es): ${addresses.map((a) => a.address).join(', ')}`
              : 'No external IPv4 found yet. Connect PC and phone to the same Wi-Fi or Android hotspot.',
        },
        {
          id: 'native-helper',
          label: 'Native Windows SendInput Helper Files (Keyboard Mode)',
          status: helper.available ? (isWindows ? 'ok' : 'info') : 'error',
          detail: helper.available
            ? `Found ${helper.exeExists ? 'WinSendInput.exe' : 'win-sendinput.ps1'} in ${helper.nativeDir}`
            : `Missing helper files in ${helper.nativeDir}`,
        },
        {
          id: 'virtual-gamepad',
          label: 'Virtual Gamepad Driver (ViGEmBus v1.22.0)',
          status: vg.driverAvailable ? 'ok' : 'warn',
          detail: vg.lastError || 'ViGEmBus driver detected and ready.',
          downloadUrl: DRIVER_METADATA.driverDownloadUrl,
        },
        {
          id: 'user-data',
          label: 'Writable User Data Directory',
          status: 'ok',
          detail: paths.configDir,
        },
        {
          id: 'firewall',
          label: 'Windows Firewall Guidance (Private Profile Only)',
          status: 'info',
          detail: `TCP port ${PORT} should be allowed on Private networks only.`,
          command: buildFirewallCommand(PORT),
        },
      ],
      addresses,
      activeBackend: backends.getActiveBackend(),
      nativeHelper: helper,
      virtualGamepad: vg,
    };
  }

  function buildSnapshot() {
    return state.toSnapshot(
      backends.getOverallStatus(),
      backends.toSnapshot(),
      perf.toSnapshot()
    );
  }

  function notifyHostObserver() {
    try {
      onStatusChange({
        port: PORT,
        pin: security.getPin(),
        addresses: getNetworkAddresses(PORT),
        connected: state.connected,
        deviceName: state.deviceName,
        activeBackend: backends.getActiveBackend(),
        overallStatus: backends.getOverallStatus(),
      });
    } catch {
      // Never break host loop on observer errors
    }
  }

  function broadcastDashboardNow() {
    lastDashboardBroadcastAt = Date.now();
    if (dashboardBroadcastTimer) {
      clearTimeout(dashboardBroadcastTimer);
      dashboardBroadcastTimer = null;
    }
    notifyHostObserver();
    if (dashboardClients.size === 0) return;
    const payload = JSON.stringify({
      type: 'snapshot',
      data: buildSnapshot(),
    });
    for (const ws of dashboardClients) {
      if (ws.readyState === 1) {
        ws.send(payload);
      }
    }
  }

  function broadcastDashboard(immediate = false) {
    if (immediate) {
      broadcastDashboardNow();
      return;
    }
    const elapsed = Date.now() - lastDashboardBroadcastAt;
    if (elapsed >= DASHBOARD_MIN_INTERVAL_MS) {
      broadcastDashboardNow();
      return;
    }
    if (!dashboardBroadcastTimer) {
      dashboardBroadcastTimer = setTimeout(
        broadcastDashboardNow,
        Math.max(5, DASHBOARD_MIN_INTERVAL_MS - elapsed)
      );
    }
  }

  function notifyActiveControllerBridgeStatus() {
    if (activeControllerSocket && activeControllerSocket.readyState === 1) {
      activeControllerSocket.send(
        JSON.stringify({
          type: 'bridge_status',
          bridgeStatus: backends.getOverallStatus(),
        })
      );
    }
  }

  function disconnectActiveController(reason, closeCode = 1000) {
    backends.releaseAll(reason);
    perf.recordDisconnect();
    activeControllerMaxSeq = 0;
    if (activeControllerSocket) {
      const sock = activeControllerSocket;
      activeControllerSocket = null;
      try {
        if (sock.readyState === 1) {
          sock.send(JSON.stringify({ type: 'reset', reason }));
          sock.close(closeCode, reason);
        } else {
          sock.terminate();
        }
      } catch {
        // Ignore close error
      }
    }
    state.setDisconnected(reason);
    logger.safety('connection', `Controller disconnected: ${reason}`);
    broadcastDashboard(true);
  }

  const server = http.createServer(async (req, res) => {
    const remoteIp = req.socket.remoteAddress || '';
    const loopback = isLoopbackAddress(remoteIp);
    const parsedUrl = new URL(
      req.url || '/',
      `http://${req.headers.host || 'localhost'}`
    );

    if (req.method === 'GET' && parsedUrl.pathname === '/api/health') {
      sendJson(res, 200, {
        ok: true,
        appName: APP_NAME,
        version: APP_VERSION,
        hostName: HOST_NAME,
        protocolVersion: PROTOCOL_VERSION,
        controllerConnected: state.connected,
        activeBackend: backends.getActiveBackend(),
        bridgeStatus: backends.getOverallStatus(),
        platform: process.platform,
      });
      return;
    }

    if (req.method === 'GET' && parsedUrl.pathname === '/api/status') {
      sendJson(res, 200, buildSnapshot());
      return;
    }

    // --- Stage 7 Desktop App Info, System Check, Preferences & Update Status (loopback-only) ---
    if (req.method === 'GET' && parsedUrl.pathname === '/api/app/info') {
      if (!loopback) {
        sendJson(res, 403, { error: 'App info is restricted to localhost.' });
        return;
      }
      sendJson(res, 200, buildAppInfo());
      return;
    }

    if (req.method === 'GET' && parsedUrl.pathname === '/api/system/check') {
      if (!loopback) {
        sendJson(res, 403, { error: 'System checks are restricted to localhost.' });
        return;
      }
      sendJson(res, 200, buildSystemCheck());
      return;
    }

    if (req.method === 'GET' && parsedUrl.pathname === '/api/update/status') {
      if (!loopback) {
        sendJson(res, 403, { error: 'Update info is restricted to localhost.' });
        return;
      }
      sendJson(res, 200, buildAppInfo().update);
      return;
    }

    if (req.method === 'GET' && parsedUrl.pathname === '/api/preferences') {
      if (!loopback) {
        sendJson(res, 403, { error: 'Preferences are restricted to localhost.' });
        return;
      }
      sendJson(res, 200, {
        ...prefsStore,
        configPath: paths.preferencesPath,
      });
      return;
    }

    if (req.method === 'POST' && parsedUrl.pathname === '/api/preferences') {
      if (!requireLocalDashboardPost(req, res, loopback)) return;
      try {
        const body = await readJsonBody(req, 16384);
        const saved = savePreferences(
          body,
          paths.preferencesPath,
          paths.configDir
        );
        prefsStore = {
          source: 'file',
          configPath: paths.preferencesPath,
          preferences: saved,
        };
        logger.info('preferences', 'Saved desktop preferences to user data.');
        sendJson(res, 200, { ok: true, preferences: saved });
      } catch (err) {
        sendJson(res, 400, { error: err.message });
      }
      return;
    }

    if (req.method === 'POST' && parsedUrl.pathname === '/api/regenerate-pin') {
      if (!requireLocalDashboardPost(req, res, loopback)) return;
      const newPin = security.regeneratePin();
      disconnectActiveController('pin_regenerated', 4001);
      logger.safety('security', 'Pairing PIN regenerated and active session revoked.');
      console.log(`[security] Pairing PIN regenerated: ${newPin}`);
      sendJson(res, 200, { pin: newPin });
      return;
    }

    // --- Stage 6 Diagnostics Export & Game Profiles (loopback-only, redacted) ---
    if (req.method === 'GET' && parsedUrl.pathname === '/api/diagnostics/export') {
      if (!loopback) {
        sendJson(res, 403, { error: 'Diagnostic export is restricted to localhost.' });
        return;
      }
      const report = {
        exportedAt: new Date().toISOString(),
        app: `${APP_NAME} Desktop Host`,
        version: APP_VERSION,
        note: 'Pairing PINs and session tokens are automatically redacted from this report.',
        environment: {
          hostName: HOST_NAME,
          platform: process.platform,
          arch: process.arch,
          nodeVersion: process.version,
          isPackaged: paths.isPackaged,
          port: PORT,
        },
        connection: {
          connected: state.connected,
          deviceName: state.deviceName,
          totalPackets: state.totalPackets,
          packetsPerSecond: state.getPacketsPerSecond(),
          lastResetReason: state.lastResetReason,
        },
        backend: {
          activeBackend: backends.getActiveBackend(),
          overallStatus: backends.getOverallStatus(),
          analogSettings: backends.analogSettings,
          virtualGamepad: backends.virtualGamepad.getInfo(),
        },
        performance: perf.toSnapshot(),
        logs: logger.getSummary(),
      };
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Disposition':
          'attachment; filename="psp-pad-host-diagnostics.json"',
      });
      res.end(JSON.stringify(report, null, 2));
      return;
    }

    if (req.method === 'GET' && parsedUrl.pathname === '/api/profiles') {
      if (!loopback) {
        sendJson(res, 403, { error: 'Profiles are restricted to localhost.' });
        return;
      }
      sendJson(res, 200, profilesStore);
      return;
    }

    if (req.method === 'POST' && parsedUrl.pathname === '/api/profiles/save') {
      if (!requireLocalDashboardPost(req, res, loopback)) return;
      try {
        const body = await readJsonBody(req, 32768);
        const saved = saveGameProfiles(
          body,
          paths.gameProfilesPath,
          paths.configDir
        );
        profilesStore = {
          ...saved,
          source: 'file',
          configPath: paths.gameProfilesPath,
        };
        logger.info('profiles', `Saved ${saved.profiles.length} game profile(s).`);
        broadcastDashboard(true);
        sendJson(res, 200, { ok: true, profiles: profilesStore });
      } catch (err) {
        logger.warn('profiles', `Failed to save profiles: ${err.message}`);
        sendJson(res, 400, { error: err.message });
      }
      return;
    }

    if (req.method === 'POST' && parsedUrl.pathname === '/api/profiles/apply') {
      if (!requireLocalDashboardPost(req, res, loopback)) return;
      try {
        const body = await readJsonBody(req);
        const profile = profilesStore.profiles.find((p) => p.id === body.id);
        if (!profile) {
          sendJson(res, 404, { error: 'Game profile not found.' });
          return;
        }
        profilesStore.activeProfileId = profile.id;
        saveGameProfiles(profilesStore, paths.gameProfilesPath, paths.configDir);
        backends.updateAnalogSettings(profile.analog);
        backends.selectBackend(profile.backendPreference);
        logger.info(
          'profiles',
          `Applied profile "${profile.name}" (backend: ${profile.backendPreference}).`
        );
        notifyActiveControllerBridgeStatus();
        broadcastDashboard(true);
        sendJson(res, 200, { ok: true, profile, snapshot: backends.toSnapshot() });
      } catch (err) {
        sendJson(res, 400, { error: err.message });
      }
      return;
    }

    // --- Stage 5 Backend Selection (strict mutual exclusion) ---
    if (req.method === 'POST' && parsedUrl.pathname === '/api/backend/select') {
      if (!requireLocalDashboardPost(req, res, loopback)) return;
      try {
        const body = await readJsonBody(req);
        const target =
          body.backend === 'virtual-gamepad' ? 'virtual-gamepad' : 'keyboard';
        const snapshot = backends.selectBackend(target);
        savePreferences(
          { preferredBackend: target },
          paths.preferencesPath,
          paths.configDir
        );
        notifyActiveControllerBridgeStatus();
        broadcastDashboard(true);
        sendJson(res, 200, { ok: true, snapshot });
      } catch (err) {
        sendJson(res, 400, { error: err.message });
      }
      return;
    }

    // --- Stage 5 Virtual Gamepad Routes ---
    if (req.method === 'POST' && parsedUrl.pathname === '/api/gamepad/probe') {
      if (!requireLocalDashboardPost(req, res, loopback)) return;
      const info = backends.probeVirtualGamepad();
      broadcastDashboard(true);
      sendJson(res, 200, { ok: true, virtualGamepad: info });
      return;
    }

    if (req.method === 'POST' && parsedUrl.pathname === '/api/gamepad/enable') {
      if (!requireLocalDashboardPost(req, res, loopback)) return;
      try {
        const body = await readJsonBody(req);
        const result = await backends.enableVirtualGamepad({
          confirmed: body.confirmed === true,
        });
        notifyActiveControllerBridgeStatus();
        broadcastDashboard(true);
        sendJson(res, result.ok ? 200 : 409, result);
      } catch (err) {
        sendJson(res, 400, { error: err.message });
      }
      return;
    }

    if (req.method === 'POST' && parsedUrl.pathname === '/api/gamepad/disable') {
      if (!requireLocalDashboardPost(req, res, loopback)) return;
      const snapshot = backends.disableVirtualGamepad('user_disabled');
      notifyActiveControllerBridgeStatus();
      broadcastDashboard(true);
      sendJson(res, 200, { ok: true, snapshot });
      return;
    }

    // --- Stage 5 Analog Settings & Calibration ---
    if (req.method === 'POST' && parsedUrl.pathname === '/api/analog/settings') {
      if (!requireLocalDashboardPost(req, res, loopback)) return;
      try {
        const body = await readJsonBody(req);
        const settings = backends.updateAnalogSettings(body);
        broadcastDashboard();
        sendJson(res, 200, { ok: true, analogSettings: settings });
      } catch (err) {
        sendJson(res, 400, { error: err.message });
      }
      return;
    }

    if (req.method === 'POST' && parsedUrl.pathname === '/api/analog/calibrate') {
      if (!requireLocalDashboardPost(req, res, loopback)) return;
      const settings = backends.calibrateCenter();
      broadcastDashboard();
      sendJson(res, 200, { ok: true, analogSettings: settings });
      return;
    }

    if (
      req.method === 'POST' &&
      parsedUrl.pathname === '/api/analog/reset-calibration'
    ) {
      if (!requireLocalDashboardPost(req, res, loopback)) return;
      const settings = backends.resetCalibration();
      broadcastDashboard();
      sendJson(res, 200, { ok: true, analogSettings: settings });
      return;
    }

    // --- Stage 3/4 Keyboard Bridge Routes (preserved) ---
    if (req.method === 'POST' && parsedUrl.pathname === '/api/bridge/enable') {
      if (!requireLocalDashboardPost(req, res, loopback)) return;
      const result = await backends.enableKeyboard();
      notifyActiveControllerBridgeStatus();
      broadcastDashboard(true);
      sendJson(res, result.ok ? 200 : 409, {
        ...result,
        snapshot: backends.toSnapshot(),
      });
      return;
    }

    if (
      req.method === 'POST' &&
      parsedUrl.pathname === '/api/bridge/gameplay/enable'
    ) {
      if (!requireLocalDashboardPost(req, res, loopback)) return;
      try {
        const body = await readJsonBody(req);
        if (body.confirmed !== true) {
          sendJson(res, 400, {
            error:
              'Explicit user confirmation is required before enabling Gameplay Mode.',
          });
          return;
        }
        backends.keyboardBridge.setMode('gamepad');
        const result = await backends.enableKeyboard({ gameplayApproved: true });
        notifyActiveControllerBridgeStatus();
        broadcastDashboard(true);
        sendJson(res, result.ok ? 200 : 409, {
          ...result,
          snapshot: backends.toSnapshot(),
        });
      } catch (err) {
        sendJson(res, 400, { error: err.message });
      }
      return;
    }

    if (req.method === 'POST' && parsedUrl.pathname === '/api/bridge/disable') {
      if (!requireLocalDashboardPost(req, res, loopback)) return;
      backends.disableKeyboard('user_disabled');
      backends.disableVirtualGamepad('user_disabled');
      notifyActiveControllerBridgeStatus();
      broadcastDashboard(true);
      sendJson(res, 200, { ok: true, snapshot: backends.toSnapshot() });
      return;
    }

    if (
      req.method === 'POST' &&
      parsedUrl.pathname === '/api/bridge/emergency-stop'
    ) {
      if (!requireLocalDashboardPost(req, res, loopback)) return;
      const snapshot = backends.emergencyStop();
      notifyActiveControllerBridgeStatus();
      broadcastDashboard(true);
      sendJson(res, 200, { ok: true, snapshot });
      return;
    }

    if (
      req.method === 'POST' &&
      parsedUrl.pathname === '/api/bridge/release-all'
    ) {
      if (!requireLocalDashboardPost(req, res, loopback)) return;
      backends.releaseAll('manual_release');
      broadcastDashboard(true);
      sendJson(res, 200, { ok: true, snapshot: backends.toSnapshot() });
      return;
    }

    if (
      req.method === 'POST' &&
      parsedUrl.pathname === '/api/bridge/reload-config'
    ) {
      if (!requireLocalDashboardPost(req, res, loopback)) return;
      backends.keyboardBridge.reloadConfig();
      broadcastDashboard(true);
      sendJson(res, 200, { ok: true, snapshot: backends.toSnapshot() });
      return;
    }

    if (req.method === 'POST' && parsedUrl.pathname === '/api/bridge/mode') {
      if (!requireLocalDashboardPost(req, res, loopback)) return;
      try {
        const body = await readJsonBody(req);
        const mode = body.mode === 'test' ? 'test' : 'gamepad';
        backends.keyboardBridge.setMode(mode);
        broadcastDashboard(true);
        sendJson(res, 200, { ok: true, snapshot: backends.toSnapshot() });
      } catch (err) {
        sendJson(res, 400, { error: err.message });
      }
      return;
    }

    if (req.method === 'GET' && parsedUrl.pathname === '/') {
      const html = renderDashboardHtml({
        isLoopback: loopback,
        pin: security.getPin(),
        port: PORT,
        addresses: getNetworkAddresses(PORT),
        hostName: HOST_NAME,
        appVersion: APP_VERSION,
        isDesktopApp: Boolean(options.isElectron),
      });
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': buildDashboardCsp(PORT),
      });
      res.end(html);
      return;
    }

    res.writeHead(404, {
      'Content-Type': 'text/plain',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end('Not found');
  });

  const controllerWss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_PAYLOAD_BYTES,
    perMessageDeflate: false,
  });

  const dashboardWss = new WebSocketServer({
    noServer: true,
    maxPayload: 512,
    perMessageDeflate: false,
  });

  server.on('upgrade', (req, socket, head) => {
    const parsedUrl = new URL(
      req.url || '/',
      `http://${req.headers.host || 'localhost'}`
    );

    if (parsedUrl.pathname === '/ws') {
      controllerWss.handleUpgrade(req, socket, head, (ws) => {
        controllerWss.emit('connection', ws, req);
      });
      return;
    }

    if (parsedUrl.pathname === '/dashboard-ws') {
      if (!isLoopbackAddress(req.socket.remoteAddress || '')) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }
      dashboardWss.handleUpgrade(req, socket, head, (ws) => {
        dashboardWss.emit('connection', ws, req);
      });
      return;
    }

    socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
    socket.destroy();
  });

  dashboardWss.on('connection', (ws) => {
    dashboardClients.add(ws);
    ws.send(
      JSON.stringify({
        type: 'snapshot',
        data: buildSnapshot(),
      })
    );
    ws.on('close', () => {
      dashboardClients.delete(ws);
    });
  });

  controllerWss.on('connection', (ws, req) => {
    const clientIp = (req.socket.remoteAddress || 'unknown').replace(
      /^::ffff:/,
      ''
    );
    let paired = false;

    const authTimer = setTimeout(() => {
      if (!paired) {
        try {
          ws.close(4000, 'auth_timeout');
        } catch {
          ws.terminate();
        }
      }
    }, 8000);

    ws.on('message', (raw) => {
      const parseStartNs = process.hrtime.bigint();
      const msg = parseClientMessage(raw);
      if (!msg) {
        perf.recordRejected();
        logger.warn('protocol', `Rejected malformed frame from ${clientIp}`);
        ws.send(
          JSON.stringify({
            type: 'error',
            code: 'BAD_MESSAGE',
            message: 'Malformed or unsupported payload.',
          })
        );
        return;
      }

      if (msg.type === 'auth') {
        if (msg.version !== PROTOCOL_VERSION) {
          ws.send(
            JSON.stringify({
              type: 'auth_error',
              code: 'BAD_PROTOCOL',
              message: `Unsupported protocol version ${msg.version}. Expected ${PROTOCOL_VERSION}.`,
            })
          );
          ws.close(4002, 'bad_protocol');
          return;
        }

        const authResult = security.verifyAuth({
          ip: clientIp,
          pin: msg.pin,
          sessionToken: msg.sessionToken,
        });

        if (!authResult.ok) {
          console.warn(
            `[auth] Rejected pairing attempt from ${clientIp}: ${authResult.code}`
          );
          ws.send(
            JSON.stringify({
              type: 'auth_error',
              code: authResult.code,
              message: authResult.message,
              retryAfterSec: authResult.retryAfterSec,
            })
          );
          ws.close(4003, 'auth_failed');
          return;
        }

        clearTimeout(authTimer);

        if (activeControllerSocket && activeControllerSocket !== ws) {
          disconnectActiveController('session_replaced', 4004);
        }

        paired = true;
        activeControllerSocket = ws;
        activeControllerLastSeen = Date.now();
        activeControllerMaxSeq = 0;
        if (authResult.reusedSession) {
          perf.recordReconnect();
        }
        state.setConnected({ deviceName: msg.deviceName, clientIp });
        backends.releaseAll('new_session');
        logger.info('auth', `${msg.deviceName} paired from ${clientIp}`, {
          reusedSession: authResult.reusedSession,
        });

        ws.send(
          JSON.stringify({
            type: 'auth_ok',
            version: PROTOCOL_VERSION,
            sessionToken: authResult.sessionToken,
            hostName: HOST_NAME,
            heartbeatIntervalMs: HEARTBEAT_INTERVAL_MS,
            bridgeStatus: backends.getOverallStatus(),
          })
        );

        console.log(`[paired] ${msg.deviceName} (${clientIp}) connected`);
        broadcastDashboard(true);
        return;
      }

      if (!paired || ws !== activeControllerSocket) {
        perf.recordRejected();
        ws.send(
          JSON.stringify({
            type: 'auth_error',
            code: 'INVALID_PIN',
            message: 'Device is not paired. Authenticate with the host PIN first.',
          })
        );
        ws.close(4003, 'unauthorized');
        return;
      }

      activeControllerLastSeen = Date.now();

      if (msg.type === 'ping') {
        state.markHeartbeat(msg.lastRttMs);
        if (typeof msg.lastRttMs === 'number' && Number.isFinite(msg.lastRttMs)) {
          perf.recordRtt(msg.lastRttMs);
        }
        ws.send(
          JSON.stringify({
            type: 'pong',
            clientTime: msg.clientTime,
            serverTime: Date.now(),
          })
        );
        broadcastDashboard();
        return;
      }

      if (msg.type === 'input') {
        if (msg.seq > 0 && msg.seq < activeControllerMaxSeq) {
          perf.recordDroppedStale();
          return;
        }
        if (msg.seq > activeControllerMaxSeq) {
          activeControllerMaxSeq = msg.seq;
        }

        const prevMask = state.mask;
        state.applyInput(msg);
        const res = backends.applyState({
          buttons: msg.buttons,
          mask: msg.mask,
          ax: msg.ax,
          ay: msg.ay,
          seq: msg.seq,
        });
        const procMs = Number(process.hrtime.bigint() - parseStartNs) / 1e6;
        perf.recordAccepted();
        perf.recordProcessingMs(procMs);
        if (res && typeof res.dispatchMs === 'number' && res.dispatchMs > 0) {
          perf.recordDispatchMs(res.dispatchMs);
        }
        if (res && res.duplicate) {
          perf.recordDuplicateSkipped();
        }
        broadcastDashboard(prevMask !== msg.mask);
        return;
      }

      if (msg.type === 'bye') {
        disconnectActiveController(msg.reason, 1000);
      }
    });

    ws.on('close', (code, reasonBuf) => {
      clearTimeout(authTimer);
      if (ws === activeControllerSocket) {
        activeControllerSocket = null;
        const reason = reasonBuf.toString() || `socket_closed_${code}`;
        backends.releaseAll(reason);
        state.setDisconnected(reason);
        console.log(
          `[disconnected] Controller disconnected (${reason}) — all inputs & axes neutralized.`
        );
        broadcastDashboard(true);
      }
    });

    ws.on('error', () => {
      clearTimeout(authTimer);
      if (ws === activeControllerSocket) {
        activeControllerSocket = null;
        backends.releaseAll('socket_error');
        state.setDisconnected('socket_error');
        broadcastDashboard(true);
      }
    });
  });

  const watchdogTimer = setInterval(() => {
    if (
      activeControllerSocket &&
      Date.now() - activeControllerLastSeen > CLIENT_TIMEOUT_MS
    ) {
      console.warn(
        '[timeout] Controller heartbeat timed out — resetting all inputs & analog axes.'
      );
      logger.safety(
        'watchdog',
        'Controller heartbeat timed out; neutralized all inputs.'
      );
      disconnectActiveController('heartbeat_timeout', 4008);
    }
    if (dashboardClients.size > 0) {
      broadcastDashboard();
    }
  }, 1500);

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(PORT, HOST, () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

  const actualPort = server.address()?.port || PORT;
  const addresses = getNetworkAddresses(actualPort);
  const vg = backends.virtualGamepad.getInfo();
  logger.info(
    'startup',
    `Host started on port ${actualPort} (${backends.getActiveBackend()})`
  );
  console.log('\n=================================================');
  console.log(`  ${APP_NAME} — Desktop Host v${APP_VERSION}`);
  console.log('=================================================');
  console.log(`  Dashboard : http://localhost:${actualPort}`);
  console.log(`  Pair PIN  : ${security.getPin()}`);
  console.log(`  User Data : ${paths.userDataDir}`);
  console.log(
    `  Backend   : ${backends.getActiveBackend()} (output disabled by default)`
  );
  console.log(`  ViGEmBus  : ${vg.status} (${vg.windowsVersion})`);
  console.log('-------------------------------------------------');
  if (addresses.length === 0) {
    console.log('  No LAN/Hotspot IPv4 address found yet.');
  } else {
    console.log('  Connect your Android controller using:');
    for (const addr of addresses) {
      console.log(`    [${addr.category}] ${addr.address}:${actualPort}  (${addr.wsUrl})`);
    }
  }
  console.log('=================================================\n');

  async function stop() {
    if (stopped) return;
    stopped = true;
    clearInterval(watchdogTimer);
    if (dashboardBroadcastTimer) {
      clearTimeout(dashboardBroadcastTimer);
      dashboardBroadcastTimer = null;
    }
    disconnectActiveController('host_shutdown', 1001);
    backends.dispose();

    for (const ws of dashboardClients) {
      try {
        ws.close(1001, 'host_shutdown');
      } catch {
        ws.terminate();
      }
    }
    dashboardClients.clear();

    await new Promise((resolve) => {
      const done = () => resolve();
      controllerWss.close(() => {
        dashboardWss.close(() => {
          server.close(done);
        });
      });
      setTimeout(done, 1500).unref?.();
    });
  }

  notifyHostObserver();

  return {
    server,
    port: actualPort,
    host: HOST,
    paths,
    security,
    state,
    backends,
    logger,
    perf,
    getInfo: buildAppInfo,
    getSystemCheck: buildSystemCheck,
    getAddresses: () => getNetworkAddresses(actualPort),
    emergencyStop: () => {
      const snap = backends.emergencyStop();
      notifyActiveControllerBridgeStatus();
      broadcastDashboard(true);
      return snap;
    },
    stop,
  };
}

// Preserve direct CLI execution (`node src/server.js` / `npm start` / `start-windows.bat`)
const currentFile = fileURLToPath(import.meta.url);
const invokedFile = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (invokedFile === currentFile) {
  startDesktopHost()
    .then((host) => {
      const gracefulExit = () => {
        host
          .stop()
          .finally(() => process.exit(0));
      };
      process.on('SIGINT', gracefulExit);
      process.on('SIGTERM', gracefulExit);
    })
    .catch((err) => {
      console.error('[startup] Failed to start desktop host:', err.message);
      process.exit(1);
    });
}
