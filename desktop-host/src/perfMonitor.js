import os from 'node:os';

const SAMPLE_WINDOW = 256;

function round2(n) {
  return Math.round(n * 100) / 100;
}

function round3(n) {
  return Math.round(n * 1000) / 1000;
}

class RollingMetric {
  constructor(capacity = SAMPLE_WINDOW) {
    this.capacity = capacity;
    this.samples = new Float64Array(capacity);
    this.index = 0;
    this.count = 0;
    this.sum = 0;
    this.peak = 0;
    this.last = 0;
  }

  record(value) {
    if (!Number.isFinite(value) || value < 0) return;
    if (this.count === this.capacity) {
      this.sum -= this.samples[this.index];
    } else {
      this.count += 1;
    }
    this.samples[this.index] = value;
    this.sum += value;
    this.index = (this.index + 1) % this.capacity;
    this.last = value;
    if (value > this.peak) this.peak = value;
  }

  getAverage() {
    return this.count > 0 ? this.sum / this.count : 0;
  }

  getPercentile(p) {
    if (this.count === 0) return 0;
    const copy = Array.from(this.samples.subarray(0, this.count));
    copy.sort((a, b) => a - b);
    const idx = Math.min(copy.length - 1, Math.max(0, Math.floor((p / 100) * copy.length)));
    return copy[idx];
  }

  reset() {
    this.index = 0;
    this.count = 0;
    this.sum = 0;
    this.peak = 0;
    this.last = 0;
  }

  toSummary() {
    return {
      lastMs: round3(this.last),
      avgMs: round3(this.getAverage()),
      p95Ms: round3(this.getPercentile(95)),
      peakMs: round3(this.peak),
      samples: this.count,
      source: 'measured',
    };
  }
}

/**
 * Tracks real, measured host performance metrics with bounded zero-allocation
 * circular buffers for long-session stability.
 */
export class PerformanceMonitor {
  constructor() {
    this.startedAt = Date.now();
    this.rttMetric = new RollingMetric(128);
    this.processingMetric = new RollingMetric(256);
    this.dispatchMetric = new RollingMetric(256);

    this.packetsAccepted = 0;
    this.packetsRejected = 0;
    this.packetsDroppedStale = 0;
    this.duplicatePacketsSkipped = 0;
    this.pingsReceived = 0;
    this.reconnectCount = 0;
    this.disconnectCount = 0;

    this.lastCpuUsage = process.cpuUsage();
    this.lastCpuSampleAt = process.hrtime.bigint();
    this.lastCpuPercent = 0;
    this.cpuCount = Math.max(1, os.cpus().length || 1);
    this.peakRssMb = 0;
  }

  recordRtt(rttMs) {
    this.pingsReceived += 1;
    this.rttMetric.record(rttMs);
  }

  recordProcessingMs(ms) {
    this.processingMetric.record(ms);
  }

  recordDispatchMs(ms) {
    this.dispatchMetric.record(ms);
  }

  recordAccepted() {
    this.packetsAccepted += 1;
  }

  recordRejected() {
    this.packetsRejected += 1;
  }

  recordDroppedStale() {
    this.packetsDroppedStale += 1;
  }

  recordDuplicateSkipped() {
    this.duplicatePacketsSkipped += 1;
  }

  recordReconnect() {
    this.reconnectCount += 1;
  }

  recordDisconnect() {
    this.disconnectCount += 1;
  }

  sampleSystemResources() {
    const nowNs = process.hrtime.bigint();
    const elapsedUs = Number(nowNs - this.lastCpuSampleAt) / 1000;
    if (elapsedUs >= 250_000) {
      const diff = process.cpuUsage(this.lastCpuUsage);
      const totalCpuUs = diff.user + diff.system;
      this.lastCpuPercent = round2(
        Math.min(100, (totalCpuUs / (elapsedUs * this.cpuCount)) * 100)
      );
      this.lastCpuUsage = process.cpuUsage();
      this.lastCpuSampleAt = nowNs;
    }

    const mem = process.memoryUsage();
    const rssMb = round2(mem.rss / (1024 * 1024));
    const heapUsedMb = round2(mem.heapUsed / (1024 * 1024));
    const heapTotalMb = round2(mem.heapTotal / (1024 * 1024));
    if (rssMb > this.peakRssMb) this.peakRssMb = rssMb;

    return {
      cpuPercent: this.lastCpuPercent,
      rssMb,
      peakRssMb: this.peakRssMb,
      heapUsedMb,
      heapTotalMb,
      uptimeSec: Math.round((Date.now() - this.startedAt) / 1000),
      source: 'measured',
    };
  }

  resetSessionMetrics() {
    this.rttMetric.reset();
    this.processingMetric.reset();
    this.dispatchMetric.reset();
  }

  toSnapshot() {
    const totalInputAttempts =
      this.packetsAccepted + this.packetsRejected + this.packetsDroppedStale;
    const stabilityPct =
      totalInputAttempts > 0
        ? round2((this.packetsAccepted / totalInputAttempts) * 100)
        : 100;

    return {
      rtt: this.rttMetric.toSummary(),
      inputProcessing: this.processingMetric.toSummary(),
      inputDispatch: this.dispatchMetric.toSummary(),
      packetsAccepted: this.packetsAccepted,
      packetsRejected: this.packetsRejected,
      packetsDroppedStale: this.packetsDroppedStale,
      duplicatePacketsSkipped: this.duplicatePacketsSkipped,
      pingsReceived: this.pingsReceived,
      reconnectCount: this.reconnectCount,
      disconnectCount: this.disconnectCount,
      stabilityPct,
      stabilitySource: totalInputAttempts > 0 ? 'measured' : 'estimate',
      system: this.sampleSystemResources(),
      nodeVersion: process.version,
      platform: process.platform,
    };
  }
}
