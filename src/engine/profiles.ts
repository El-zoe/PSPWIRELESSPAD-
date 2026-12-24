import { BUILT_IN_LAYOUT_PRESETS, DEFAULT_CUSTOM_LAYOUT, sanitizeCustomLayout, type CustomLayoutMap } from './layout';
import type { AnalogCurve, InputUpdateRateHz, LeftClusterLayout, PspButton } from './types';

export type PreferredBackend = 'virtual-gamepad' | 'keyboard';

export interface GameProfile {
  id: string;
  name: string;
  gameCode: string;
  backendPreference: PreferredBackend;
  leftLayout: LeftClusterLayout;
  useCustomLayout: boolean;
  customLayout: CustomLayoutMap;
  controlOpacity: number;
  analogDeadzone: number;
  analogSensitivity: number;
  analogCurve: AnalogCurve;
  analogSmoothing: number;
  updateRateHz: InputUpdateRateHz;
  /** Optional button label/mapping reference for PPSSPP game-specific configs */
  buttonMappings: Partial<Record<PspButton, string>>;
  notes: string;
}

export const PROFILES_STORAGE_KEY = 'psp_wireless_pad_game_profiles_v1';
const ACTIVE_PROFILE_KEY = 'psp_wireless_pad_active_profile_v1';

const DEFAULT_KEY_MAPPINGS: Record<PspButton, string> = {
  UP: 'ArrowUp',
  DOWN: 'ArrowDown',
  LEFT: 'ArrowLeft',
  RIGHT: 'ArrowRight',
  TRIANGLE: 'KeyI',
  CIRCLE: 'KeyL',
  CROSS: 'KeyK',
  SQUARE: 'KeyJ',
  L: 'KeyQ',
  R: 'KeyE',
  START: 'Enter',
  SELECT: 'Space',
};

export const STARTER_PROFILES: readonly GameProfile[] = [
  {
    id: 'psp-classic',
    name: 'Classic PSP (Default)',
    gameCode: '',
    backendPreference: 'keyboard',
    leftLayout: 'dpad-top',
    useCustomLayout: false,
    customLayout: DEFAULT_CUSTOM_LAYOUT,
    controlOpacity: 0.96,
    analogDeadzone: 0.08,
    analogSensitivity: 1.05,
    analogCurve: 'linear',
    analogSmoothing: 0,
    updateRateHz: 120,
    buttonMappings: { ...DEFAULT_KEY_MAPPINGS },
    notes: 'Balanced setup for general PSP games.',
  },
  {
    id: 'racing-action-analog',
    name: 'Racing & Action (360° Analog)',
    gameCode: 'ULUS-10041',
    backendPreference: 'virtual-gamepad',
    leftLayout: 'analog-top',
    useCustomLayout: true,
    customLayout: BUILT_IN_LAYOUT_PRESETS[1].layout,
    controlOpacity: 0.92,
    analogDeadzone: 0.06,
    analogSensitivity: 1.05,
    analogCurve: 'quadratic',
    analogSmoothing: 0.15,
    updateRateHz: 120,
    buttonMappings: { ...DEFAULT_KEY_MAPPINGS },
    notes: 'Smooth steering and camera control for racing/open-world games.',
  },
  {
    id: 'fighting-retro',
    name: 'Fighting & Retro (Low Delay)',
    gameCode: '',
    backendPreference: 'keyboard',
    leftLayout: 'dpad-top',
    useCustomLayout: false,
    customLayout: DEFAULT_CUSTOM_LAYOUT,
    controlOpacity: 1.0,
    analogDeadzone: 0.14,
    analogSensitivity: 1.15,
    analogCurve: 'aggressive',
    analogSmoothing: 0,
    updateRateHz: 250,
    buttonMappings: { ...DEFAULT_KEY_MAPPINGS },
    notes: 'Zero smoothing, crisp D-pad response, and fastest polling rate.',
  },
];

const VALID_CURVES: readonly AnalogCurve[] = [
  'linear',
  'quadratic',
  'cubic',
  'precision',
  'aggressive',
];
const VALID_RATES: readonly InputUpdateRateHz[] = [30, 60, 120, 250];

function clamp(v: number, min: number, max: number, fb: number): number {
  if (!Number.isFinite(v)) return fb;
  return Math.min(max, Math.max(min, v));
}

export function sanitizeGameProfile(raw: unknown): GameProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<GameProfile>;
  const id = typeof r.id === 'string' ? r.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) : '';
  const name = typeof r.name === 'string' ? r.name.trim().slice(0, 48) : '';
  if (!id || !name) return null;

  const curve = VALID_CURVES.includes(r.analogCurve as AnalogCurve)
    ? (r.analogCurve as AnalogCurve)
    : 'linear';
  const rate = VALID_RATES.includes(Number(r.updateRateHz) as InputUpdateRateHz)
    ? (Number(r.updateRateHz) as InputUpdateRateHz)
    : 120;

  return {
    id,
    name,
    gameCode: typeof r.gameCode === 'string' ? r.gameCode.trim().slice(0, 20) : '',
    backendPreference: r.backendPreference === 'virtual-gamepad' ? 'virtual-gamepad' : 'keyboard',
    leftLayout: r.leftLayout === 'analog-top' ? 'analog-top' : 'dpad-top',
    useCustomLayout: Boolean(r.useCustomLayout),
    customLayout: sanitizeCustomLayout(r.customLayout),
    controlOpacity: clamp(Number(r.controlOpacity), 0.3, 1.0, 0.96),
    analogDeadzone: clamp(Number(r.analogDeadzone), 0.0, 0.35, 0.08),
    analogSensitivity: clamp(Number(r.analogSensitivity), 0.7, 1.6, 1.05),
    analogCurve: curve,
    analogSmoothing: clamp(Number(r.analogSmoothing), 0.0, 0.8, 0),
    updateRateHz: rate,
    buttonMappings:
      r.buttonMappings && typeof r.buttonMappings === 'object'
        ? { ...DEFAULT_KEY_MAPPINGS, ...r.buttonMappings }
        : { ...DEFAULT_KEY_MAPPINGS },
    notes: typeof r.notes === 'string' ? r.notes.trim().slice(0, 140) : '',
  };
}

export function loadGameProfiles(): GameProfile[] {
  try {
    const raw = window.localStorage.getItem(PROFILES_STORAGE_KEY);
    if (!raw) return [...STARTER_PROFILES];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...STARTER_PROFILES];
    const clean = parsed.map(sanitizeGameProfile).filter(Boolean) as GameProfile[];
    return clean.length > 0 ? clean.slice(0, 24) : [...STARTER_PROFILES];
  } catch {
    return [...STARTER_PROFILES];
  }
}

export function saveGameProfiles(profiles: GameProfile[]): void {
  try {
    const clean = profiles.map(sanitizeGameProfile).filter(Boolean).slice(0, 24);
    window.localStorage.setItem(PROFILES_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore quota errors
  }
}

export function loadActiveProfileId(): string {
  try {
    return window.localStorage.getItem(ACTIVE_PROFILE_KEY) || 'psp-classic';
  } catch {
    return 'psp-classic';
  }
}

export function saveActiveProfileId(id: string): void {
  try {
    window.localStorage.setItem(ACTIVE_PROFILE_KEY, id);
  } catch {
    // Ignore quota errors
  }
}
