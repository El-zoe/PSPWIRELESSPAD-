import { applyAnalogSmoothing, processAnalogStick } from '../src/analogProcessor.js';
import { HostControllerState } from '../src/controllerState.js';
import { parseClientMessage } from '../src/protocol.js';

const ITERATIONS = 20_000;

function runBench(name, fn) {
  // Warm up
  for (let i = 0; i < 1000; i++) fn(i);

  const timesUs = new Float64Array(ITERATIONS);
  const startAll = process.hrtime.bigint();
  for (let i = 0; i < ITERATIONS; i++) {
    const t0 = process.hrtime.bigint();
    fn(i);
    timesUs[i] = Number(process.hrtime.bigint() - t0) / 1000;
  }
  const totalMs = Number(process.hrtime.bigint() - startAll) / 1e6;
  const sorted = Array.from(timesUs).sort((a, b) => a - b);
  const avgUs = totalMs * 1000 / ITERATIONS;
  const p95Us = sorted[Math.floor(ITERATIONS * 0.95)];
  const p99Us = sorted[Math.floor(ITERATIONS * 0.99)];
  const opsPerSec = Math.round((ITERATIONS / totalMs) * 1000);

  return {
    name,
    iterations: ITERATIONS,
    totalMs: Number(totalMs.toFixed(2)),
    opsPerSec,
    avgUs: Number(avgUs.toFixed(3)),
    p95Us: Number(p95Us.toFixed(3)),
    p99Us: Number(p99Us.toFixed(3)),
  };
}

const sampleFrames = Array.from({ length: 64 }, (_, i) => {
  const angle = (i / 64) * Math.PI * 2;
  return JSON.stringify({
    type: 'input',
    version: 1,
    seq: i + 1,
    ts: Date.now(),
    mask: i % 4 === 0 ? (1 << 14) | (1 << 8) : 0,
    buttons: i % 4 === 0 ? ['CROSS', 'L'] : [],
    ax: Math.round(Math.cos(angle) * 1000) / 1000,
    ay: Math.round(Math.sin(angle) * 1000) / 1000,
  });
});

const analogCfg = {
  deadzone: 0.08,
  sensitivity: 1.05,
  responseCurve: 'quadratic',
  smoothing: 0.15,
  invertX: false,
  invertY: false,
  updateRateHz: 120,
  calibration: { offsetX: 0, offsetY: 0, maxRadius: 1.0 },
};

let prevAnalog = processAnalogStick(0, 0, analogCfg);
const hostState = new HostControllerState();
hostState.setConnected({ deviceName: 'BenchPhone', clientIp: '127.0.0.1' });

const startMem = process.memoryUsage();
const results = [
  runBench('parseClientMessage (JSON + schema + bitmask)', (i) => {
    parseClientMessage(sampleFrames[i & 63]);
  }),
  runBench('processAnalogStick + EMA smoothing (quadratic)', (i) => {
    const a = (i & 63) * (Math.PI / 32);
    const next = processAnalogStick(Math.cos(a), Math.sin(a), analogCfg);
    prevAnalog = applyAnalogSmoothing(prevAnalog, next, 0.15);
  }),
  runBench('HostControllerState.applyInput (ring buffer)', (i) => {
    hostState.applyInput({
      seq: i + 1,
      mask: i % 8 === 0 ? 1 << 14 : 0,
      buttons: i % 8 === 0 ? ['CROSS'] : [],
      ax: 0.42,
      ay: -0.71,
    });
  }),
];
const endMem = process.memoryUsage();

console.log(
  JSON.stringify(
    {
      measuredAt: new Date().toISOString(),
      nodeVersion: process.version,
      platform: process.platform,
      arch: process.arch,
      source: 'measured',
      benchmarks: results,
      memoryDeltaMb: {
        heapUsed: Number(((endMem.heapUsed - startMem.heapUsed) / (1024 * 1024)).toFixed(2)),
        rss: Number(((endMem.rss - startMem.rss) / (1024 * 1024)).toFixed(2)),
      },
    },
    null,
    2
  )
);
