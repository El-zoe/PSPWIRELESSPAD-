const MAX_LOGS = 200;

const SECRET_KEYS = new Set([
  'pin',
  'sessionToken',
  'session_token',
  'token',
  'password',
  'authorization',
  'secret',
  'cookie',
]);

/**
 * Redacts potential secrets (pairing PINs, session tokens, auth headers)
 * from structured log messages and metadata before storage or export.
 */
export function redactString(input) {
  let out = String(input ?? '');
  // Redact explicit key=value or key: value PIN/token patterns
  out = out.replace(
    /\b(pin|sessionToken|session_token|token|password|authorization)\b(\s*[:=]\s*)(["']?)[^\s"',}]+(["']?)/gi,
    '$1$2$3[REDACTED]$4'
  );
  // Redact hex tokens (24+ chars)
  out = out.replace(/\b[a-f0-9]{32,}\b/gi, '[REDACTED_TOKEN]');
  return out;
}

export function redactValue(value, depth = 0) {
  if (depth > 4) return '[TRUNCATED]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return redactString(value);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) {
    return value.slice(0, 32).map((item) => redactValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const clean = {};
    for (const [k, v] of Object.entries(value)) {
      if (SECRET_KEYS.has(k.toLowerCase()) || SECRET_KEYS.has(k)) {
        clean[k] = '[REDACTED]';
      } else {
        clean[k] = redactValue(v, depth + 1);
      }
    }
    return clean;
  }
  return redactString(value);
}

/**
 * Lightweight structured logger with bounded memory ring buffer and
 * guaranteed secret redaction for safe diagnostic report export.
 */
export class StructuredLogger {
  constructor(maxEntries = MAX_LOGS) {
    this.maxEntries = maxEntries;
    this.entries = [];
    this.errorCount = 0;
    this.warnCount = 0;
    this.lastError = null;
  }

  log(level, category, message, meta = undefined) {
    const lvl = level === 'error' || level === 'warn' || level === 'perf' || level === 'safety'
      ? level
      : 'info';
    const entry = {
      ts: new Date().toISOString(),
      level: lvl,
      category: String(category || 'host').slice(0, 32),
      message: redactString(message).slice(0, 400),
      ...(meta !== undefined ? { meta: redactValue(meta) } : {}),
    };

    this.entries.push(entry);
    if (this.entries.length > this.maxEntries) {
      this.entries.shift();
    }

    if (lvl === 'error') {
      this.errorCount += 1;
      this.lastError = entry;
    } else if (lvl === 'warn') {
      this.warnCount += 1;
    }
    return entry;
  }

  info(category, message, meta) {
    return this.log('info', category, message, meta);
  }

  warn(category, message, meta) {
    return this.log('warn', category, message, meta);
  }

  error(category, message, meta) {
    return this.log('error', category, message, meta);
  }

  safety(category, message, meta) {
    return this.log('safety', category, message, meta);
  }

  perf(category, message, meta) {
    return this.log('perf', category, message, meta);
  }

  getRecent(limit = 40) {
    return this.entries.slice(-Math.max(1, Math.min(this.maxEntries, limit))).reverse();
  }

  getSummary() {
    return {
      totalEntries: this.entries.length,
      errorCount: this.errorCount,
      warnCount: this.warnCount,
      lastError: this.lastError,
      recent: this.getRecent(25),
    };
  }

  clear() {
    this.entries = [];
  }
}
