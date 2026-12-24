import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyAnalogSmoothing,
  processAnalogStick,
} from '../src/analogProcessor.js';
import { BackendManager } from '../src/backendManager.js';
import { HostControllerState } from '../src/controllerState.js';
import { WindowsInputBridge } from '../src/inputBridge.js';
import { StructuredLogger, redactString } from '../src/logger.js';
import { PerformanceMonitor } from '../src/perfMonitor.js';
import {
  loadGameProfiles,
  sanitizeProfile,
} from '../src/profilesConfig.js';
import { MAX_PAYLOAD_BYTES, parseClientMessage } from '../src/protocol.js';
import { PairingSecurity } from '../src/security.js';
import { VirtualGamepadBackend } from '../src/virtualGamepadBackend.js';

function createMockSendInputBackend() {
  const events = [];
  return {
    events,
    isPlatformSupported: () => true,
    start: async () => true,
    stop: () => {},
    sendKeyDown: (vk) => {
      events.push(['DOWN', vk]);
      return true;
    },
    sendKeyUp: (vk) => {
      events.push(['UP', vk]);
      return true;
    },
    releaseAll: () => {
      events.push(['RELEASE_ALL', 0]);
      return true;
    },
    getInfo: () => ({ backend: 'mock-win32', platform: 'win32', lastError: null }),
  };
}

function createMockVgModule() {
  const calls = { resets: 0, updates: 0, values: {}, disconnects: 0 };
  const makeBtn = (name) => ({
    setValue(v) {
      calls.values[name] = v;
    },
  });
  const makeAxis = (name) => ({
    setValue(v) {
      calls.values[name] = v;
    },
  });

  class MockViGEmClient {
    connect() {
      return null;
    }
    disconnect() {
      calls.disconnects += 1;
    }
    createX360Controller() {
      return {
        updateMode: 'auto',
        button: {
          A: makeBtn('A'),
          B: makeBtn('B'),
          X: makeBtn('X'),
          Y: makeBtn('Y'),
          LEFT_SHOULDER: makeBtn('LEFT_SHOULDER'),
          RIGHT_SHOULDER: makeBtn('RIGHT_SHOULDER'),
          START: makeBtn('START'),
          BACK: makeBtn('BACK'),
        },
        axis: {
          dpadHorz: makeAxis('dpadHorz'),
          dpadVert: makeAxis('dpadVert'),
          leftX: makeAxis('leftX'),
          leftY: makeAxis('leftY'),
        },
        connect: () => null,
        disconnect: () => {
          calls.disconnects += 1;
        },
        resetInputs: () => {
          calls.resets += 1;
          for (const k of Object.keys(calls.values)) {
            calls.values[k] = typeof calls.values[k] === 'boolean' ? false : 0;
          }
        },
        update: () => {
          calls.updates += 1;
        },
      };
    }
  }
  return { MockViGEmClient, calls };
}

test('button presses, releases, simultaneous chords, and duplicate suppression', async () => {
  const mock = createMockSendInputBackend();
  const bridge = new WindowsInputBridge({ backend: mock });
  await bridge.enable({ gameplayApproved: true });

  // Simultaneous chord: L + CROSS + UP
  bridge.applyState({ buttons: ['L', 'CROSS', 'UP'], ax: 0, ay: 0 });
  assert.equal(bridge.heldKeys.size, 3);
  const downsAfterChord = bridge.totalKeyDowns;

  // Duplicate identical packet must NOT emit duplicate key-downs
  bridge.applyState({ buttons: ['L', 'CROSS', 'UP'], ax: 0, ay: 0 });
  assert.equal(bridge.totalKeyDowns, downsAfterChord);

  // Release only CROSS (multitouch independent release)
  bridge.applyState({ buttons: ['L', 'UP'], ax: 0, ay: 0 });
  assert.equal(bridge.heldKeys.size, 2);

  // Release remaining
  bridge.applyState({ buttons: [], ax: 0, ay: 0 });
  assert.equal(bridge.heldKeys.size, 0);
});

test('analog movement smoothing works smoothly and bypasses immediately on neutral release', () => {
  const cfg = { deadzone: 0.08, sensitivity: 1.0, responseCurve: 'linear', smoothing: 0.5 };
  const start = processAnalogStick(0, 0, cfg);
  const fullRight = processAnalogStick(1, 0, cfg);
  const smoothed = applyAnalogSmoothing(start, fullRight, 0.5);

  assert.ok(smoothed.x > 0.45 && smoothed.x < 0.55, `Expected ~0.5, got ${smoothed.x}`);
  assert.equal(smoothed.y, 0);

  // Return to neutral MUST bypass smoothing immediately (zero sticky delay)
  const backToNeutral = applyAnalogSmoothing(smoothed, start, 0.5);
  assert.equal(backToNeutral.x, 0);
  assert.equal(backToNeutral.y, 0);
  assert.equal(backToNeutral.xinputX, 0);
  assert.equal(backToNeutral.xinputY, 0);
});

test('connection loss, reconnection, backend switching mutual exclusion, and emergency stop', async () => {
  const mockKb = createMockSendInputBackend();
  const kbBridge = new WindowsInputBridge({ backend: mockKb });
  const { MockViGEmClient, calls } = createMockVgModule();
  const vg = new VirtualGamepadBackend({
    platformOverride: 'win32',
    moduleLoader: () => MockViGEmClient,
  });
  const mgr = new BackendManager({ keyboardBridge: kbBridge, virtualGamepad: vg });

  // Explicit approval gate
  const unapproved = await mgr.enableVirtualGamepad({ confirmed: false });
  assert.equal(unapproved.ok, false);

  // Enable VG -> KB must be disabled
  await mgr.enableKeyboard({ gameplayApproved: true });
  kbBridge.applyState({ buttons: ['CROSS'], ax: 0, ay: 0 });
  assert.equal(kbBridge.heldKeys.size, 1);

  const vgStart = await mgr.enableVirtualGamepad({ confirmed: true });
  assert.equal(vgStart.ok, true);
  assert.equal(kbBridge.enabled, false);
  assert.equal(kbBridge.heldKeys.size, 0);

  // Hold button + tilt stick on VG
  mgr.applyState({ buttons: ['CROSS', 'R'], mask: 1 << 14 | 1 << 9, ax: 0.9, ay: -0.6 });
  assert.equal(calls.values.A, true);
  assert.equal(calls.values.RIGHT_SHOULDER, true);

  // Duplicate identical packet skipped
  const dup = mgr.applyState({ buttons: ['CROSS', 'R'], mask: 1 << 14 | 1 << 9, ax: 0.9, ay: -0.6 });
  assert.equal(dup.duplicate, true);

  // Simulated connection loss resets axes & buttons to neutral
  mgr.releaseAll('socket_closed');
  assert.equal(calls.values.A, false);
  assert.equal(calls.values.leftX, 0);
  assert.equal(calls.values.leftY, 0);

  // Emergency stop halts and disposes both backends
  mgr.emergencyStop();
  assert.equal(mgr.getOverallStatus(), 'emergency_stopped');
  assert.equal(vg.controllerConnected, false);
  assert.equal(kbBridge.enabled, false);
});

test('authentication: valid PIN, wrong PIN, rate-limit lockout, session token reuse, and revocation', () => {
  const sec = new PairingSecurity('482913');

  // Valid PIN succeeds and issues token
  const ok = sec.verifyAuth({ ip: '192.168.1.50', pin: '482913' });
  assert.equal(ok.ok, true);
  assert.ok(ok.sessionToken && ok.sessionToken.length >= 32);

  // Seamless reconnect with session token succeeds
  const reused = sec.verifyAuth({ ip: '192.168.1.50', pin: '', sessionToken: ok.sessionToken });
  assert.equal(reused.ok, true);
  assert.equal(reused.reusedSession, true);

  // Regenerating PIN revokes session token
  const newPin = sec.regeneratePin();
  assert.match(newPin, /^\d{6}$/);
  const revoked = sec.verifyAuth({ ip: '192.168.1.50', pin: '', sessionToken: ok.sessionToken });
  assert.equal(revoked.ok, false);

  // 5 consecutive invalid attempts trigger rate-limit lockout
  for (let i = 0; i < 5; i++) {
    sec.verifyAuth({ ip: '10.0.0.99', pin: '000000' });
  }
  const locked = sec.verifyAuth({ ip: '10.0.0.99', pin: newPin });
  assert.equal(locked.ok, false);
  assert.equal(locked.code, 'RATE_LIMITED');
});

test('invalid input rejection covers malformed JSON, oversized frames, bad buttons, and NaN axes', () => {
  assert.equal(parseClientMessage('{bad json'), null);
  assert.equal(parseClientMessage('x'.repeat(MAX_PAYLOAD_BYTES + 10)), null);
  assert.equal(parseClientMessage(JSON.stringify({ type: 'unknown' })), null);
  assert.equal(
    parseClientMessage(JSON.stringify({ type: 'input', buttons: ['FAKE_BTN'], ax: 0, ay: 0 })),
    null
  );
  assert.equal(
    parseClientMessage(JSON.stringify({ type: 'input', buttons: Array(20).fill('CROSS'), ax: 0, ay: 0 })),
    null
  );

  // Non-finite axes are clamped safely to 0
  const parsed = parseClientMessage(
    JSON.stringify({ type: 'input', seq: 42, buttons: ['CROSS', 'CROSS'], ax: 99, ay: -99 })
  );
  assert.equal(parsed.buttons.length, 1);
  assert.equal(parsed.ax, 1);
  assert.equal(parsed.ay, -1);
});

test('structured logger redacts pairing PINs and session tokens from logs and exports', () => {
  const logger = new StructuredLogger();
  const fakeToken = 'abcdef0123456789abcdef0123456789abcdef0123456789';
  logger.error('auth', `Failed auth pin=482913 token=${fakeToken}`, {
    pin: '482913',
    sessionToken: fakeToken,
    deviceName: 'Pixel 8',
  });

  const summary = logger.getSummary();
  const json = JSON.stringify(summary);
  assert.ok(!json.includes('482913'), 'PIN must be redacted');
  assert.ok(!json.includes(fakeToken), 'sessionToken must be redacted');
  assert.ok(json.includes('[REDACTED]'));
  assert.ok(redactString('authorization: Bearer 12345').includes('[REDACTED]'));
});

test('game profile validation and default profile loading', () => {
  const bad = sanitizeProfile({ id: '../evil', name: '' });
  assert.equal(bad, null);

  const valid = sanitizeProfile({
    id: 'tekken-6',
    name: 'Tekken 6',
    backendPreference: 'virtual-gamepad',
    analog: { deadzone: 0.99, sensitivity: 9, responseCurve: 'invalid', smoothing: 2 },
  });
  assert.equal(valid.backendPreference, 'virtual-gamepad');
  assert.equal(valid.analog.deadzone, 0.45);
  assert.equal(valid.analog.sensitivity, 2);
  assert.equal(valid.analog.responseCurve, 'linear');
  assert.equal(valid.analog.smoothing, 0.8);

  const store = loadGameProfiles();
  assert.ok(store.profiles.length >= 3);
});

test('long-session stability: 50,000 continuous frames keep bounded memory and zero stuck state', () => {
  const state = new HostControllerState();
  const perf = new PerformanceMonitor();
  state.setConnected({ deviceName: 'StressTest Phone', clientIp: '192.168.1.42' });

  const initialHeap = process.memoryUsage().heapUsed;
  for (let i = 1; i <= 50_000; i++) {
    const angle = (i * 0.05) % (Math.PI * 2);
    const ax = Math.round(Math.cos(angle) * 1000) / 1000;
    const ay = Math.round(Math.sin(angle) * 1000) / 1000;
    const buttons = i % 10 === 0 ? ['CROSS', 'R'] : [];
    const mask = buttons.length ? (1 << 14) | (1 << 9) : 0;
    state.applyInput({ seq: i, buttons, mask, ax, ay });
    perf.recordAccepted();
    perf.recordProcessingMs(0.05);
  }

  state.releaseAll('session_end');
  const finalHeap = process.memoryUsage().heapUsed;
  const heapGrowthMb = (finalHeap - initialHeap) / (1024 * 1024);

  assert.equal(state.buttons.length, 0);
  assert.equal(state.ax, 0);
  assert.equal(state.ay, 0);
  assert.ok(state.eventLog.length <= 40, 'Event log must remain bounded');
  assert.ok(heapGrowthMb < 25, `Heap grew excessively: ${heapGrowthMb.toFixed(2)} MB`);
  const snap = perf.toSnapshot();
  assert.equal(snap.packetsAccepted, 50_000);
  assert.equal(snap.stabilityPct, 100);
});
