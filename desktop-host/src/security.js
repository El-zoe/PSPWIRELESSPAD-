import crypto from 'node:crypto';

const MAX_FAILED_ATTEMPTS = 5;
const ATTEMPT_WINDOW_MS = 60_000;
const LOCKOUT_DURATION_MS = 60_000;

function sha256(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest();
}

export class PairingSecurity {
  constructor(envPin = process.env.PSP_PAD_PIN) {
    if (typeof envPin === 'string' && /^\d{6}$/.test(envPin.trim())) {
      this.pin = envPin.trim();
      this.pinSource = 'env';
    } else {
      this.pin = String(crypto.randomInt(100000, 1_000_000));
      this.pinSource = 'generated';
    }
    this.pinDigest = sha256(this.pin);
    this.activeSessionToken = null;
    this.activeSessionDigest = null;
    this.attemptsByIp = new Map();
  }

  getPin() {
    return this.pin;
  }

  regeneratePin() {
    this.pin = String(crypto.randomInt(100000, 1_000_000));
    this.pinSource = 'generated';
    this.pinDigest = sha256(this.pin);
    this.revokeSession();
    return this.pin;
  }

  revokeSession() {
    this.activeSessionToken = null;
    this.activeSessionDigest = null;
  }

  checkRateLimit(ip) {
    const now = Date.now();
    const record = this.attemptsByIp.get(ip);
    if (!record) return { allowed: true, retryAfterSec: 0 };

    if (record.lockedUntil && now < record.lockedUntil) {
      return {
        allowed: false,
        retryAfterSec: Math.ceil((record.lockedUntil - now) / 1000),
      };
    }

    if (now - record.windowStart > ATTEMPT_WINDOW_MS) {
      this.attemptsByIp.delete(ip);
      return { allowed: true, retryAfterSec: 0 };
    }

    return { allowed: true, retryAfterSec: 0 };
  }

  recordFailure(ip) {
    const now = Date.now();
    let record = this.attemptsByIp.get(ip);
    if (!record || now - record.windowStart > ATTEMPT_WINDOW_MS) {
      record = { count: 0, windowStart: now, lockedUntil: 0 };
    }
    record.count += 1;
    if (record.count >= MAX_FAILED_ATTEMPTS) {
      record.lockedUntil = now + LOCKOUT_DURATION_MS;
    }
    this.attemptsByIp.set(ip, record);
    return {
      locked: record.lockedUntil > now,
      retryAfterSec:
        record.lockedUntil > now
          ? Math.ceil((record.lockedUntil - now) / 1000)
          : 0,
    };
  }

  clearFailures(ip) {
    this.attemptsByIp.delete(ip);
  }

  verifyAuth({ ip, pin, sessionToken }) {
    const limit = this.checkRateLimit(ip);
    if (!limit.allowed) {
      return {
        ok: false,
        code: 'RATE_LIMITED',
        message: `Too many failed pairing attempts. Try again in ${limit.retryAfterSec}s.`,
        retryAfterSec: limit.retryAfterSec,
      };
    }

    // Allow seamless reconnect if client presents the exact active in-memory session token
    if (sessionToken && this.activeSessionDigest) {
      const providedDigest = sha256(sessionToken);
      if (crypto.timingSafeEqual(providedDigest, this.activeSessionDigest)) {
        this.clearFailures(ip);
        return {
          ok: true,
          sessionToken: this.activeSessionToken,
          reusedSession: true,
        };
      }
    }

    if (!/^\d{6}$/.test(pin)) {
      const failure = this.recordFailure(ip);
      return {
        ok: false,
        code: failure.locked ? 'RATE_LIMITED' : 'INVALID_PIN',
        message: failure.locked
          ? `Too many failed pairing attempts. Try again in ${failure.retryAfterSec}s.`
          : 'Invalid 6-digit pairing PIN.',
        retryAfterSec: failure.retryAfterSec || undefined,
      };
    }

    const providedDigest = sha256(pin);
    const matches = crypto.timingSafeEqual(providedDigest, this.pinDigest);
    if (!matches) {
      const failure = this.recordFailure(ip);
      return {
        ok: false,
        code: failure.locked ? 'RATE_LIMITED' : 'INVALID_PIN',
        message: failure.locked
          ? `Too many failed pairing attempts. Try again in ${failure.retryAfterSec}s.`
          : 'Pairing PIN did not match the desktop host.',
        retryAfterSec: failure.retryAfterSec || undefined,
      };
    }

    this.clearFailures(ip);
    const token = crypto.randomBytes(24).toString('hex');
    this.activeSessionToken = token;
    this.activeSessionDigest = sha256(token);
    return {
      ok: true,
      sessionToken: token,
      reusedSession: false,
    };
  }
}

export function isLoopbackAddress(address) {
  if (!address) return false;
  return (
    address === '127.0.0.1' ||
    address === '::1' ||
    address === '::ffff:127.0.0.1'
  );
}
