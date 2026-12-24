import { loadAnalogConfig, saveAnalogConfig } from './analogConfig.js';
import {
  applyAnalogSmoothing,
  processAnalogStick,
  sanitizeAnalogSettings,
} from './analogProcessor.js';
import { WindowsInputBridge } from './inputBridge.js';
import { VirtualGamepadBackend } from './virtualGamepadBackend.js';

/**
 * Coordinates Keyboard Mode (Stage 3 SendInput) and Virtual Gamepad Mode
 * (Stage 5 True Analog XInput) with strict mutual exclusion.
 *
 * Guarantees:
 * - Keyboard Mode and Virtual Gamepad Mode NEVER run simultaneously.
 * - Switching backends always resets & stops the previous backend first.
 * - Requires explicit user approval (`confirmed: true`) before enabling live output.
 * - Resets all buttons & analog axes to neutral on disconnect, timeout,
 *   emergency stop, or shutdown.
 */
export class BackendManager {
  constructor(options = {}) {
    this.onEvent = typeof options.onEvent === 'function' ? options.onEvent : () => {};

    this.configDir = options.configDir || undefined;
    this.keyboardBridge =
      options.keyboardBridge ||
      new WindowsInputBridge({
        onEvent: this.onEvent,
        configPath: options.keyConfigPath,
        configDir: this.configDir,
        nativeDir: options.nativeDir,
      });

    this.virtualGamepad =
      options.virtualGamepad ||
      new VirtualGamepadBackend({ onEvent: this.onEvent });

    const analogCfg = loadAnalogConfig(options.analogConfigPath, this.configDir);
    this.analogConfigPath = analogCfg.configPath;
    this.analogSettings = analogCfg.settings;

    // Active backend selection: 'keyboard' (fallback) | 'virtual-gamepad'
    this.activeBackend = 'keyboard';
    this.virtualGamepadEnabled = false;
    this.virtualGamepadApproved = false;
    this.emergencyStopped = false;

    this.lastProcessedAnalog = processAnalogStick(0, 0, this.analogSettings);
    this.lastRawAnalog = { x: 0, y: 0 };
    this.lastButtons = [];
    this.lastMask = 0;
    this.lastDispatchedVgState = { mask: 0, xinputX: 0, xinputY: 0 };
    this.lastAnalogFlushAt = 0;
    this.deferredAnalogTimer = null;
  }

  getActiveBackend() {
    return this.activeBackend;
  }

  getOverallStatus() {
    if (this.emergencyStopped) return 'emergency_stopped';
    if (this.activeBackend === 'virtual-gamepad') {
      if (this.virtualGamepadEnabled && this.virtualGamepad.controllerConnected) {
        return 'ready';
      }
      const info = this.virtualGamepad.getInfo();
      if (info.status === 'unavailable' || info.status === 'binding_missing' || info.status === 'driver_missing') {
        return 'unavailable';
      }
      if (info.status === 'error') return 'error';
      return 'disabled';
    }
    return this.keyboardBridge.getStatus();
  }

  /**
   * Switches between 'keyboard' and 'virtual-gamepad' while guaranteeing strict
   * mutual exclusion (stops & resets previous backend before activating the next).
   */
  selectBackend(nextBackend) {
    const target = nextBackend === 'virtual-gamepad' ? 'virtual-gamepad' : 'keyboard';
    if (target === this.activeBackend) return this.toSnapshot();

    // Always halt & reset both backends before switching
    this._clearDeferredFlush();
    this.keyboardBridge.disable('backend_switch');
    this._disableVirtualGamepad('backend_switch');

    this.activeBackend = target;
    this.emergencyStopped = false;
    this.onEvent(
      'bridge',
      target === 'virtual-gamepad'
        ? 'Selected Virtual Gamepad Mode (True Analog XInput). Enable explicitly to start.'
        : 'Selected Keyboard Mode (Windows SendInput fallback).'
    );
    return this.toSnapshot();
  }

  async enableVirtualGamepad({ confirmed = false } = {}) {
    if (!confirmed) {
      return {
        ok: false,
        error: 'Explicit user confirmation is required before enabling Virtual Gamepad Mode.',
        snapshot: this.toSnapshot(),
      };
    }

    // Strict mutual exclusion: ALWAYS disable keyboard bridge first
    this.keyboardBridge.disable('virtual_gamepad_activated');
    this.activeBackend = 'virtual-gamepad';
    this.emergencyStopped = false;

    const ok = await this.virtualGamepad.start();
    if (!ok) {
      this.virtualGamepadEnabled = false;
      this.virtualGamepadApproved = false;
      return {
        ok: false,
        error: this.virtualGamepad.getInfo().lastError || 'Virtual gamepad failed to start.',
        snapshot: this.toSnapshot(),
      };
    }

    this.virtualGamepadEnabled = true;
    this.virtualGamepadApproved = true;
    return { ok: true, snapshot: this.toSnapshot() };
  }

  disableVirtualGamepad(reason = 'user_disabled') {
    this._disableVirtualGamepad(reason);
    return this.toSnapshot();
  }

  async enableKeyboard({ gameplayApproved = false } = {}) {
    // Strict mutual exclusion: ALWAYS stop virtual gamepad first
    this._disableVirtualGamepad('keyboard_mode_activated');
    this.activeBackend = 'keyboard';
    this.emergencyStopped = false;
    return this.keyboardBridge.enable({ gameplayApproved });
  }

  disableKeyboard(reason = 'user_disabled') {
    return this.keyboardBridge.disable(reason);
  }

  updateAnalogSettings(rawPatch) {
    const merged = sanitizeAnalogSettings({
      ...this.analogSettings,
      ...rawPatch,
      calibration: {
        ...this.analogSettings.calibration,
        ...(rawPatch && typeof rawPatch.calibration === 'object' ? rawPatch.calibration : {}),
      },
    });
    this.analogSettings = saveAnalogConfig(merged, this.analogConfigPath, this.configDir);
    this.lastProcessedAnalog = processAnalogStick(
      this.lastRawAnalog.x,
      this.lastRawAnalog.y,
      this.analogSettings
    );
    this.onEvent(
      'bridge',
      `Updated analog settings (DZ ${Math.round(this.analogSettings.deadzone * 100)}%, curve ${this.analogSettings.responseCurve}, ${this.analogSettings.updateRateHz} Hz)`
    );
    return this.analogSettings;
  }

  calibrateCenter() {
    return this.updateAnalogSettings({
      calibration: {
        offsetX: this.lastRawAnalog.x,
        offsetY: this.lastRawAnalog.y,
      },
    });
  }

  resetCalibration() {
    return this.updateAnalogSettings({
      calibration: { offsetX: 0, offsetY: 0, maxRadius: 1.0 },
    });
  }

  /**
   * Processes an authenticated controller packet through ONLY the active backend.
   * Analog-only changes in Virtual Gamepad Mode respect configured updateRateHz,
   * while button transitions and stick return-to-neutral flush immediately.
   */
  applyState(state) {
    const buttons = Array.isArray(state.buttons) ? state.buttons : [];
    const rawX = Number(state.ax || 0);
    const rawY = Number(state.ay || 0);
    const nextMask = Number(state.mask || 0);
    const buttonsChanged =
      nextMask !== this.lastMask ||
      buttons.length !== this.lastButtons.length ||
      buttons.some((b, i) => b !== this.lastButtons[i]);

    this.lastRawAnalog = { x: rawX, y: rawY };
    this.lastButtons = [...buttons];
    this.lastMask = nextMask;

    const rawProcessed = processAnalogStick(rawX, rawY, this.analogSettings);
    this.lastProcessedAnalog = applyAnalogSmoothing(
      this.lastProcessedAnalog,
      rawProcessed,
      this.analogSettings.smoothing
    );

    const startNs = process.hrtime.bigint();

    if (this.activeBackend === 'virtual-gamepad') {
      if (!this.virtualGamepadEnabled || !this.virtualGamepad.controllerConnected) {
        return { injected: false, backend: 'virtual-gamepad', dispatchMs: 0 };
      }

      // Skip identical duplicate virtual gamepad frames
      if (
        !buttonsChanged &&
        this.lastDispatchedVgState.mask === nextMask &&
        this.lastDispatchedVgState.xinputX === this.lastProcessedAnalog.xinputX &&
        this.lastDispatchedVgState.xinputY === this.lastProcessedAnalog.xinputY
      ) {
        return { injected: false, duplicate: true, backend: 'virtual-gamepad', dispatchMs: 0 };
      }

      const isNeutral = this.lastProcessedAnalog.magnitude === 0;
      const minIntervalMs = Math.max(4, Math.floor(1000 / this.analogSettings.updateRateHz));
      const elapsed = Date.now() - this.lastAnalogFlushAt;

      if (buttonsChanged || isNeutral || elapsed >= minIntervalMs) {
        this._clearDeferredFlush();
        this.lastAnalogFlushAt = Date.now();
        const ok = this.virtualGamepad.applyControllerState({
          buttons,
          analog: this.lastProcessedAnalog,
        });
        if (ok) {
          this.lastDispatchedVgState = {
            mask: nextMask,
            xinputX: this.lastProcessedAnalog.xinputX,
            xinputY: this.lastProcessedAnalog.xinputY,
          };
        }
        const dispatchMs = Number(process.hrtime.bigint() - startNs) / 1e6;
        return { injected: ok, backend: 'virtual-gamepad', dispatchMs };
      }

      // Schedule trailing flush so final stick position is never dropped
      if (!this.deferredAnalogTimer) {
        this.deferredAnalogTimer = setTimeout(() => {
          this.deferredAnalogTimer = null;
          if (this.virtualGamepadEnabled && this.virtualGamepad.controllerConnected) {
            this.lastAnalogFlushAt = Date.now();
            const ok = this.virtualGamepad.applyControllerState({
              buttons: this.lastButtons,
              analog: this.lastProcessedAnalog,
            });
            if (ok) {
              this.lastDispatchedVgState = {
                mask: this.lastMask,
                xinputX: this.lastProcessedAnalog.xinputX,
                xinputY: this.lastProcessedAnalog.xinputY,
              };
            }
          }
        }, Math.max(1, minIntervalMs - elapsed));
      }
      return { injected: false, throttled: true, backend: 'virtual-gamepad', dispatchMs: 0 };
    }

    // Fallback: Keyboard Mode (Stage 3 SendInput)
    const kbResult = this.keyboardBridge.applyState(state);
    const dispatchMs = Number(process.hrtime.bigint() - startNs) / 1e6;
    return { ...kbResult, dispatchMs };
  }

  releaseAll(reason = 'reset') {
    this._clearDeferredFlush();
    this.lastRawAnalog = { x: 0, y: 0 };
    this.lastButtons = [];
    this.lastMask = 0;
    this.lastDispatchedVgState = { mask: 0, xinputX: 0, xinputY: 0 };
    this.lastProcessedAnalog = processAnalogStick(0, 0, this.analogSettings);

    this.keyboardBridge.releaseAll(reason);
    if (this.virtualGamepad.controllerConnected) {
      this.virtualGamepad.resetAll();
      this.onEvent('reset', `Virtual gamepad reset to neutral (${reason})`);
    }
  }

  emergencyStop() {
    this.emergencyStopped = true;
    this._clearDeferredFlush();
    this.lastRawAnalog = { x: 0, y: 0 };
    this.lastButtons = [];
    this.lastMask = 0;
    this.lastDispatchedVgState = { mask: 0, xinputX: 0, xinputY: 0 };
    this.lastProcessedAnalog = processAnalogStick(0, 0, this.analogSettings);

    this.keyboardBridge.emergencyStop();
    this._disableVirtualGamepad('emergency_stop');
    this.onEvent('reset', 'EMERGENCY STOP — both backends halted & all inputs neutralized.');
    return this.toSnapshot();
  }

  probeVirtualGamepad() {
    return this.virtualGamepad.probe();
  }

  dispose() {
    this._clearDeferredFlush();
    this.keyboardBridge.dispose();
    this.virtualGamepad.stop();
  }

  _disableVirtualGamepad(reason) {
    this._clearDeferredFlush();
    const wasEnabled = this.virtualGamepadEnabled || this.virtualGamepad.controllerConnected;
    this.virtualGamepadEnabled = false;
    this.virtualGamepadApproved = false;
    this.virtualGamepad.stop();
    if (wasEnabled) {
      this.onEvent('bridge', `Virtual gamepad disabled & disposed (${reason})`);
    }
  }

  _clearDeferredFlush() {
    if (this.deferredAnalogTimer) {
      clearTimeout(this.deferredAnalogTimer);
      this.deferredAnalogTimer = null;
    }
  }

  toSnapshot() {
    const kb = this.keyboardBridge.toSnapshot();
    const vg = this.virtualGamepad.getInfo();
    return {
      ...kb,
      // Stage 5 unified backend fields (preserving Stage 3/4 keys!)
      activeBackend: this.activeBackend,
      overallStatus: this.getOverallStatus(),
      virtualGamepadEnabled: this.virtualGamepadEnabled,
      virtualGamepadApproved: this.virtualGamepadApproved,
      virtualGamepad: vg,
      analogSettings: this.analogSettings,
      analogProcessed: this.lastProcessedAnalog,
    };
  }
}
