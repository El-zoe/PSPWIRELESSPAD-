import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sanitizeAnalogSettings, DEFAULT_ANALOG_SETTINGS } from './analogProcessor.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const CONFIG_DIR = path.resolve(__dirname, '..', 'config');
export const DEFAULT_PROFILES_PATH = path.resolve(CONFIG_DIR, 'game-profiles.json');
const MAX_PROFILES = 32;

export const DEFAULT_GAME_PROFILES = Object.freeze([
  {
    id: 'psp-default',
    name: 'PSP Default (Balanced)',
    gameCode: '',
    backendPreference: 'keyboard',
    analog: { ...DEFAULT_ANALOG_SETTINGS },
    notes: 'Balanced deadzone and linear curve for general PSP titles.',
  },
  {
    id: 'action-racing-analog',
    name: 'Action & Racing (360° Analog)',
    gameCode: '',
    backendPreference: 'virtual-gamepad',
    analog: {
      deadzone: 0.06,
      sensitivity: 1.05,
      responseCurve: 'quadratic',
      smoothing: 0.15,
      invertX: false,
      invertY: false,
      updateRateHz: 120,
      calibration: { offsetX: 0, offsetY: 0, maxRadius: 1.0 },
    },
    notes: 'Smooth low-end control for racing, Monster Hunter, and GTA titles.',
  },
  {
    id: 'fighting-retro-dpad',
    name: 'Fighting & Retro (Crisp Digital)',
    gameCode: '',
    backendPreference: 'keyboard',
    analog: {
      deadzone: 0.14,
      sensitivity: 1.15,
      responseCurve: 'aggressive',
      smoothing: 0.0,
      invertX: false,
      invertY: false,
      updateRateHz: 120,
      calibration: { offsetX: 0, offsetY: 0, maxRadius: 1.0 },
    },
    notes: 'Zero smoothing and tight keyboard fallback response.',
  },
]);

function assertConfinedPath(customPath, baseDir = CONFIG_DIR) {
  const resolvedBase = path.resolve(baseDir);
  const resolved = path.resolve(customPath);
  if (!resolved.startsWith(resolvedBase + path.sep)) {
    throw new Error(`Profiles config path must reside inside ${resolvedBase}.`);
  }
  return { resolved, resolvedBase };
}

export function sanitizeProfile(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const idRaw = typeof raw.id === 'string' ? raw.id.trim() : '';
  const id = idRaw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 48) : '';
  if (!id || !name) return null;

  return {
    id,
    name,
    gameCode: typeof raw.gameCode === 'string' ? raw.gameCode.trim().slice(0, 20) : '',
    backendPreference:
      raw.backendPreference === 'virtual-gamepad' ? 'virtual-gamepad' : 'keyboard',
    analog: sanitizeAnalogSettings(raw.analog || {}),
    notes: typeof raw.notes === 'string' ? raw.notes.trim().slice(0, 160) : '',
  };
}

export function loadGameProfiles(customPath = DEFAULT_PROFILES_PATH, baseDir = CONFIG_DIR) {
  const { resolved } = assertConfinedPath(customPath, baseDir);
  if (!fs.existsSync(resolved)) {
    return {
      source: 'defaults',
      configPath: resolved,
      activeProfileId: 'psp-default',
      profiles: DEFAULT_GAME_PROFILES.map((p) => ({
        ...p,
        analog: sanitizeAnalogSettings(p.analog),
      })),
    };
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(resolved, 'utf8'));
    const profiles = Array.isArray(parsed.profiles)
      ? parsed.profiles.map(sanitizeProfile).filter(Boolean).slice(0, MAX_PROFILES)
      : [];
    if (profiles.length === 0) {
      return {
        source: 'defaults',
        configPath: resolved,
        activeProfileId: 'psp-default',
        profiles: DEFAULT_GAME_PROFILES.map((p) => ({
          ...p,
          analog: sanitizeAnalogSettings(p.analog),
        })),
      };
    }
    const activeProfileId =
      typeof parsed.activeProfileId === 'string' &&
      profiles.some((p) => p.id === parsed.activeProfileId)
        ? parsed.activeProfileId
        : profiles[0].id;
    return {
      source: 'file',
      configPath: resolved,
      activeProfileId,
      profiles,
    };
  } catch {
    return {
      source: 'defaults',
      configPath: resolved,
      activeProfileId: 'psp-default',
      profiles: DEFAULT_GAME_PROFILES.map((p) => ({
        ...p,
        analog: sanitizeAnalogSettings(p.analog),
      })),
    };
  }
}

export function saveGameProfiles(payload, customPath = DEFAULT_PROFILES_PATH, baseDir = CONFIG_DIR) {
  const { resolved, resolvedBase } = assertConfinedPath(customPath, baseDir);
  const profiles = Array.isArray(payload.profiles)
    ? payload.profiles.map(sanitizeProfile).filter(Boolean).slice(0, MAX_PROFILES)
    : [];
  if (profiles.length === 0) {
    throw new Error('At least one valid game profile is required.');
  }
  const activeProfileId =
    typeof payload.activeProfileId === 'string' &&
    profiles.some((p) => p.id === payload.activeProfileId)
      ? payload.activeProfileId
      : profiles[0].id;

  const data = {
    version: 1,
    activeProfileId,
    profiles,
  };
  fs.mkdirSync(resolvedBase, { recursive: true });
  const tmpPath = `${resolved}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpPath, resolved);
  return data;
}
