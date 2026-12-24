import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_ANALOG_SETTINGS, sanitizeAnalogSettings } from './analogProcessor.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const CONFIG_DIR = path.resolve(__dirname, '..', 'config');
export const DEFAULT_ANALOG_CONFIG_PATH = path.resolve(CONFIG_DIR, 'analog-settings.json');

export function loadAnalogConfig(customPath = DEFAULT_ANALOG_CONFIG_PATH, baseDir = CONFIG_DIR) {
  const resolvedBase = path.resolve(baseDir);
  const resolved = path.resolve(customPath);
  if (!resolved.startsWith(resolvedBase + path.sep)) {
    throw new Error(`Analog config path must reside inside ${resolvedBase}.`);
  }

  let source = 'defaults';
  let raw = {};
  if (fs.existsSync(resolved)) {
    try {
      raw = JSON.parse(fs.readFileSync(resolved, 'utf8'));
      source = 'file';
    } catch {
      raw = {};
    }
  }

  return {
    source,
    configPath: resolved,
    settings: sanitizeAnalogSettings({ ...DEFAULT_ANALOG_SETTINGS, ...raw }),
  };
}

export function saveAnalogConfig(settings, customPath = DEFAULT_ANALOG_CONFIG_PATH, baseDir = CONFIG_DIR) {
  const resolvedBase = path.resolve(baseDir);
  const resolved = path.resolve(customPath);
  if (!resolved.startsWith(resolvedBase + path.sep)) {
    throw new Error(`Analog config path must reside inside ${resolvedBase}.`);
  }
  const clean = sanitizeAnalogSettings(settings);
  const payload = {
    version: 1,
    description: 'Stage 5/6 analog stick processing configuration for Virtual Gamepad Mode.',
    ...clean,
  };
  fs.mkdirSync(resolvedBase, { recursive: true });
  const tmpPath = `${resolved}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpPath, resolved);
  return clean;
}
