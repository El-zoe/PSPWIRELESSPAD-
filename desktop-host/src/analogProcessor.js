export const RESPONSE_CURVES = Object.freeze([
  'linear',
  'quadratic',
  'cubic',
  'precision',
  'aggressive',
]);

export const UPDATE_RATES = Object.freeze([30, 60, 120, 250]);

export const DEFAULT_ANALOG_SETTINGS = Object.freeze({
  deadzone: 0.08,
  sensitivity: 1.0,
  responseCurve: 'linear',
  smoothing: 0.0,
  invertX: false,
  invertY: false,
  updateRateHz: 120,
  calibration: Object.freeze({
    offsetX: 0,
    offsetY: 0,
    maxRadius: 1.0,
  }),
});

function clamp(value, min, max, fallback) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

export function sanitizeAnalogSettings(raw = {}) {
  const calRaw = raw && typeof raw.calibration === 'object' ? raw.calibration : {};
  const curve = RESPONSE_CURVES.includes(raw.responseCurve)
    ? raw.responseCurve
    : DEFAULT_ANALOG_SETTINGS.responseCurve;
  const requestedRate = Number(raw.updateRateHz);
  const updateRateHz = UPDATE_RATES.includes(requestedRate)
    ? requestedRate
    : DEFAULT_ANALOG_SETTINGS.updateRateHz;

  return {
    deadzone: Math.round(clamp(Number(raw.deadzone), 0, 0.45, DEFAULT_ANALOG_SETTINGS.deadzone) * 1000) / 1000,
    sensitivity: Math.round(clamp(Number(raw.sensitivity), 0.5, 2.0, DEFAULT_ANALOG_SETTINGS.sensitivity) * 1000) / 1000,
    responseCurve: curve,
    smoothing: Math.round(clamp(Number(raw.smoothing), 0, 0.8, DEFAULT_ANALOG_SETTINGS.smoothing) * 100) / 100,
    invertX: typeof raw.invertX === 'boolean' ? raw.invertX : DEFAULT_ANALOG_SETTINGS.invertX,
    invertY: typeof raw.invertY === 'boolean' ? raw.invertY : DEFAULT_ANALOG_SETTINGS.invertY,
    updateRateHz,
    calibration: {
      offsetX: Math.round(clamp(Number(calRaw.offsetX), -0.35, 0.35, 0) * 1000) / 1000,
      offsetY: Math.round(clamp(Number(calRaw.offsetY), -0.35, 0.35, 0) * 1000) / 1000,
      maxRadius: Math.round(clamp(Number(calRaw.maxRadius), 0.5, 1.25, 1.0) * 1000) / 1000,
    },
  };
}

/**
 * Applies a response curve to a normalized radial magnitude in [0, 1].
 */
export function applyResponseCurve(magnitude, curve) {
  const m = Math.max(0, Math.min(1, magnitude));
  switch (curve) {
    case 'quadratic':
      return m * m;
    case 'cubic':
      return m * m * m;
    case 'precision':
      // Smooth blend emphasizing fine inner stick control
      return Math.pow(m, 1.65);
    case 'aggressive':
      // Faster initial ramp for snappy arcade games
      return Math.pow(m, 0.65);
    case 'linear':
    default:
      return m;
  }
}

/**
 * Converts a normalized axis [-1, 1] into signed 16-bit XInput range [-32767, 32767].
 */
export function toXInputAxis(normalized) {
  const clamped = Math.max(-1, Math.min(1, Number.isFinite(normalized) ? normalized : 0));
  const val = Math.round(clamped * 32767);
  return val === 0 ? 0 : val;
}

/**
 * Full 360-degree analog processing pipeline:
 * 1. Calibration center offset & maxRadius normalization
 * 2. Radial deadzone with smooth rescaling (zero snap jump at edge)
 * 3. Response curve & sensitivity scaling
 * 4. Optional X/Y inversion
 * 5. Circular clamp preserving angle + XInput Y-up conversion
 */
export function processAnalogStick(rawX, rawY, settings) {
  const cfg = sanitizeAnalogSettings(settings);
  const inX = Number.isFinite(rawX) ? rawX : 0;
  const inY = Number.isFinite(rawY) ? rawY : 0;

  // 1. Calibration offset & radius scaling
  const calX = (inX - cfg.calibration.offsetX) / cfg.calibration.maxRadius;
  const calY = (inY - cfg.calibration.offsetY) / cfg.calibration.maxRadius;
  const rawMag = Math.hypot(calX, calY);
  const clampedRawMag = Math.min(1, rawMag);

  // 2. Radial deadzone
  let outX = 0;
  let outY = 0;
  let outMag = 0;

  if (clampedRawMag > cfg.deadzone && rawMag > 0) {
    const rescaled = (clampedRawMag - cfg.deadzone) / (1 - cfg.deadzone);
    // 3. Response curve & sensitivity
    const curved = applyResponseCurve(rescaled, cfg.responseCurve);
    outMag = Math.min(1, curved * cfg.sensitivity);
    outX = (calX / rawMag) * outMag;
    outY = (calY / rawMag) * outMag;
  }

  // 4. Optional axis inversion
  if (cfg.invertX) outX = -outX;
  if (cfg.invertY) outY = -outY;

  // 5. Round cleanly for deterministic telemetry & XInput conversion
  const round3 = (v) => (Math.abs(v) < 0.0005 ? 0 : Math.round(v * 1000) / 1000);
  const x = round3(outX);
  const y = round3(outY);
  const magnitude = round3(outMag);
  const angleDeg =
    magnitude > 0
      ? Math.round(((Math.atan2(y, x) * 180) / Math.PI + 360) % 360)
      : 0;

  // Screen-space Y is +down; XInput leftY is +up
  const xinputX = toXInputAxis(x);
  const xinputY = toXInputAxis(-y);

  return {
    rawX: round3(inX),
    rawY: round3(inY),
    rawMagnitude: round3(clampedRawMag),
    x,
    y,
    magnitude,
    angleDeg,
    inDeadzone: clampedRawMag <= cfg.deadzone,
    xinputX,
    xinputY,
  };
}

/**
 * Low-latency EMA smoothing filter for continuous analog stick movement.
 * Always bypasses smoothing immediately when target returns to neutral (0, 0)
 * so stopping or reversing never feels sluggish or sticky.
 */
export function applyAnalogSmoothing(prev, target, smoothing) {
  const s = Math.max(0, Math.min(0.8, Number.isFinite(smoothing) ? smoothing : 0));
  if (s === 0 || !prev || target.magnitude === 0) {
    return target;
  }
  const alpha = 1 - s;
  const round3 = (v) => (Math.abs(v) < 0.0005 ? 0 : Math.round(v * 1000) / 1000);
  const x = round3(prev.x + (target.x - prev.x) * alpha);
  const y = round3(prev.y + (target.y - prev.y) * alpha);
  const magnitude = round3(Math.min(1, Math.hypot(x, y)));
  const angleDeg =
    magnitude > 0
      ? Math.round(((Math.atan2(y, x) * 180) / Math.PI + 360) % 360)
      : 0;
  return {
    ...target,
    x,
    y,
    magnitude,
    angleDeg,
    xinputX: toXInputAxis(x),
    xinputY: toXInputAxis(-y),
  };
}

