import { DEFAULT_CUSTOM_LAYOUT, sanitizeCustomLayout } from './layout';
import { DEFAULT_HOST_PORT } from './protocol';
import type { AnalogCurve, ControllerSettings, InputUpdateRateHz } from './types';

export const SETTINGS_STORAGE_KEY = 'psp_wireless_pad_settings_v1';

export const DEFAULT_SETTINGS: ControllerSettings = {
  globalScale: 1.0,
  dpadScale: 1.0,
  faceScale: 1.0,
  analogScale: 1.0,
  shoulderScale: 1.0,
  controlOpacity: 0.96,
  hapticsEnabled: true,
  hapticDurationMs: 14,
  analogDeadzone: 0.1,
  analogSensitivity: 1.1,
  analogCurve: 'linear',
  analogSmoothing: 0.0,
  updateRateHz: 120,
  leftLayout: 'dpad-top',
  useCustomLayout: false,
  customLayout: DEFAULT_CUSTOM_LAYOUT,
  showInputMonitor: true,
  keyboardFallback: true,
  hostProtocol: 'ws',
  hostIp: '192.168.1.100',
  hostPort: DEFAULT_HOST_PORT,
  deviceName: 'Android PSP Pad',
  hostUrl: `ws://192.168.1.100:${DEFAULT_HOST_PORT}/ws`,
};

function clamp(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export function sanitizeSettings(raw: Partial<ControllerSettings>): ControllerSettings {
  const hostProtocol = raw.hostProtocol === 'wss' ? 'wss' : 'ws';
  const hostIp =
    typeof raw.hostIp === 'string' && raw.hostIp.trim().length > 0
      ? raw.hostIp.trim().slice(0, 253)
      : DEFAULT_SETTINGS.hostIp;
  const hostPort = Math.round(
    clamp(Number(raw.hostPort), 1, 65535, DEFAULT_SETTINGS.hostPort)
  );
  const deviceName =
    typeof raw.deviceName === 'string' && raw.deviceName.trim().length > 0
      ? raw.deviceName.trim().slice(0, 32)
      : DEFAULT_SETTINGS.deviceName;

  return {
    globalScale: clamp(Number(raw.globalScale), 0.7, 1.3, DEFAULT_SETTINGS.globalScale),
    dpadScale: clamp(Number(raw.dpadScale), 0.75, 1.35, DEFAULT_SETTINGS.dpadScale),
    faceScale: clamp(Number(raw.faceScale), 0.75, 1.35, DEFAULT_SETTINGS.faceScale),
    analogScale: clamp(Number(raw.analogScale), 0.75, 1.35, DEFAULT_SETTINGS.analogScale),
    shoulderScale: clamp(Number(raw.shoulderScale), 0.8, 1.3, DEFAULT_SETTINGS.shoulderScale),
    controlOpacity: clamp(Number(raw.controlOpacity), 0.3, 1.0, DEFAULT_SETTINGS.controlOpacity),
    hapticsEnabled:
      typeof raw.hapticsEnabled === 'boolean'
        ? raw.hapticsEnabled
        : DEFAULT_SETTINGS.hapticsEnabled,
    hapticDurationMs: clamp(
      Math.round(Number(raw.hapticDurationMs)),
      6,
      35,
      DEFAULT_SETTINGS.hapticDurationMs
    ),
    analogDeadzone: clamp(
      Number(raw.analogDeadzone),
      0.0,
      0.35,
      DEFAULT_SETTINGS.analogDeadzone
    ),
    analogSensitivity: clamp(
      Number(raw.analogSensitivity),
      0.7,
      1.6,
      DEFAULT_SETTINGS.analogSensitivity
    ),
    analogCurve: (
      ['linear', 'quadratic', 'cubic', 'precision', 'aggressive'] as readonly AnalogCurve[]
    ).includes(raw.analogCurve as AnalogCurve)
      ? (raw.analogCurve as AnalogCurve)
      : DEFAULT_SETTINGS.analogCurve,
    analogSmoothing: clamp(
      Number(raw.analogSmoothing),
      0.0,
      0.8,
      DEFAULT_SETTINGS.analogSmoothing
    ),
    updateRateHz: ([30, 60, 120, 250] as readonly InputUpdateRateHz[]).includes(
      Number(raw.updateRateHz) as InputUpdateRateHz
    )
      ? (Number(raw.updateRateHz) as InputUpdateRateHz)
      : DEFAULT_SETTINGS.updateRateHz,
    leftLayout: raw.leftLayout === 'analog-top' ? 'analog-top' : 'dpad-top',
    useCustomLayout:
      typeof raw.useCustomLayout === 'boolean'
        ? raw.useCustomLayout
        : DEFAULT_SETTINGS.useCustomLayout,
    customLayout: sanitizeCustomLayout(raw.customLayout),
    showInputMonitor:
      typeof raw.showInputMonitor === 'boolean'
        ? raw.showInputMonitor
        : DEFAULT_SETTINGS.showInputMonitor,
    keyboardFallback:
      typeof raw.keyboardFallback === 'boolean'
        ? raw.keyboardFallback
        : DEFAULT_SETTINGS.keyboardFallback,
    hostProtocol,
    hostIp,
    hostPort,
    deviceName,
    hostUrl: `${hostProtocol}://${hostIp}:${hostPort}/ws`,
  };
}

export function loadSettings(): ControllerSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<ControllerSettings>;
    return sanitizeSettings(parsed);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: ControllerSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}
