import os from 'node:os';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

/**
 * PSP -> Standard XInput (Xbox 360) button mapping table.
 * Follows physical diamond positions so games feel natural in PPSSPP:
 *   CROSS (bottom) -> A, CIRCLE (right) -> B, SQUARE (left) -> X, TRIANGLE (top) -> Y
 */
export const PSP_TO_XINPUT_MAP = Object.freeze({
  CROSS: 'A',
  CIRCLE: 'B',
  SQUARE: 'X',
  TRIANGLE: 'Y',
  L: 'LEFT_SHOULDER',
  R: 'RIGHT_SHOULDER',
  START: 'START',
  SELECT: 'BACK',
  UP: 'DPAD_UP',
  DOWN: 'DPAD_DOWN',
  LEFT: 'DPAD_LEFT',
  RIGHT: 'DPAD_RIGHT',
});

export const DRIVER_METADATA = Object.freeze({
  selectedDriver: 'ViGEmBus v1.22.0 (final signed release) via vigemclient (MIT)',
  maintenanceNote:
    'ViGEmBus was archived/retired on Nov 2, 2023. The final Microsoft-signed v1.22.0 build still runs on Windows 10/11 but receives no further updates. WinUHid (MIT, Windows VHF) is tracked as the modern long-term alternative once a Node.js binding is available.',
  nodePackage: 'vigemclient',
  nodePackageLicense: 'MIT',
  driverLicense: 'BSD-3-Clause / GPL-3.0 (component-dependent)',
  supportedWindows: 'Windows 10 (64-bit) / Windows 11 (64-bit)',
  driverDownloadUrl: 'https://github.com/nefarius/ViGEmBus/releases/tag/v1.22.0',
  futureAlternative: 'WinUHid (https://github.com/cgutman/WinUHid — MIT License)',
});

function detectWindowsVersion() {
  if (process.platform !== 'win32') {
    return { isWindows: false, supported: false, label: `${process.platform} (${os.release()})` };
  }
  const rel = os.release(); // e.g. 10.0.22631 (Win11) or 10.0.19045 (Win10)
  const parts = rel.split('.').map((n) => parseInt(n, 10));
  const major = parts[0] || 0;
  const build = parts[2] || 0;
  if (major >= 10 && build >= 22000) {
    return { isWindows: true, supported: true, label: `Windows 11 (build ${build})` };
  }
  if (major >= 10) {
    return { isWindows: true, supported: true, label: `Windows 10 (build ${build})` };
  }
  return { isWindows: true, supported: false, label: `Windows ${rel} (requires Windows 10/11)` };
}

/**
 * Modular True Analog Virtual Gamepad backend (Stage 5).
 *
 * Uses optional dynamic loading of `vigemclient` (`node-ViGEmClient`, MIT License)
 * to create a genuine XInput Xbox 360 virtual controller on Windows 10/11 when
 * the Microsoft-signed ViGEmBus v1.22.0 driver is manually installed by the user.
 *
 * Strict honesty rules:
 * - Never auto-installs kernel drivers or modifies Windows security settings.
 * - Never simulates virtual controller creation when the OS, npm binding, or
 *   driver is unavailable.
 */
export class VirtualGamepadBackend {
  constructor(options = {}) {
    this.kind = 'virtual-gamepad-xinput';
    this.onEvent = typeof options.onEvent === 'function' ? options.onEvent : () => {};
    this.moduleLoader = options.moduleLoader || ((id) => require(id));
    this.platformOverride = options.platformOverride || null;

    this.status = 'uninitialized'; // 'unavailable' | 'binding_missing' | 'driver_missing' | 'ready' | 'connected' | 'error'
    this.bindingAvailable = false;
    this.driverAvailable = false;
    this.controllerConnected = false;
    this.lastError = null;
    this.client = null;
    this.controller = null;
    this.lastAppliedButtons = [];
    this.lastXInput = { x: 0, y: 0 };
    this.totalUpdates = 0;

    this.probe();
  }

  getPlatform() {
    return this.platformOverride || process.platform;
  }

  /**
   * Probes real OS compatibility, optional Node binding presence, and driver state.
   * Never throws and never fakes driver availability.
   */
  probe() {
    const platform = this.getPlatform();
    if (platform !== 'win32') {
      this.bindingAvailable = false;
      this.driverAvailable = false;
      this.controllerConnected = false;
      this.status = 'unavailable';
      this.lastError = `Virtual XInput gamepad requires Windows 10/11 (current OS: ${platform}).`;
      return this.getInfo();
    }

    let ViGEmClient;
    try {
      ViGEmClient = this.moduleLoader('vigemclient');
      this.bindingAvailable = Boolean(ViGEmClient);
    } catch {
      this.bindingAvailable = false;
      this.driverAvailable = false;
      this.controllerConnected = false;
      this.status = 'binding_missing';
      this.lastError =
        'Optional package "vigemclient" is not installed yet. Install Visual Studio C++ Build Tools (Desktop development with C++) and run `npm install vigemclient` inside desktop-host.';
      return this.getInfo();
    }

    // Attempt lightweight probe connection to check if ViGEmBus driver responds
    let probeClient;
    try {
      probeClient = new ViGEmClient();
      const err = probeClient.connect();
      if (err) {
        this.driverAvailable = false;
        this.status = 'driver_missing';
        this.lastError = `ViGEmBus driver did not respond (${err.message || err}). Manually install the signed ViGEmBus v1.22.0 driver and retry.`;
      } else {
        this.driverAvailable = true;
        this.status = this.controllerConnected ? 'connected' : 'ready';
        this.lastError = null;
      }
    } catch (err) {
      this.driverAvailable = false;
      this.status = 'driver_missing';
      this.lastError = `Unable to connect to ViGEmBus driver: ${err.message}.`;
    } finally {
      if (probeClient && typeof probeClient.disconnect === 'function') {
        try {
          probeClient.disconnect();
        } catch {
          // Ignore probe cleanup errors
        }
      }
    }

    return this.getInfo();
  }

  async start() {
    const info = this.probe();
    if (this.status === 'unavailable' || this.status === 'binding_missing' || this.status === 'driver_missing') {
      this.onEvent('error', info.lastError || 'Virtual gamepad backend unavailable.');
      return false;
    }

    try {
      const ViGEmClient = this.moduleLoader('vigemclient');
      const client = new ViGEmClient();
      const connectErr = client.connect();
      if (connectErr) {
        this.status = 'driver_missing';
        this.driverAvailable = false;
        this.lastError = `ViGEmBus connect failed: ${connectErr.message || connectErr}`;
        this.onEvent('error', this.lastError);
        return false;
      }

      const controller = client.createX360Controller();
      const plugErr = controller.connect();
      if (plugErr) {
        client.disconnect();
        this.status = 'error';
        this.lastError = `Failed to plug virtual Xbox 360 controller: ${plugErr.message || plugErr}`;
        this.onEvent('error', this.lastError);
        return false;
      }

      this.client = client;
      this.controller = controller;
      this.controllerConnected = true;
      this.driverAvailable = true;
      this.status = 'connected';
      this.lastError = null;
      // Start guaranteed neutral
      this.resetAll();
      this.onEvent('bridge', 'Virtual XInput Xbox 360 controller connected.');
      return true;
    } catch (err) {
      this.status = 'error';
      this.lastError = `Virtual gamepad startup error: ${err.message}`;
      this.onEvent('error', this.lastError);
      return false;
    }
  }

  /**
   * Applies validated PSP buttons + processed 360-degree analog axes to XInput controller.
   */
  applyControllerState({ buttons = [], analog }) {
    if (!this.controllerConnected || !this.controller) {
      return false;
    }

    const active = new Set(buttons);
    try {
      const c = this.controller;
      // Batch mode reduces redundant XInput driver calls when supported
      if (typeof c.updateMode === 'string') {
        c.updateMode = 'manual';
      }

      // Face, shoulder, and system buttons
      c.button.A.setValue(active.has('CROSS'));
      c.button.B.setValue(active.has('CIRCLE'));
      c.button.X.setValue(active.has('SQUARE'));
      c.button.Y.setValue(active.has('TRIANGLE'));
      c.button.LEFT_SHOULDER.setValue(active.has('L'));
      c.button.RIGHT_SHOULDER.setValue(active.has('R'));
      c.button.START.setValue(active.has('START'));
      c.button.BACK.setValue(active.has('SELECT'));

      // D-Pad mapped as XInput dpad axes (-1 / 0 / +1)
      const dpadX = (active.has('RIGHT') ? 1 : 0) - (active.has('LEFT') ? 1 : 0);
      const dpadY = (active.has('UP') ? 1 : 0) - (active.has('DOWN') ? 1 : 0);
      c.axis.dpadHorz.setValue(dpadX);
      c.axis.dpadVert.setValue(dpadY);

      // Left analog stick: XInput expects [-1..1] with +Y = UP
      const stickX = analog ? Math.max(-1, Math.min(1, analog.x)) : 0;
      const stickY = analog ? Math.max(-1, Math.min(1, -analog.y)) : 0;
      c.axis.leftX.setValue(stickX);
      c.axis.leftY.setValue(stickY);

      if (typeof c.update === 'function') {
        c.update();
      }

      this.lastAppliedButtons = Array.from(active);
      this.lastXInput = {
        x: analog ? analog.xinputX : 0,
        y: analog ? analog.xinputY : 0,
      };
      this.totalUpdates += 1;
      return true;
    } catch (err) {
      this.lastError = `Virtual gamepad update error: ${err.message}`;
      this.onEvent('error', this.lastError);
      return false;
    }
  }

  /**
   * Immediately releases every button and returns both stick and D-Pad axes to neutral (0, 0).
   */
  resetAll() {
    this.lastAppliedButtons = [];
    this.lastXInput = { x: 0, y: 0 };
    if (!this.controllerConnected || !this.controller) return false;

    try {
      const c = this.controller;
      if (typeof c.resetInputs === 'function') {
        c.resetInputs();
      } else {
        for (const key of ['A', 'B', 'X', 'Y', 'LEFT_SHOULDER', 'RIGHT_SHOULDER', 'START', 'BACK']) {
          c.button?.[key]?.setValue(false);
        }
        c.axis?.dpadHorz?.setValue(0);
        c.axis?.dpadVert?.setValue(0);
        c.axis?.leftX?.setValue(0);
        c.axis?.leftY?.setValue(0);
      }
      if (typeof c.update === 'function') {
        c.update();
      }
      return true;
    } catch {
      return false;
    }
  }

  stop() {
    this.resetAll();
    if (this.controller) {
      try {
        this.controller.disconnect();
      } catch {
        // Ignore disconnect error
      }
      this.controller = null;
    }
    if (this.client) {
      try {
        this.client.disconnect();
      } catch {
        // Ignore disconnect error
      }
      this.client = null;
    }
    this.controllerConnected = false;
    if (this.status === 'connected') {
      this.status = this.driverAvailable ? 'ready' : 'driver_missing';
    }
  }

  getInfo() {
    const winVer = detectWindowsVersion();
    return {
      kind: this.kind,
      platform: this.getPlatform(),
      windowsVersion: winVer.label,
      windowsSupported: winVer.supported,
      status: this.status,
      bindingAvailable: this.bindingAvailable,
      driverAvailable: this.driverAvailable,
      controllerConnected: this.controllerConnected,
      lastError: this.lastError,
      lastAppliedButtons: this.lastAppliedButtons,
      lastXInput: this.lastXInput,
      totalUpdates: this.totalUpdates,
      buttonMap: PSP_TO_XINPUT_MAP,
      driverInfo: DRIVER_METADATA,
    };
  }
}
