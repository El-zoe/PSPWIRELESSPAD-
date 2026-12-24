import { ALL_MAPPING_INPUTS, resolveKeyDefinition } from './keyMap.js';
import { loadMappingConfig } from './mappingConfig.js';
import { NativeWinSendInputBackend } from './nativeWinHelper.js';

/**
 * Modular Stage 3 Windows Input Bridge.
 *
 * Translates validated controller state into real Windows keyboard events via a
 * pluggable backend (currently NativeWinSendInputBackend; architected so Stage 5
 * can attach a true analog virtual gamepad backend such as ViGEmBus/XInput).
 *
 * Safety invariants:
 * - Injection is DISABLED by default on startup until explicitly enabled locally.
 * - Never simulates successful key injection on unsupported OSes or failed helpers.
 * - Deduplicates key-down events using an authoritative heldKeys set.
 * - Releases every held key immediately on disable, disconnect, timeout,
 *   emergency stop, mode switch, config reload, or process shutdown.
 */
export class WindowsInputBridge {
  constructor(options = {}) {
    this.onEvent = typeof options.onEvent === 'function' ? options.onEvent : () => {};
    this.configDir = options.configDir || undefined;
    this.configPath = options.configPath || undefined;
    this.backend =
      options.backend ||
      new NativeWinSendInputBackend((kind, msg) => this.onEvent(kind, msg), {
        nativeDir: options.nativeDir,
      });

    this.config = loadMappingConfig(this.configPath, this.configDir);
    this.mode = 'gamepad'; // 'gamepad' | 'test'
    this.enabled = false;
    this.emergencyStopped = false;
    this.status = this.backend.isPlatformSupported() ? 'disabled' : 'unavailable';
    this.lastError = this.backend.isPlatformSupported()
      ? null
      : `Native Windows SendInput is unavailable on ${process.platform}. Run desktop-host on Windows 10/11.`;

    // Authoritative tracking for deduplication & safe release
    this.heldKeys = new Map(); // keyName -> { vk, extended }
    this.activeAnalogDirs = new Set(); // 'ANALOG_UP' | 'ANALOG_DOWN' | 'ANALOG_LEFT' | 'ANALOG_RIGHT'
    this.totalKeyDowns = 0;
    this.totalKeyUps = 0;
    this.lastAction = null;
    this.gameplayApproved = false;
    this.lastDispatchStatus = 'idle'; // 'idle' | 'dispatched' | 'skipped_disabled' | 'skipped_unavailable' | 'error'
    this.lastDispatchAt = null;
    this.lastDispatchDetail = null;
    this.dispatchByKey = new Map(); // keyName -> { status, at }
  }

  getActiveMappings() {
    return this.mode === 'test' ? this.config.testMappings : this.config.mappings;
  }

  getStatus() {
    return this.status;
  }

  isEnabled() {
    return this.enabled && this.status === 'ready';
  }

  async enable({ gameplayApproved = false } = {}) {
    if (!this.backend.isPlatformSupported()) {
      this.enabled = false;
      this.gameplayApproved = false;
      this.status = 'unavailable';
      this.lastError = `Native Windows SendInput is unavailable on ${process.platform}. Run desktop-host on Windows 10/11.`;
      return { ok: false, error: this.lastError, snapshot: this.toSnapshot() };
    }

    this.emergencyStopped = false;
    this.status = 'starting';
    this.lastError = null;
    this.onEvent('bridge', 'Starting native Windows SendInput helper...');

    const started = await this.backend.start();
    if (!started) {
      this.enabled = false;
      this.gameplayApproved = false;
      this.status = 'error';
      this.lastError =
        this.backend.getInfo().lastError || 'Failed to start native SendInput helper.';
      return { ok: false, error: this.lastError, snapshot: this.toSnapshot() };
    }

    this.enabled = true;
    this.gameplayApproved = Boolean(gameplayApproved);
    this.status = 'ready';
    this.lastError = null;
    this.onEvent(
      'bridge',
      this.gameplayApproved
        ? 'Gameplay Mode APPROVED — Windows SendInput injection ACTIVE'
        : `Input injection ENABLED (${this.mode} mode)`
    );
    return { ok: true, snapshot: this.toSnapshot() };
  }

  disable(reason = 'user_disabled') {
    this.releaseAll(reason);
    this.enabled = false;
    this.gameplayApproved = false;
    if (this.backend.isPlatformSupported()) {
      this.status = this.emergencyStopped ? 'emergency_stopped' : 'disabled';
    } else {
      this.status = 'unavailable';
    }
    this.onEvent('bridge', `Input injection DISABLED (${reason})`);
    return this.toSnapshot();
  }

  emergencyStop() {
    this.emergencyStopped = true;
    this.gameplayApproved = false;
    this.releaseAll('emergency_stop');
    this.enabled = false;
    this.status = this.backend.isPlatformSupported()
      ? 'emergency_stopped'
      : 'unavailable';
    this.backend.stop();
    this.onEvent('reset', 'EMERGENCY STOP — all keys released & injection halted.');
    return this.toSnapshot();
  }

  setMode(nextMode) {
    const normalized = nextMode === 'test' ? 'test' : 'gamepad';
    if (normalized === this.mode) return this.toSnapshot();
    this.releaseAll('mode_switch');
    this.mode = normalized;
    if (normalized === 'test') {
      this.gameplayApproved = false;
    }
    this.onEvent(
      'bridge',
      normalized === 'test'
        ? 'Switched to Keyboard Test Mode (safe printable keys)'
        : 'Switched to Gamepad Mode (PPSSPP key mappings)'
    );
    return this.toSnapshot();
  }

  reloadConfig() {
    this.releaseAll('config_reload');
    this.config = loadMappingConfig(this.configPath, this.configDir);
    this.onEvent(
      'bridge',
      `Reloaded mapping config (${this.config.source}, ${this.config.warnings.length} warnings)`
    );
    return this.toSnapshot();
  }

  /**
   * Processes an authenticated, validated controller state packet.
   * Performs key-level diffing so duplicate DOWN events are never emitted.
   */
  applyState(state) {
    const desiredKeys = new Set();
    const activeMappings = this.getActiveMappings();

    // 1. Standard PSP buttons
    if (Array.isArray(state.buttons)) {
      for (const btn of state.buttons) {
        const keyName = activeMappings[btn];
        if (keyName) desiredKeys.add(keyName);
      }
    }

    // 2. Temporary analog joystick -> digital directions fallback (Stage 5 replaces with ViGEm analog)
    const fallback = this.config.analogDigitalFallback;
    if (fallback.enabled) {
      const nextAnalogDirs = this._computeAnalogDirections(
        Number(state.ax || 0),
        Number(state.ay || 0),
        fallback.threshold,
        fallback.releaseThreshold
      );
      this.activeAnalogDirs = nextAnalogDirs;
      for (const dir of nextAnalogDirs) {
        const keyName = activeMappings[dir];
        if (keyName) desiredKeys.add(keyName);
      }
    } else {
      this.activeAnalogDirs.clear();
    }

    const nowIso = new Date().toISOString().slice(11, 23);

    // Never inject unless explicitly enabled and backend is genuinely ready
    if (!this.isEnabled()) {
      this.lastDispatchStatus = this.backend.isPlatformSupported()
        ? 'skipped_disabled'
        : 'skipped_unavailable';
      this.lastDispatchAt = nowIso;
      this.lastDispatchDetail =
        desiredKeys.size > 0
          ? `Would map: ${Array.from(desiredKeys).join(', ')} (not injected)`
          : 'Idle (injection off)';
      for (const keyName of desiredKeys) {
        this.dispatchByKey.set(keyName, {
          status: this.lastDispatchStatus,
          at: nowIso,
        });
      }
      return { injected: false, activeKeys: Array.from(desiredKeys) };
    }

    let dispatchedAny = false;
    let failedAny = false;

    // Release keys no longer desired
    for (const [keyName, def] of Array.from(this.heldKeys.entries())) {
      if (!desiredKeys.has(keyName)) {
        const sent = this.backend.sendKeyUp(def.vk, def.extended);
        this.heldKeys.delete(keyName);
        if (sent) {
          dispatchedAny = true;
          this.totalKeyUps += 1;
          this.lastAction = `UP ${keyName}`;
          this.dispatchByKey.set(keyName, { status: 'dispatched_up', at: nowIso });
          this.onEvent('key', `Key UP   ${def.label} (${keyName})`);
        } else {
          failedAny = true;
          this.dispatchByKey.set(keyName, { status: 'error', at: nowIso });
        }
      }
    }

    // Press newly desired keys (strictly deduplicated against heldKeys)
    for (const keyName of desiredKeys) {
      if (this.heldKeys.has(keyName)) continue;
      const def = resolveKeyDefinition(keyName);
      if (!def) continue;
      const sent = this.backend.sendKeyDown(def.vk, def.extended);
      if (sent) {
        dispatchedAny = true;
        this.heldKeys.set(keyName, def);
        this.totalKeyDowns += 1;
        this.lastAction = `DOWN ${keyName}`;
        this.dispatchByKey.set(keyName, { status: 'dispatched_down', at: nowIso });
        this.onEvent('key', `Key DOWN ${def.label} (${keyName})`);
      } else {
        failedAny = true;
        this.dispatchByKey.set(keyName, { status: 'error', at: nowIso });
      }
    }

    if (failedAny) {
      this.lastDispatchStatus = 'error';
      this.lastDispatchAt = nowIso;
      this.lastDispatchDetail = this.backend.getInfo().lastError || 'SendInput dispatch failed';
    } else if (dispatchedAny) {
      this.lastDispatchStatus = 'dispatched';
      this.lastDispatchAt = nowIso;
      this.lastDispatchDetail = this.lastAction;
    }

    return { injected: true, activeKeys: Array.from(this.heldKeys.keys()) };
  }

  /**
   * Immediately releases every held key on both Node.js tracking and native helper.
   */
  releaseAll(reason = 'reset') {
    const hadHeld = this.heldKeys.size > 0;
    for (const [keyName, def] of this.heldKeys.entries()) {
      const sent = this.backend.sendKeyUp(def.vk, def.extended);
      if (sent) {
        this.totalKeyUps += 1;
        this.lastAction = `UP ${keyName}`;
      }
    }
    this.heldKeys.clear();
    this.activeAnalogDirs.clear();
    this.backend.releaseAll();

    if (hadHeld) {
      this.onEvent('reset', `Bridge released all held keys (${reason})`);
    }
  }

  dispose() {
    this.releaseAll('shutdown');
    this.backend.stop();
  }

  _computeAnalogDirections(ax, ay, pressThreshold, releaseThreshold) {
    const next = new Set();
    const check = (dirName, value, sign) => {
      const mag = value * sign;
      const active = this.activeAnalogDirs.has(dirName);
      if (active ? mag >= releaseThreshold : mag >= pressThreshold) {
        next.add(dirName);
      }
    };
    check('ANALOG_UP', ay, -1);
    check('ANALOG_DOWN', ay, 1);
    check('ANALOG_LEFT', ax, -1);
    check('ANALOG_RIGHT', ax, 1);
    return next;
  }

  toSnapshot() {
    const activeMappings = this.getActiveMappings();
    const mappingRows = ALL_MAPPING_INPUTS.map((input) => {
      const keyName = activeMappings[input];
      const def = resolveKeyDefinition(keyName);
      const disp = this.dispatchByKey.get(keyName);
      return {
        input,
        keyName,
        keyLabel: def ? def.label : keyName,
        vk: def ? def.vk : null,
        extended: def ? def.extended : false,
        held: this.heldKeys.has(keyName),
        lastDispatch: disp ? disp.status : 'idle',
        lastDispatchAt: disp ? disp.at : null,
      };
    });

    // Always expose PPSSPP gamepad mappings directly from key-mappings.json (single source of truth)
    const ppssppMappings = ALL_MAPPING_INPUTS.map((input) => {
      const keyName = this.config.mappings[input];
      const def = resolveKeyDefinition(keyName);
      return {
        input,
        keyName,
        keyLabel: def ? def.label : keyName,
        vk: def ? def.vk : null,
        extended: def ? def.extended : false,
      };
    });

    return {
      status: this.status,
      enabled: this.enabled,
      gameplayApproved: this.gameplayApproved,
      emergencyStopped: this.emergencyStopped,
      mode: this.mode,
      backend: this.backend.getInfo(),
      lastError: this.lastError,
      heldKeys: Array.from(this.heldKeys.keys()),
      activeAnalogDirs: Array.from(this.activeAnalogDirs),
      totalKeyDowns: this.totalKeyDowns,
      totalKeyUps: this.totalKeyUps,
      lastAction: this.lastAction,
      lastDispatchStatus: this.lastDispatchStatus,
      lastDispatchAt: this.lastDispatchAt,
      lastDispatchDetail: this.lastDispatchDetail,
      analogDigitalFallback: this.config.analogDigitalFallback,
      configSource: this.config.source,
      configPath: this.config.configPath || 'desktop-host/config/key-mappings.json',
      configWarnings: this.config.warnings,
      mappings: mappingRows,
      ppssppMappings,
      // Explicitly advertised seam for Stage 5 true analog virtual gamepad (ViGEmBus/XInput)
      analogBackend: 'digital_keyboard_fallback',
    };
  }
}
