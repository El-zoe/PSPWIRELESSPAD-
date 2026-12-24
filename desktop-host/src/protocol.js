export const PROTOCOL_VERSION = 1;
export const HEARTBEAT_INTERVAL_MS = 2000;
export const CLIENT_TIMEOUT_MS = 7000;
export const MAX_PAYLOAD_BYTES = 4096;

export const ALL_PSP_BUTTONS = Object.freeze([
  'UP',
  'DOWN',
  'LEFT',
  'RIGHT',
  'TRIANGLE',
  'CIRCLE',
  'CROSS',
  'SQUARE',
  'L',
  'R',
  'START',
  'SELECT',
]);

const VALID_BUTTON_SET = new Set(ALL_PSP_BUTTONS);

export const BUTTON_BITMASK = Object.freeze({
  SELECT: 1 << 0,
  START: 1 << 1,
  UP: 1 << 4,
  RIGHT: 1 << 5,
  DOWN: 1 << 6,
  LEFT: 1 << 7,
  L: 1 << 8,
  R: 1 << 9,
  TRIANGLE: 1 << 12,
  CIRCLE: 1 << 13,
  CROSS: 1 << 14,
  SQUARE: 1 << 15,
});

function clampAxis(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  const clamped = Math.max(-1, Math.min(1, value));
  return Math.round(clamped * 1000) / 1000;
}

export function sanitizeDeviceName(raw) {
  if (typeof raw !== 'string') return 'Android PSP Pad';
  const cleaned = raw.replace(/[\r\n\t\x00-\x1f\x7f]/g, '').trim().slice(0, 32);
  return cleaned || 'Android PSP Pad';
}

/**
 * Strictly parses and validates incoming WebSocket JSON frames from controller clients.
 * Returns null if the payload is malformed or fails schema validation.
 */
export function parseClientMessage(rawBuffer) {
  let text;
  if (typeof rawBuffer === 'string') {
    text = rawBuffer;
  } else if (Buffer.isBuffer(rawBuffer)) {
    if (rawBuffer.length > MAX_PAYLOAD_BYTES) return null;
    text = rawBuffer.toString('utf8');
  } else {
    return null;
  }

  if (text.length > MAX_PAYLOAD_BYTES) return null;

  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;

  switch (data.type) {
    case 'auth': {
      const pin = typeof data.pin === 'string' ? data.pin.trim() : '';
      const sessionToken =
        typeof data.sessionToken === 'string' && data.sessionToken.length <= 128
          ? data.sessionToken
          : null;
      return {
        type: 'auth',
        version: typeof data.version === 'number' ? data.version : PROTOCOL_VERSION,
        pin,
        sessionToken,
        deviceName: sanitizeDeviceName(data.deviceName),
      };
    }

    case 'input': {
      if (!Array.isArray(data.buttons) || data.buttons.length > ALL_PSP_BUTTONS.length) {
        return null;
      }
      const uniqueButtons = [];
      const seen = new Set();
      let mask = 0;
      for (const btn of data.buttons) {
        if (typeof btn !== 'string' || !VALID_BUTTON_SET.has(btn)) return null;
        if (!seen.has(btn)) {
          seen.add(btn);
          uniqueButtons.push(btn);
          mask |= BUTTON_BITMASK[btn];
        }
      }

      const seq =
        typeof data.seq === 'number' && Number.isInteger(data.seq) && data.seq >= 0
          ? data.seq
          : 0;
      const ts =
        typeof data.ts === 'number' && Number.isFinite(data.ts) ? data.ts : Date.now();

      return {
        type: 'input',
        version: typeof data.version === 'number' ? data.version : PROTOCOL_VERSION,
        seq,
        ts,
        mask,
        buttons: uniqueButtons,
        ax: clampAxis(data.ax),
        ay: clampAxis(data.ay),
      };
    }

    case 'ping': {
      if (typeof data.clientTime !== 'number' || !Number.isFinite(data.clientTime)) {
        return null;
      }
      const lastRttMs =
        typeof data.lastRttMs === 'number' &&
        Number.isFinite(data.lastRttMs) &&
        data.lastRttMs >= 0 &&
        data.lastRttMs <= 60000
          ? Math.round(data.lastRttMs)
          : null;
      return {
        type: 'ping',
        clientTime: data.clientTime,
        lastRttMs,
      };
    }

    case 'bye': {
      return {
        type: 'bye',
        reason: data.reason === 'hidden' ? 'hidden' : 'user',
      };
    }

    default:
      return null;
  }
}
