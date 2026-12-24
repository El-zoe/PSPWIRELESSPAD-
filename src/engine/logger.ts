export type ClientLogLevel = 'info' | 'warn' | 'error' | 'safety' | 'perf';

export interface ClientLogEntry {
  ts: string;
  level: ClientLogLevel;
  category: string;
  message: string;
}

const MAX_CLIENT_LOGS = 160;

export function redactSensitiveText(input: string): string {
  return String(input ?? '')
    .replace(
      /\b(pin|sessionToken|session_token|token|password|authorization)\b(\s*[:=]\s*)(["']?)[^\s"',}]+(["']?)/gi,
      '$1$2$3[REDACTED]$4'
    )
    .replace(/\b[a-f0-9]{32,}\b/gi, '[REDACTED_TOKEN]');
}

export class ClientLogger {
  private entries: ClientLogEntry[] = [];
  private errorCount = 0;

  log(level: ClientLogLevel, category: string, message: string): void {
    const entry: ClientLogEntry = {
      ts: new Date().toISOString(),
      level,
      category: category.slice(0, 32),
      message: redactSensitiveText(message).slice(0, 360),
    };
    this.entries.push(entry);
    if (this.entries.length > MAX_CLIENT_LOGS) {
      this.entries.shift();
    }
    if (level === 'error') {
      this.errorCount += 1;
    }
  }

  getRecent(limit = 40): ClientLogEntry[] {
    return this.entries.slice(-Math.max(1, Math.min(MAX_CLIENT_LOGS, limit))).reverse();
  }

  getErrorCount(): number {
    return this.errorCount;
  }

  clear(): void {
    this.entries = [];
  }
}

export interface BrowserMemoryEstimate {
  usedHeapMb: number;
  totalHeapMb: number;
  limitHeapMb: number;
  source: 'measured';
}

export function readBrowserMemory(): BrowserMemoryEstimate | null {
  const perf = performance as Performance & {
    memory?: {
      usedJSHeapSize: number;
      totalJSHeapSize: number;
      jsHeapSizeLimit: number;
    };
  };
  if (!perf.memory) return null;
  const toMb = (b: number) => Math.round((b / (1024 * 1024)) * 10) / 10;
  return {
    usedHeapMb: toMb(perf.memory.usedJSHeapSize),
    totalHeapMb: toMb(perf.memory.totalJSHeapSize),
    limitHeapMb: toMb(perf.memory.jsHeapSizeLimit),
    source: 'measured',
  };
}

export function downloadDiagnosticJson(filename: string, report: Record<string, unknown>): void {
  const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
