import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALL_MAPPING_INPUTS, resolveKeyDefinition } from './keyMap.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const CONFIG_DIR = path.resolve(__dirname, '..', 'config');
export const DEFAULT_CONFIG_PATH = path.resolve(CONFIG_DIR, 'key-mappings.json');

export const DEFAULT_MAPPINGS = Object.freeze({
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
  ANALOG_UP: 'KeyW',
  ANALOG_DOWN: 'KeyS',
  ANALOG_LEFT: 'KeyA',
  ANALOG_RIGHT: 'KeyD',
});

export const DEFAULT_TEST_MAPPINGS = Object.freeze({
  UP: 'KeyU',
  DOWN: 'KeyN',
  LEFT: 'KeyH',
  RIGHT: 'KeyJ',
  TRIANGLE: 'KeyT',
  CIRCLE: 'KeyO',
  CROSS: 'KeyX',
  SQUARE: 'KeyZ',
  L: 'KeyQ',
  R: 'KeyE',
  START: 'KeyP',
  SELECT: 'KeyB',
  ANALOG_UP: 'KeyW',
  ANALOG_DOWN: 'KeyS',
  ANALOG_LEFT: 'KeyA',
  ANALOG_RIGHT: 'KeyD',
});

function sanitizeMappingTable(rawTable, fallbackTable, warnings, tableName) {
  const result = {};
  const usedKeys = new Map();

  for (const inputName of ALL_MAPPING_INPUTS) {
    const candidate = rawTable && typeof rawTable === 'object' ? rawTable[inputName] : undefined;
    const resolvedCandidate = resolveKeyDefinition(candidate);
    if (resolvedCandidate) {
      result[inputName] = candidate;
    } else {
      if (candidate !== undefined) {
        warnings.push(
          `${tableName}.${inputName}: unsupported key "${String(candidate)}", using fallback "${fallbackTable[inputName]}".`
        );
      }
      result[inputName] = fallbackTable[inputName];
    }

    const assignedKey = result[inputName];
    if (usedKeys.has(assignedKey)) {
      warnings.push(
        `${tableName}: "${assignedKey}" is mapped to both ${usedKeys.get(assignedKey)} and ${inputName}.`
      );
    } else {
      usedKeys.set(assignedKey, inputName);
    }
  }

  return result;
}

function clampNumber(value, min, max, fallback) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

/**
 * Loads and validates key-mappings.json.
 * Always confines file reads to `baseDir` (defaults to desktop-host/config/)
 * with a trailing path.sep boundary check.
 */
export function loadMappingConfig(customPath = DEFAULT_CONFIG_PATH, baseDir = CONFIG_DIR) {
  const resolvedBase = path.resolve(baseDir);
  const resolved = path.resolve(customPath);
  if (!resolved.startsWith(resolvedBase + path.sep)) {
    throw new Error(`Mapping config path must reside inside ${resolvedBase}.`);
  }

  const warnings = [];
  let source = 'defaults';
  let parsed = null;

  if (fs.existsSync(resolved)) {
    try {
      const rawText = fs.readFileSync(resolved, 'utf8');
      parsed = JSON.parse(rawText);
      source = 'file';
    } catch (err) {
      warnings.push(`Failed to read key-mappings.json (${err.message}); using defaults.`);
    }
  } else {
    warnings.push('key-mappings.json not found; using built-in default mappings.');
  }

  const analogCfg =
    parsed && typeof parsed.analogDigitalFallback === 'object'
      ? parsed.analogDigitalFallback
      : {};

  const threshold = clampNumber(analogCfg.threshold, 0.15, 0.9, 0.45);
  const hysteresis = clampNumber(analogCfg.hysteresis, 0.0, 0.25, 0.08);
  const releaseThreshold = Math.max(0.05, threshold - hysteresis);

  return {
    source,
    configPath: resolved,
    loadedAt: new Date().toISOString(),
    warnings,
    analogDigitalFallback: {
      enabled:
        typeof analogCfg.enabled === 'boolean' ? analogCfg.enabled : true,
      threshold,
      hysteresis,
      releaseThreshold,
    },
    mappings: sanitizeMappingTable(
      parsed?.mappings,
      DEFAULT_MAPPINGS,
      warnings,
      'mappings'
    ),
    testMappings: sanitizeMappingTable(
      parsed?.testMappings,
      DEFAULT_TEST_MAPPINGS,
      warnings,
      'testMappings'
    ),
  };
}
