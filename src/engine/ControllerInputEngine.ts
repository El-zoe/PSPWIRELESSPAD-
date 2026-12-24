import { HapticsService, type HapticKind } from './haptics';
import { LoopbackTransport } from './transport';
import {
  ALL_PSP_BUTTONS,
  BUTTON_BITMASK,
  type AnalogCurve,
  type AnalogVector,
  type ConnectionStatus,
  type ControllerState,
  type ControllerTransport,
  type InputPacket,
  type InputUpdateRateHz,
  type PspButton,
} from './types';

export type StateListener = (state: ControllerState) => void;
export type StatusListener = (status: ConnectionStatus) => void;
export type TelemetryListener = (telemetry: import('./types').TransportTelemetry) => void;

const BUTTON_HAPTIC_MAP: Record<PspButton, HapticKind> = {
  UP: 'dpad',
  DOWN: 'dpad',
  LEFT: 'dpad',
  RIGHT: 'dpad',
  TRIANGLE: 'face',
  CIRCLE: 'face',
  CROSS: 'face',
  SQUARE: 'face',
  L: 'shoulder',
  R: 'shoulder',
  START: 'system',
  SELECT: 'system',
};

const KEYBOARD_BINDINGS: Record<string, PspButton> = {
  ArrowUp: 'UP',
  ArrowDown: 'DOWN',
  ArrowLeft: 'LEFT',
  ArrowRight: 'RIGHT',
  KeyW: 'UP',
  KeyS: 'DOWN',
  KeyA: 'LEFT',
  KeyD: 'RIGHT',
  KeyI: 'TRIANGLE',
  KeyL: 'CIRCLE',
  KeyK: 'CROSS',
  KeyJ: 'SQUARE',
  KeyZ: 'CROSS',
  KeyX: 'CIRCLE',
  KeyQ: 'L',
  KeyE: 'R',
  Enter: 'START',
  ShiftRight: 'SELECT',
  Backspace: 'SELECT',
};

export interface EngineConfig {
  hapticsEnabled: boolean;
  hapticDurationMs: number;
  analogDeadzone: number;
  analogSensitivity: number;
  analogCurve?: AnalogCurve;
  analogSmoothing?: number;
  updateRateHz?: InputUpdateRateHz;
  keyboardFallback: boolean;
}

/**
 * Framework-agnostic PSP controller input engine.
 *
 * Manages true multitouch pointer ownership (per pointerId) so multiple fingers
 * can hold, slide across, and release overlapping controls independently without
 * ghost releases or stuck buttons.
 *
 * Dispatches immediate InputPackets to the active ControllerTransport whenever
 * state changes, keeping the UI completely decoupled from wire encoding.
 */
export class ControllerInputEngine {
  private pointerButtons = new Map<number, Set<PspButton>>();
  private keyboardButtons = new Set<PspButton>();
  private activeButtons = new Set<PspButton>();
  private analogPointerId: number | null = null;
  private analog: AnalogVector = { x: 0, y: 0, magnitude: 0, active: false };
  private sequence = 0;

  private stateListeners = new Set<StateListener>();
  private statusListeners = new Set<StatusListener>();
  private telemetryListeners = new Set<TelemetryListener>();
  private transport: ControllerTransport;
  private unsubscribeTransportStatus: (() => void) | null = null;
  private unsubscribeTransportTelemetry: (() => void) | null = null;
  private unsubscribeTransportLost: (() => void) | null = null;
  private haptics = new HapticsService();

  private deadzone = 0.1;
  private sensitivity = 1.1;
  private analogCurve: AnalogCurve = 'linear';
  private analogSmoothing = 0;
  private updateRateHz: InputUpdateRateHz = 120;
  private keyboardEnabled = true;

  private lastAnalogEmitAt = 0;
  private pendingAnalogTimer: number | null = null;
  private lastEmittedMask = 0;
  private lastEmittedAx = 0;
  private lastEmittedAy = 0;

  private lastProcessingMs = 0;
  private avgProcessingMs = 0;
  private peakProcessingMs = 0;
  private processingSamples = 0;

  private detachGlobalListeners: (() => void) | null = null;

  constructor(transport?: ControllerTransport) {
    this.transport = transport ?? new LoopbackTransport();
    this.bindTransport(this.transport);
    this.bindGlobalSafetyListeners();
  }

  configure(config: EngineConfig): void {
    this.haptics.configure(config.hapticsEnabled, config.hapticDurationMs);
    this.deadzone = Math.min(0.35, Math.max(0, config.analogDeadzone));
    this.sensitivity = Math.min(1.6, Math.max(0.7, config.analogSensitivity));
    if (config.analogCurve) this.analogCurve = config.analogCurve;
    if (typeof config.analogSmoothing === 'number' && Number.isFinite(config.analogSmoothing)) {
      this.analogSmoothing = Math.min(0.8, Math.max(0, config.analogSmoothing));
    }
    if (config.updateRateHz) {
      this.updateRateHz = config.updateRateHz;
    }
    this.keyboardEnabled = config.keyboardFallback;
    if (!config.keyboardFallback && this.keyboardButtons.size > 0) {
      this.keyboardButtons.clear();
      this.recomputeButtonsAndEmit(false);
    }
  }

  getProcessingStats(): { lastMs: number; avgMs: number; peakMs: number } {
    return {
      lastMs: Math.round(this.lastProcessingMs * 1000) / 1000,
      avgMs: Math.round(this.avgProcessingMs * 1000) / 1000,
      peakMs: Math.round(this.peakProcessingMs * 1000) / 1000,
    };
  }

  setTransport(nextTransport: ControllerTransport): void {
    if (this.transport === nextTransport) return;
    this.releaseAll();
    this.unbindTransport();
    this.transport.dispose();
    this.transport = nextTransport;
    this.bindTransport(nextTransport);
  }

  getTransport(): ControllerTransport {
    return this.transport;
  }

  getConnectionStatus(): ConnectionStatus {
    return this.transport.getStatus();
  }

  getSnapshot(): ControllerState {
    return {
      buttons: new Set(this.activeButtons),
      buttonMask: this.computeMask(this.activeButtons),
      analog: { ...this.analog },
      timestamp: performance.now(),
      sequence: this.sequence,
    };
  }

  /**
   * Assign the exact set of buttons currently pressed by a specific pointerId.
   * Supports slide-over chords on D-Pad and Face Buttons while guaranteeing that
   * releasing or moving pointer A never affects buttons held by pointer B.
   */
  setPointerButtons(pointerId: number, buttons: readonly PspButton[]): void {
    const prev = this.pointerButtons.get(pointerId);
    const nextSet = new Set(buttons);

    if (prev && prev.size === nextSet.size) {
      let unchanged = true;
      for (const btn of nextSet) {
        if (!prev.has(btn)) {
          unchanged = false;
          break;
        }
      }
      if (unchanged) return;
    }

    if (nextSet.size === 0) {
      this.pointerButtons.delete(pointerId);
    } else {
      this.pointerButtons.set(pointerId, nextSet);
    }

    this.recomputeButtonsAndEmit(true);
  }

  pressPointerButton(pointerId: number, button: PspButton): void {
    const current = this.pointerButtons.get(pointerId);
    if (current) {
      if (current.has(button)) return;
      current.add(button);
    } else {
      this.pointerButtons.set(pointerId, new Set([button]));
    }
    this.recomputeButtonsAndEmit(true);
  }

  releasePointer(pointerId: number): void {
    const hadButtons = this.pointerButtons.delete(pointerId);
    if (hadButtons) {
      this.recomputeButtonsAndEmit(false);
    }
    if (this.analogPointerId === pointerId) {
      this.releaseAnalog(pointerId);
    }
  }

  /**
   * Update virtual analog stick with raw normalized coordinates in [-1, 1].
   * Applies radial clamping, configurable deadzone remapping, and sensitivity curve.
   */
  updateAnalog(pointerId: number, rawX: number, rawY: number): void {
    if (this.analogPointerId !== null && this.analogPointerId !== pointerId) {
      // Ignore secondary pointer stealing an active analog drag
      return;
    }

    const wasInactive = !this.analog.active;
    this.analogPointerId = pointerId;

    const rawMag = Math.hypot(rawX, rawY);
    const clampedMag = Math.min(1, rawMag);

    let outX = 0;
    let outY = 0;

    if (clampedMag > this.deadzone && rawMag > 0) {
      const normalized = (clampedMag - this.deadzone) / (1 - this.deadzone);
      let curved = normalized;
      if (this.analogCurve === 'quadratic') curved = normalized * normalized;
      else if (this.analogCurve === 'cubic') curved = normalized * normalized * normalized;
      else if (this.analogCurve === 'precision') curved = Math.pow(normalized, 1.65);
      else if (this.analogCurve === 'aggressive') curved = Math.pow(normalized, 0.65);
      const scaledMag = Math.min(1, curved * this.sensitivity);
      outX = (rawX / rawMag) * scaledMag;
      outY = (rawY / rawMag) * scaledMag;
    }

    // Apply low-latency EMA smoothing (bypassed when returning directly to neutral)
    if (this.analogSmoothing > 0 && !wasInactive && (outX !== 0 || outY !== 0)) {
      const alpha = 1 - this.analogSmoothing;
      outX = this.analog.x + (outX - this.analog.x) * alpha;
      outY = this.analog.y + (outY - this.analog.y) * alpha;
    }

    const nextX = Math.round(outX * 1000) / 1000;
    const nextY = Math.round(outY * 1000) / 1000;
    const dx = Math.abs(nextX - this.analog.x);
    const dy = Math.abs(nextY - this.analog.y);
    if (!wasInactive && dx < 0.004 && dy < 0.004) {
      return;
    }

    this.analog = {
      x: nextX,
      y: nextY,
      magnitude: Math.round(clampedMag * 1000) / 1000,
      active: true,
    };

    if (wasInactive) {
      this.haptics.trigger('analog-engage');
    }

    const minIntervalMs = Math.max(4, Math.floor(1000 / this.updateRateHz));
    const now = performance.now();
    const isNeutral = nextX === 0 && nextY === 0;
    if (wasInactive || isNeutral || now - this.lastAnalogEmitAt >= minIntervalMs) {
      if (this.pendingAnalogTimer !== null) {
        window.clearTimeout(this.pendingAnalogTimer);
        this.pendingAnalogTimer = null;
      }
      this.lastAnalogEmitAt = now;
      this.emitStateAndPacket();
    } else if (this.pendingAnalogTimer === null) {
      this.pendingAnalogTimer = window.setTimeout(() => {
        this.pendingAnalogTimer = null;
        this.lastAnalogEmitAt = performance.now();
        this.emitStateAndPacket();
      }, Math.max(1, minIntervalMs - (now - this.lastAnalogEmitAt)));
    }
  }

  releaseAnalog(pointerId: number): void {
    if (this.analogPointerId !== null && this.analogPointerId !== pointerId) {
      return;
    }
    if (this.pendingAnalogTimer !== null) {
      window.clearTimeout(this.pendingAnalogTimer);
      this.pendingAnalogTimer = null;
    }
    this.analogPointerId = null;
    if (!this.analog.active && this.analog.x === 0 && this.analog.y === 0) {
      return;
    }
    this.analog = { x: 0, y: 0, magnitude: 0, active: false };
    this.emitStateAndPacket();
  }

  /** Force-release every button and recenter analog stick (e.g. window blur or disconnect). */
  releaseAll(): void {
    if (this.pendingAnalogTimer !== null) {
      window.clearTimeout(this.pendingAnalogTimer);
      this.pendingAnalogTimer = null;
    }
    const hadAny =
      this.pointerButtons.size > 0 ||
      this.keyboardButtons.size > 0 ||
      this.activeButtons.size > 0 ||
      this.analog.active;

    this.pointerButtons.clear();
    this.keyboardButtons.clear();
    this.analogPointerId = null;
    this.activeButtons.clear();
    this.analog = { x: 0, y: 0, magnitude: 0, active: false };

    if (hadAny) {
      this.emitStateAndPacket();
    }
  }

  subscribe(listener: StateListener): () => void {
    this.stateListeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  subscribeStatus(listener: StatusListener): () => void {
    this.statusListeners.add(listener);
    listener(this.transport.getStatus());
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  subscribeTelemetry(listener: TelemetryListener): () => void {
    this.telemetryListeners.add(listener);
    listener(this.transport.getTelemetry());
    return () => {
      this.telemetryListeners.delete(listener);
    };
  }

  dispose(): void {
    this.releaseAll();
    this.unbindTransport();
    if (this.detachGlobalListeners) {
      this.detachGlobalListeners();
      this.detachGlobalListeners = null;
    }
    this.transport.dispose();
    this.stateListeners.clear();
    this.statusListeners.clear();
    this.telemetryListeners.clear();
  }

  private unbindTransport(): void {
    if (this.unsubscribeTransportStatus) {
      this.unsubscribeTransportStatus();
      this.unsubscribeTransportStatus = null;
    }
    if (this.unsubscribeTransportTelemetry) {
      this.unsubscribeTransportTelemetry();
      this.unsubscribeTransportTelemetry = null;
    }
    if (this.unsubscribeTransportLost) {
      this.unsubscribeTransportLost();
      this.unsubscribeTransportLost = null;
    }
  }

  private bindTransport(transport: ControllerTransport): void {
    this.unsubscribeTransportStatus = transport.onStatusChange((status) => {
      for (const listener of this.statusListeners) {
        listener(status);
      }
    });
    this.unsubscribeTransportTelemetry = transport.onTelemetryChange((telemetry) => {
      for (const listener of this.telemetryListeners) {
        listener(telemetry);
      }
    });
    this.unsubscribeTransportLost = transport.onConnectionLost(() => {
      // Immediately clear all held buttons & analog axis when connection drops
      this.releaseAll();
    });
  }

  private recomputeButtonsAndEmit(triggerHaptics: boolean): void {
    const next = new Set<PspButton>();

    for (const set of this.pointerButtons.values()) {
      for (const btn of set) {
        next.add(btn);
      }
    }
    for (const btn of this.keyboardButtons) {
      next.add(btn);
    }

    let newlyPressed: PspButton | null = null;
    let changed = next.size !== this.activeButtons.size;

    for (const btn of next) {
      if (!this.activeButtons.has(btn)) {
        changed = true;
        if (newlyPressed === null) newlyPressed = btn;
      }
    }

    if (!changed) return;

    this.activeButtons = next;
    if (triggerHaptics && newlyPressed !== null) {
      this.haptics.trigger(BUTTON_HAPTIC_MAP[newlyPressed]);
    }
    this.emitStateAndPacket();
  }

  private computeMask(buttons: ReadonlySet<PspButton>): number {
    let mask = 0;
    for (const btn of buttons) {
      mask |= BUTTON_BITMASK[btn];
    }
    return mask;
  }

  private emitStateAndPacket(): void {
    const procStart = performance.now();
    const mask = this.computeMask(this.activeButtons);

    // Suppress exact duplicate wire frames
    if (
      mask === this.lastEmittedMask &&
      this.analog.x === this.lastEmittedAx &&
      this.analog.y === this.lastEmittedAy
    ) {
      return;
    }

    this.lastEmittedMask = mask;
    this.lastEmittedAx = this.analog.x;
    this.lastEmittedAy = this.analog.y;
    this.sequence += 1;

    const buttonsList: PspButton[] = [];
    for (const btn of ALL_PSP_BUTTONS) {
      if (this.activeButtons.has(btn)) {
        buttonsList.push(btn);
      }
    }

    const packet: InputPacket = {
      type: 'state',
      seq: this.sequence,
      ts: Math.round(procStart),
      mask,
      buttons: buttonsList,
      ax: this.analog.x,
      ay: this.analog.y,
    };

    // Always dispatch to transport immediately for minimum latency
    this.transport.send(packet);

    const snapshot: ControllerState = {
      buttons: new Set(this.activeButtons),
      buttonMask: mask,
      analog: { ...this.analog },
      timestamp: procStart,
      sequence: this.sequence,
    };

    for (const listener of this.stateListeners) {
      listener(snapshot);
    }

    const procMs = Math.max(0, performance.now() - procStart);
    this.lastProcessingMs = procMs;
    this.processingSamples += 1;
    this.avgProcessingMs += (procMs - this.avgProcessingMs) / Math.min(256, this.processingSamples);
    if (procMs > this.peakProcessingMs) {
      this.peakProcessingMs = procMs;
    }
  }

  private bindGlobalSafetyListeners(): void {
    const handleBlur = () => this.releaseAll();
    const handleVisibility = () => {
      if (document.hidden) this.releaseAll();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!this.keyboardEnabled) return;
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      const mapped = KEYBOARD_BINDINGS[e.code];
      if (!mapped) return;
      e.preventDefault();
      if (this.keyboardButtons.has(mapped)) return;
      this.keyboardButtons.add(mapped);
      this.recomputeButtonsAndEmit(false);
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      const mapped = KEYBOARD_BINDINGS[e.code];
      if (!mapped) return;
      if (!this.keyboardButtons.has(mapped)) return;
      this.keyboardButtons.delete(mapped);
      this.recomputeButtonsAndEmit(false);
    };
    const preventGesture = (e: Event) => {
      e.preventDefault();
    };

    window.addEventListener('blur', handleBlur);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    document.addEventListener('gesturestart', preventGesture);
    document.addEventListener('gesturechange', preventGesture);

    this.detachGlobalListeners = () => {
      window.removeEventListener('blur', handleBlur);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      document.removeEventListener('gesturestart', preventGesture);
      document.removeEventListener('gesturechange', preventGesture);
    };
  }
}
