import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyResponseCurve,
  processAnalogStick,
  sanitizeAnalogSettings,
  toXInputAxis,
} from '../src/analogProcessor.js';
import { BackendManager } from '../src/backendManager.js';
import { renderDashboardHtml } from '../src/dashboardHtml.js';
import {
  PSP_TO_XINPUT_MAP,
  VirtualGamepadBackend,
} from '../src/virtualGamepadBackend.js';

function makeFakeViGEmBackend() {
  const log = [];
  let connected = false;
  return {
    log,
    kind: 'fake-vigem',
    get controllerConnected() {
      return connected;
    },
    getInfo() {
      return {
        kind: 'fake-vigem',
        platform: 'win32',
        windowsVersion: 'Windows 11 (test)',
        windowsSupported: true,
        status: connected ? 'connected' : 'ready',
        bindingAvailable: true,
        driverAvailable: true,
        controllerConnected: connected,
        lastError: null,
        totalUpdates: log.filter((e) => e[0] === 'APPLY').length,
      };
    },
    probe() {
      return this.getInfo();
    },
    async start() {
      connected = true;
      log.push(['START']);
      return true;
    },
    applyControllerState(state) {
      log.push(['APPLY', state.buttons, state.analog.xinputX, state.analog.xinputY]);
      return true;
    },
    resetAll() {
      log.push(['RESET']);
      return true;
    },
    stop() {
      connected = false;
      log.push(['STOP']);
    },
  };
}

function makeFakeKeyboardBridge() {
  const log = [];
  let enabled = false;
  return {
    log,
    getStatus: () => (enabled ? 'ready' : 'disabled'),
    async enable({ gameplayApproved = false } = {}) {
      enabled = true;
      log.push(['KB_ENABLE', gameplayApproved]);
      return { ok: true };
    },
    disable(reason) {
      enabled = false;
      log.push(['KB_DISABLE', reason]);
      return this.toSnapshot();
    },
    emergencyStop() {
      enabled = false;
      log.push(['KB_ESTOP']);
      return this.toSnapshot();
    },
    releaseAll(reason) {
      log.push(['KB_RELEASE', reason]);
    },
    reloadConfig() {
      log.push(['KB_RELOAD']);
    },
    setMode(m) {
      log.push(['KB_MODE', m]);
    },
    applyState(st) {
      log.push(['KB_APPLY', st.buttons]);
      return { injected: enabled };
    },
    dispose() {
      enabled = false;
      log.push(['KB_DISPOSE']);
    },
    toSnapshot() {
      return {
        status: this.getStatus(),
        enabled,
        mappings: [],
        ppssppMappings: [],
        activeAnalogDirs: [],
        heldKeys: [],
        totalKeyDowns: 0,
        totalKeyUps: 0,
      };
    },
  };
}

test('axis normalization, clamping, and XInput int16 conversion', () => {
  assert.equal(toXInputAxis(0), 0);
  assert.equal(toXInputAxis(1), 32767);
  assert.equal(toXInputAxis(-1), -32767);
  assert.equal(toXInputAxis(2.5), 32767);
  assert.equal(toXInputAxis(-9), -32767);

  // Screen-space Y is +down, XInput leftY is +up
  const up = processAnalogStick(0, -1, { deadzone: 0, sensitivity: 1 });
  assert.equal(up.x, 0);
  assert.equal(up.y, -1);
  assert.equal(up.xinputX, 0);
  assert.equal(up.xinputY, 32767);
});

test('radial deadzone rescales smoothly without snap jump', () => {
  const settings = { deadzone: 0.2, sensitivity: 1.0, responseCurve: 'linear' };
  const inside = processAnalogStick(0.12, 0.12, settings); // mag ~0.169 < 0.2
  assert.equal(inside.inDeadzone, true);
  assert.equal(inside.x, 0);
  assert.equal(inside.y, 0);

  const justOutside = processAnalogStick(0.28, 0, settings);
  assert.equal(justOutside.inDeadzone, false);
  assert.ok(justOutside.magnitude > 0.09 && justOutside.magnitude < 0.11);

  const edge = processAnalogStick(1, 0, settings);
  assert.equal(edge.magnitude, 1);
});

test('response curves, axis inversion, sensitivity, and calibration', () => {
  assert.equal(applyResponseCurve(0.5, 'linear'), 0.5);
  assert.equal(applyResponseCurve(0.5, 'quadratic'), 0.25);
  assert.equal(applyResponseCurve(0.5, 'cubic'), 0.125);
  assert.ok(applyResponseCurve(0.5, 'precision') < 0.5);
  assert.ok(applyResponseCurve(0.5, 'aggressive') > 0.5);

  const inverted = processAnalogStick(0.5, -0.5, {
    deadzone: 0,
    invertX: true,
    invertY: true,
  });
  assert.ok(inverted.x < 0);
  assert.ok(inverted.y > 0);

  const calibrated = processAnalogStick(0.1, -0.05, {
    deadzone: 0.02,
    calibration: { offsetX: 0.1, offsetY: -0.05, maxRadius: 1 },
  });
  assert.equal(calibrated.x, 0);
  assert.equal(calibrated.y, 0);

  const sanitized = sanitizeAnalogSettings({ deadzone: 5, updateRateHz: 999, responseCurve: 'unknown' });
  assert.equal(sanitized.deadzone, 0.45);
  assert.equal(sanitized.updateRateHz, 120);
  assert.equal(sanitized.responseCurve, 'linear');
});

test('virtual gamepad button mapping covers all PSP controls', () => {
  assert.equal(PSP_TO_XINPUT_MAP.CROSS, 'A');
  assert.equal(PSP_TO_XINPUT_MAP.CIRCLE, 'B');
  assert.equal(PSP_TO_XINPUT_MAP.SQUARE, 'X');
  assert.equal(PSP_TO_XINPUT_MAP.TRIANGLE, 'Y');
  assert.equal(PSP_TO_XINPUT_MAP.L, 'LEFT_SHOULDER');
  assert.equal(PSP_TO_XINPUT_MAP.R, 'RIGHT_SHOULDER');
  assert.equal(PSP_TO_XINPUT_MAP.START, 'START');
  assert.equal(PSP_TO_XINPUT_MAP.SELECT, 'BACK');
  assert.equal(PSP_TO_XINPUT_MAP.UP, 'DPAD_UP');
  assert.equal(PSP_TO_XINPUT_MAP.DOWN, 'DPAD_DOWN');
  assert.equal(PSP_TO_XINPUT_MAP.LEFT, 'DPAD_LEFT');
  assert.equal(PSP_TO_XINPUT_MAP.RIGHT, 'DPAD_RIGHT');
});

test('VirtualGamepadBackend never simulates creation when OS or driver is missing', async () => {
  const linuxBackend = new VirtualGamepadBackend({ platformOverride: 'linux' });
  assert.equal(linuxBackend.getInfo().status, 'unavailable');
  assert.equal(await linuxBackend.start(), false);

  const noBinding = new VirtualGamepadBackend({
    platformOverride: 'win32',
    moduleLoader: () => { throw new Error('MODULE_NOT_FOUND'); },
  });
  assert.equal(noBinding.getInfo().status, 'binding_missing');
  assert.equal(await noBinding.start(), false);
});

test('BackendManager enforces mutual exclusion, explicit approval, and neutral recovery', async () => {
  const kb = makeFakeKeyboardBridge();
  const vg = makeFakeViGEmBackend();
  const mgr = new BackendManager({ keyboardBridge: kb, virtualGamepad: vg });

  // Explicit approval required
  const unapproved = await mgr.enableVirtualGamepad({ confirmed: false });
  assert.equal(unapproved.ok, false);
  assert.equal(vg.controllerConnected, false);

  // Enable keyboard first
  await mgr.enableKeyboard({ gameplayApproved: true });
  assert.equal(mgr.getActiveBackend(), 'keyboard');
  assert.equal(kb.getStatus(), 'ready');

  // Switch to Virtual Gamepad -> MUST disable keyboard first!
  const vgOk = await mgr.enableVirtualGamepad({ confirmed: true });
  assert.equal(vgOk.ok, true);
  assert.equal(mgr.getActiveBackend(), 'virtual-gamepad');
  assert.equal(kb.getStatus(), 'disabled');
  assert.equal(vg.controllerConnected, true);

  // Apply analog stick + button input
  const res = mgr.applyState({ buttons: ['CROSS', 'L'], ax: 0.75, ay: -0.5 });
  assert.equal(res.injected, true);
  assert.equal(res.backend, 'virtual-gamepad');
  assert.equal(kb.log.some((e) => e[0] === 'KB_APPLY'), false);

  // Disconnect / releaseAll returns axes to exact neutral
  mgr.releaseAll('disconnect');
  assert.equal(mgr.lastProcessedAnalog.x, 0);
  assert.equal(mgr.lastProcessedAnalog.y, 0);
  assert.ok(vg.log.some((e) => e[0] === 'RESET'));

  // Emergency stop halts both and disposes virtual controller
  mgr.emergencyStop();
  assert.equal(mgr.getOverallStatus(), 'emergency_stopped');
  assert.equal(vg.controllerConnected, false);

  // Dashboard HTML includes Stage 5 wizard and visualizer
  const html = renderDashboardHtml({ isLoopback: true, pin: '123456', port: 8765, addresses: [], hostName: 'WIN-PC' });
  for (const label of ['Virtual Gamepad Setup', '360° Analog Diagnostic Visualizer', 'ViGEmBus v1.22.0', 'WinUHid', 'EMERGENCY STOP']) {
    assert.ok(html.includes(label), `Missing label: ${label}`);
  }
});
