function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Renders the self-contained Stage 5 Windows Host Dashboard:
 * - Overview & Backend Selector (Keyboard Fallback vs Virtual Gamepad XInput — mutually exclusive)
 * - Virtual Gamepad Setup Wizard & Analog Calibration
 * - PPSSPP Setup Wizard (covers both Virtual Gamepad XInput & Keyboard Fallback)
 * - Live Diagnostics with 360° Analog Diagnostic Visualizer
 * - Troubleshooting Guide
 */
export function renderDashboardHtml({
  isLoopback,
  pin,
  port,
  addresses,
  hostName,
  appVersion = '1.0.0',
  isDesktopApp = false,
}) {
  const safeHost = escapeHtml(hostName);
  const safeVer = escapeHtml(appVersion);
  const safePin = isLoopback ? escapeHtml(pin) : 'HIDDEN (view on host PC)';

  const addressItems = isLoopback
    ? addresses.length > 0
      ? addresses
          .map(
            (addr) => `
          <div class="addr-row">
            <div>
              <div class="addr-label">${escapeHtml(addr.category)} · ${escapeHtml(addr.name)}</div>
              <div class="addr-val">${escapeHtml(addr.address)}:${port}</div>
            </div>
            <div class="addr-ws">${escapeHtml(addr.wsUrl)}</div>
          </div>`
          )
          .join('')
      : '<div class="muted">No external Wi-Fi or hotspot IPv4 address detected yet. Connect to Wi-Fi or enable your Android hotspot.</div>'
    : '<div class="muted">Network details, pairing PIN, and backend controls are visible only on localhost (this Windows PC).</div>';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>PSP Wireless Pad v${safeVer} — Desktop Host &amp; PPSSPP</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: "Segoe UI", system-ui, -apple-system, sans-serif; background: #0c0e12; color: #e8ecf2; }
    .topbar {
      position: sticky; top: 0; z-index: 20;
      background: rgba(12, 14, 18, 0.94); backdrop-filter: blur(8px);
      border-bottom: 1px solid #202631; padding: 12px 20px;
    }
    .topbar-inner { max-width: 1220px; margin: 0 auto; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
    .wrap { max-width: 1220px; margin: 0 auto; padding: 18px 20px 40px; display: flex; flex-direction: column; gap: 18px; }
    h1 { margin: 0; font-size: 18px; font-weight: 600; }
    h2 { margin: 0 0 12px; font-size: 14px; font-weight: 600; color: #c7d1e2; display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
    h3 { margin: 0 0 8px; font-size: 13px; font-weight: 600; color: #e8ecf2; }
    .meta { color: #8c96aa; font-size: 12px; }
    .tabs { display: flex; flex-wrap: wrap; gap: 6px; border-bottom: 1px solid #202631; padding-bottom: 10px; }
    .tab-btn { background: transparent; color: #8d97ab; border: 1px solid transparent; border-radius: 8px; padding: 8px 13px; font-size: 13px; font-weight: 500; cursor: pointer; }
    .tab-btn:hover { color: #e8ecf2; background: #151922; }
    .tab-btn.active { color: #fff; background: #1c2330; border-color: #303a4d; }
    .panel { display: none; flex-direction: column; gap: 16px; }
    .panel.active { display: flex; }
    .notice { background: #141923; border: 1px solid #2a364a; color: #c5d2e8; padding: 12px 16px; border-radius: 12px; font-size: 13px; line-height: 1.5; }
    .notice.warn { background: #1e1910; border-color: #5c4820; color: #efd08d; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(290px, 1fr)); gap: 16px; }
    .card { background: #13161c; border: 1px solid #242a37; border-radius: 14px; padding: 18px; }
    .pin-box { font-family: ui-monospace, Consolas, monospace; font-size: 28px; letter-spacing: 6px; font-weight: 700; color: #fff; background: #0d1015; border: 1px solid #2e3647; border-radius: 10px; padding: 10px 16px; text-align: center; }
    .pin-sub { font-size: 12px; color: #7f8a9f; margin-top: 8px; }
    .addr-row { padding: 8px 0; border-bottom: 1px solid #1e2430; display: flex; flex-direction: column; gap: 2px; }
    .addr-row:last-child { border-bottom: none; }
    .addr-label { font-size: 12px; color: #8792a7; }
    .addr-val { font-family: ui-monospace, Consolas, monospace; font-size: 14px; font-weight: 600; color: #e8ecf2; }
    .addr-ws { font-family: ui-monospace, Consolas, monospace; font-size: 12px; color: #5fa8ff; }
    .status-line { display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 600; }
    .dot { width: 9px; height: 9px; border-radius: 99px; background: #6b768b; display: inline-block; flex-shrink: 0; }
    .dot.on { background: #2fd4a2; }
    .dot.warn { background: #f0b956; }
    .dot.err { background: #f0636e; }
    .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(115px, 1fr)); gap: 8px; margin-top: 12px; }
    .stat { background: #0e1116; border: 1px solid #202631; border-radius: 10px; padding: 9px 10px; }
    .stat-label { font-size: 11px; color: #7c879b; }
    .stat-val { font-family: ui-monospace, Consolas, monospace; font-size: 15px; font-weight: 600; margin-top: 2px; }
    .controls { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
    button.btn-action { background: #232936; color: #e8ecf2; border: 1px solid #353e50; border-radius: 8px; padding: 8px 13px; font-size: 12px; font-weight: 600; cursor: pointer; }
    button.btn-action:hover { background: #2d3546; }
    button.btn-primary { background: #2e6fd6; border-color: #4683e6; color: #fff; }
    button.btn-primary:hover { background: #3b7be0; }
    button.btn-success { background: #176b54; border-color: #2fd4a2; color: #ecfff9; }
    button.btn-success:hover { background: #1e8266; }
    button.btn-danger { background: #4a1a21; border-color: #d94a5c; color: #ffd4d9; }
    button.btn-danger:hover { background: #63222b; }
    button.btn-active { background: #1e334d; border-color: #5fa8ff; color: #fff; }
    button:disabled { opacity: 0.45; cursor: not-allowed; }
    .backend-switch { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 10px; }
    .backend-card {
      text-align: left; background: #0e1116; border: 1.5px solid #262e3e; border-radius: 11px; padding: 14px; cursor: pointer; color: #c7d1e2;
    }
    .backend-card:hover { border-color: #40516e; }
    .backend-card.selected { border-color: #5fa8ff; background: #152134; color: #fff; }
    .chip { min-width: 52px; padding: 7px 11px; border-radius: 8px; border: 1px solid #2c3445; background: #1a1e27; color: #7e899f; font-family: ui-monospace, Consolas, monospace; font-size: 12px; font-weight: 600; text-align: center; }
    .chip.active { background: #23334c; border-color: #5fa8ff; color: #fff; }
    .btn-group { display: flex; flex-wrap: wrap; gap: 8px; }
    .map-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(185px, 1fr)); gap: 8px; }
    .map-row { display: flex; align-items: center; justify-content: space-between; background: #0e1116; border: 1px solid #202631; border-radius: 8px; padding: 8px 10px; font-size: 12px; }
    .map-row.held { border-color: #2fd4a2; background: #122620; }
    .map-in { font-family: ui-monospace, Consolas, monospace; font-weight: 600; color: #c7d1e2; }
    .map-key { font-family: ui-monospace, Consolas, monospace; color: #5fa8ff; font-size: 11px; }
    .log { font-family: ui-monospace, Consolas, monospace; font-size: 12px; background: #0d1015; border: 1px solid #202631; border-radius: 10px; padding: 12px; max-height: 220px; overflow-y: auto; display: flex; flex-direction: column; gap: 4px; }
    .log-row { color: #b5bfd1; }
    .log-ts { color: #5d677a; margin-right: 8px; }
    .log-reset { color: #f0cf8b; } .log-paired { color: #2fd4a2; } .log-error { color: #f5a3aa; } .log-key { color: #8cc2ff; } .log-bridge { color: #c5a8ff; }
    .muted { color: #7f8a9f; font-size: 12px; line-height: 1.5; }
    .err-box { margin-top: 10px; padding: 9px 11px; border-radius: 8px; background: #261417; border: 1px solid #5f2a30; color: #f5b0b6; font-size: 12px; }
    .warn-box { margin-top: 10px; padding: 9px 11px; border-radius: 8px; background: #1e1910; border: 1px solid #5c4820; color: #efd08d; font-size: 12px; }
    .form-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 14px; }
    .field label { display: block; font-size: 12px; color: #9aa5b8; margin-bottom: 6px; }
    .field input[type="range"] { width: 100%; }
    .field select { width: 100%; background: #0d1015; color: #e8ecf2; border: 1px solid #2e3647; border-radius: 8px; padding: 8px 10px; font-size: 12px; }
    .approval-box { display: flex; align-items: flex-start; gap: 10px; background: #0e1116; border: 1px solid #2d3647; border-radius: 10px; padding: 12px; font-size: 13px; cursor: pointer; }
    .approval-box input { margin-top: 3px; width: 16px; height: 16px; }
    .step-list { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 8px; font-size: 13px; line-height: 1.5; color: #c7d1e2; }
    .checklist { display: grid; grid-template-columns: repeat(auto-fill, minmax(185px, 1fr)); gap: 8px; }
    .chk-item { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 9px 11px; border-radius: 9px; border: 1px solid #232a36; background: #0e1116; font-size: 12px; }
    .chk-item.passed { border-color: #2fd4a2; background: #10241e; color: #d6fff1; }
    table.diag { width: 100%; border-collapse: collapse; font-size: 12px; }
    table.diag th, table.diag td { padding: 8px 10px; border-bottom: 1px solid #1e2430; text-align: left; }
    table.diag th { color: #8c96aa; font-weight: 600; font-size: 11px; }
    .mono { font-family: ui-monospace, Consolas, monospace; }
    .tag-ok { color: #2fd4a2; font-weight: 600; } .tag-warn { color: #f0cf8b; font-weight: 600; } .tag-err { color: #f5a3aa; font-weight: 600; } .tag-muted { color: #7c879b; }
    .psp-svg-wrap { width: 100%; overflow-x: auto; background: #0d1015; border: 1px solid #202631; border-radius: 12px; padding: 14px; display: flex; justify-content: center; }
    .ts-item { padding: 12px 0; border-bottom: 1px solid #1f2530; }
    .ts-item:last-child { border-bottom: none; }
    code { font-family: ui-monospace, Consolas, monospace; font-size: 12px; color: #a7c8ff; }
    pre.cmd { margin: 8px 0 0; padding: 10px 12px; border-radius: 8px; background: #0b0d11; border: 1px solid #222834; font-family: ui-monospace, Consolas, monospace; font-size: 11px; color: #e8ecf2; overflow-x: auto; }
    .wizard-steps { display: grid; grid-template-columns: repeat(auto-fit, minmax(115px, 1fr)); gap: 6px; margin-bottom: 14px; }
    .wiz-pill { font-size: 11px; padding: 7px 9px; border-radius: 8px; border: 1px solid #242c3b; background: #0e1116; color: #7f8a9f; text-align: center; cursor: pointer; }
    .wiz-pill.active { border-color: #5fa8ff; background: #152134; color: #fff; font-weight: 600; }
    .wiz-pill.done { border-color: #2fd4a2; color: #b8f5e1; }
    .wiz-pane { display: none; flex-direction: column; gap: 12px; }
    .wiz-pane.active { display: flex; }
    .check-row { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 9px 11px; border-radius: 9px; border: 1px solid #222938; background: #0e1116; font-size: 12px; }
    .check-row strong { display: block; color: #e8ecf2; margin-bottom: 2px; }
    .about-kv { display: grid; grid-template-columns: 180px 1fr; gap: 8px 14px; font-size: 12px; }
    .about-kv dt { color: #8c96aa; }
    .about-kv dd { margin: 0; color: #e8ecf2; word-break: break-all; }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <div>
        <h1>PSP Wireless Pad <span class="meta mono" style="color:#5fa8ff;font-weight:600;">v${safeVer}</span></h1>
        <div class="meta">${safeHost} · Port ${port} · Active Backend: <strong id="top-backend">keyboard</strong>${isDesktopApp ? ' · Desktop App' : ''}</div>
      </div>
      <div style="display:flex; align-items:center; gap:14px; flex-wrap:wrap;">
        <div class="status-line" style="font-size:12px;">
          <span class="dot" id="top-conn-dot"></span>
          <span id="top-conn-text">No Phone</span>
          <span class="meta mono" id="top-latency">—</span>
        </div>
        ${isLoopback ? '<button class="btn-action btn-danger" id="btn-estop-top" type="button">EMERGENCY STOP</button>' : ''}
      </div>
    </div>
  </header>

  <div class="wrap">
    <nav class="tabs" role="tablist">
      <button class="tab-btn active" data-tab="overview" type="button">Overview &amp; Backend</button>
      <button class="tab-btn" data-tab="setup" type="button">Setup Wizard</button>
      <button class="tab-btn" data-tab="gamepad" type="button">Virtual Gamepad Setup</button>
      <button class="tab-btn" data-tab="wizard" type="button">PPSSPP Setup Wizard</button>
      <button class="tab-btn" data-tab="diagnostics" type="button">Analog &amp; Diagnostics</button>
      <button class="tab-btn" data-tab="performance" type="button">Performance &amp; Profiles</button>
      <button class="tab-btn" data-tab="troubleshoot" type="button">Troubleshooting</button>
      <button class="tab-btn" data-tab="about" type="button">About &amp; System</button>
    </nav>

    <!-- TAB 1: OVERVIEW & BACKEND SELECTION -->
    <section class="panel active" id="panel-overview">
      <div class="card">
        <h2>
          <span>Input Backend Selection</span>
          <span class="meta">Mutual exclusion enforced — only ONE backend runs at a time</span>
        </h2>
        <div class="backend-switch">
          <button type="button" class="backend-card selected" id="sel-keyboard"${isLoopback ? '' : ' disabled'}>
            <div class="status-line"><span class="dot" id="kb-mode-dot"></span><span>Keyboard Mode (SendInput Fallback)</span></div>
            <div class="muted" style="margin-top:6px;">No driver install needed. Sends Windows scan-code keys from <code>config/key-mappings.json</code>. Digital fallback for analog stick.</div>
          </button>
          <button type="button" class="backend-card" id="sel-gamepad"${isLoopback ? '' : ' disabled'}>
            <div class="status-line"><span class="dot" id="vg-mode-dot"></span><span>Virtual Gamepad Mode (True Analog XInput)</span></div>
            <div class="muted" style="margin-top:6px;">Genuine 360° analog left stick &amp; XInput Xbox 360 buttons via optional <code>vigemclient</code> + ViGEmBus v1.22.0.</div>
          </button>
        </div>
        <div id="global-bridge-error"></div>
      </div>

      <div class="card">
        <h2>
          <span id="active-ctrl-title">Keyboard Bridge Control</span>
          <span class="meta" id="bridge-backend">Checking platform...</span>
        </h2>
        <div class="status-line">
          <span class="dot" id="bridge-dot"></span>
          <span id="bridge-status-text">Disabled</span>
        </div>
        <div class="muted" id="bridge-sub" style="margin-top:4px;">Output starts disabled by default for safety.</div>
        <div id="bridge-warnings"></div>

        <div class="stats" style="max-width: 640px;">
          <div class="stat"><div class="stat-label">Active Backend</div><div class="stat-val" id="stat-backend">keyboard</div></div>
          <div class="stat"><div class="stat-label">Key Downs</div><div class="stat-val" id="stat-downs">0</div></div>
          <div class="stat"><div class="stat-label">Key Ups</div><div class="stat-val" id="stat-ups">0</div></div>
          <div class="stat"><div class="stat-label">VG Updates</div><div class="stat-val" id="stat-vg-updates">0</div></div>
        </div>

        ${isLoopback ? `
        <div class="controls">
          <button class="btn-action btn-primary" id="btn-enable" type="button">Enable Keyboard Injection</button>
          <button class="btn-action" id="btn-disable" type="button">Disable Output</button>
          <button class="btn-action btn-danger" id="btn-estop" type="button">EMERGENCY STOP</button>
          <button class="btn-action" id="btn-release" type="button">Release All / Reset Neutral</button>
          <button class="btn-action" id="btn-reload" type="button">Reload key-mappings.json</button>
        </div>
        <div class="controls" style="margin-top:10px;">
          <button class="btn-action" id="btn-mode-gamepad" type="button">Keyboard: Gamepad Preset</button>
          <button class="btn-action" id="btn-mode-test" type="button">Keyboard: Test Mode (Notepad)</button>
        </div>
        ` : '<div class="muted" style="margin-top:10px;">Controls are restricted to localhost (this Windows PC).</div>'}
      </div>

      <div class="grid">
        <div class="card">
          <h2>Pairing PIN</h2>
          <div class="pin-box" id="pin-value">${safePin}</div>
          <div class="pin-sub">Enter this 6-digit PIN on your Android phone to authorize control.</div>
          ${isLoopback ? '<div class="controls"><button class="btn-action" id="regen-btn" type="button">Regenerate PIN & Disconnect</button></div>' : ''}
        </div>
        <div class="card">
          <h2>Local Network Addresses</h2>
          ${addressItems}
        </div>
        <div class="card">
          <h2>Controller Connection</h2>
          <div class="status-line">
            <span class="dot" id="conn-dot"></span>
            <span id="conn-text">Waiting for Android controller</span>
          </div>
          <div class="muted" id="conn-sub" style="margin-top:4px;">No paired device</div>
          <div class="stats">
            <div class="stat"><div class="stat-label">Latency</div><div class="stat-val" id="stat-latency">—</div></div>
            <div class="stat"><div class="stat-label">Packets/sec</div><div class="stat-val" id="stat-pps">0</div></div>
            <div class="stat"><div class="stat-label">Last Seq</div><div class="stat-val" id="stat-seq">0</div></div>
          </div>
        </div>
      </div>

      <div class="card">
        <h2>Live Active Inputs</h2>
        <div class="btn-group" id="btn-grid"></div>
        <div class="meta mono" style="margin-top:10px;">
          Processed Analog: X <strong id="ax-val">+0.000</strong> · Y <strong id="ay-val">+0.000</strong> · Magnitude <strong id="amag-val">0%</strong> · Fallback <strong id="analog-dirs">None</strong>
        </div>
      </div>

      <div class="card">
        <h2><span>Current Keyboard Fallback Mappings</span><span class="meta" id="mapping-mode-label">Mode: Gamepad</span></h2>
        <div class="map-grid" id="map-grid"></div>
      </div>

      <div class="card">
        <h2>Input &amp; Safety Event Log</h2>
        <div class="log" id="event-log"><div class="muted">Waiting for controller packets or backend events...</div></div>
      </div>
    </section>

    <!-- TAB 2: VIRTUAL GAMEPAD SETUP WIZARD & ANALOG TUNING -->
    <section class="panel" id="panel-gamepad">
      <div class="notice warn">
        <strong>Driver Maintenance &amp; License Disclosure:</strong>
        The original <strong>ViGEmBus</strong> kernel driver was <strong>archived/retired on Nov 2, 2023</strong>. Its final Microsoft-signed release (<strong>v1.22.0</strong>) still works on Windows 10/11 (64-bit) with <code>vigemclient</code> (MIT License), though it receives no future security or feature updates.
        This host tracks <strong>WinUHid</strong> (MIT License, native Windows VHF) as the modern long-term successor once a Node.js binding is available. <strong>This app never installs kernel drivers automatically and never disables Windows security features.</strong>
      </div>

      <div class="card">
        <h2>
          <span>Virtual Gamepad Driver &amp; Controller Probe</span>
          ${isLoopback ? '<button class="btn-action" id="btn-vg-probe" type="button">Re-check Driver</button>' : ''}
        </h2>
        <div class="stats" style="margin-top:0;">
          <div class="stat"><div class="stat-label">Windows Version</div><div class="stat-val" style="font-size:12px;" id="vg-os">—</div></div>
          <div class="stat"><div class="stat-label">vigemclient Binding</div><div class="stat-val" style="font-size:13px;" id="vg-binding">—</div></div>
          <div class="stat"><div class="stat-label">ViGEmBus Driver</div><div class="stat-val" style="font-size:13px;" id="vg-driver">—</div></div>
          <div class="stat"><div class="stat-label">Virtual Controller</div><div class="stat-val" style="font-size:13px;" id="vg-ctrl">—</div></div>
        </div>
        <div id="vg-error-box"></div>
      </div>

      <div class="card">
        <h2>Manual Installation Requirements (Windows 10/11 64-bit)</h2>
        <ol class="step-list">
          <li>Install the final Microsoft-signed <strong>ViGEmBus v1.22.0</strong> driver manually from the official archived GitHub release: <code>https://github.com/nefarius/ViGEmBus/releases/tag/v1.22.0</code></li>
          <li>Install <strong>Visual Studio Build Tools</strong> (workload: <em>Desktop development with C++</em>) if needed to compile the optional native Node.js addon.</li>
          <li>Inside <code>desktop-host</code>, run: <code>npm install vigemclient</code> (MIT License).</li>
          <li>Click <strong>Re-check Driver</strong> above to verify real driver detection. Until both binding and driver respond, Virtual Gamepad Mode refuses to simulate creation.</li>
        </ol>
        <p class="muted" style="margin-top:10px;">Tip: If you prefer zero native driver installs, stay on <strong>Keyboard Mode (SendInput Fallback)</strong> — it works immediately on Windows 10/11 with built-in PowerShell.</p>
      </div>

      <div class="card">
        <h2>Enable Virtual Gamepad Mode (Explicit Approval Required)</h2>
        <p class="muted" style="margin-top:0;">Enabling Virtual Gamepad Mode automatically disables Keyboard Mode so both backends never run simultaneously.</p>
        ${isLoopback ? `
        <label class="approval-box" for="chk-vg-approve">
          <input type="checkbox" id="chk-vg-approve" />
          <span>I confirm ViGEmBus v1.22.0 was installed manually by me and approve creating a virtual Xbox 360 (XInput) controller on this Windows PC.</span>
        </label>
        <div class="controls">
          <button class="btn-action btn-success" id="btn-vg-enable" type="button" disabled>Enable Virtual Gamepad Mode</button>
          <button class="btn-action" id="btn-vg-disable" type="button">Disable &amp; Dispose Controller</button>
        </div>
        <div id="vg-action-msg"></div>
        ` : '<div class="muted">Virtual gamepad controls are restricted to localhost.</div>'}
      </div>

      <div class="card">
        <h2>Analog Stick Configuration &amp; Calibration (<code>config/analog-settings.json</code>)</h2>
        <div class="form-grid">
          <div class="field">
            <label for="an-deadzone">Radial Deadzone: <span class="mono" id="an-dz-lbl">8%</span></label>
            <input id="an-deadzone" type="range" min="0" max="0.45" step="0.01" value="0.08" />
          </div>
          <div class="field">
            <label for="an-sens">Sensitivity: <span class="mono" id="an-sens-lbl">1.00×</span></label>
            <input id="an-sens" type="range" min="0.5" max="2.0" step="0.05" value="1.0" />
          </div>
          <div class="field">
            <label for="an-curve">Response Curve</label>
            <select id="an-curve">
              <option value="linear">Linear (1:1)</option>
              <option value="quadratic">Quadratic (smooth low end)</option>
              <option value="cubic">Cubic (ultra fine center)</option>
              <option value="precision">Precision (x^1.65)</option>
              <option value="aggressive">Aggressive (x^0.65)</option>
            </select>
          </div>
          <div class="field">
            <label for="an-rate">Input Update Rate</label>
            <select id="an-rate">
              <option value="30">30 Hz</option>
              <option value="60">60 Hz</option>
              <option value="120">120 Hz (recommended)</option>
              <option value="250">250 Hz</option>
            </select>
          </div>
          <div class="field">
            <label for="an-smooth">Analog Smoothing: <span class="mono" id="an-smooth-lbl">0%</span></label>
            <input id="an-smooth" type="range" min="0" max="0.8" step="0.05" value="0" />
          </div>
        </div>
        <div class="controls" style="margin-top:14px;">
          <label class="meta" style="display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" id="an-inv-x" /> Invert X Axis</label>
          <label class="meta" style="display:flex;align-items:center;gap:6px;cursor:pointer;margin-left:10px;"><input type="checkbox" id="an-inv-y" /> Invert Y Axis</label>
        </div>
        ${isLoopback ? `
        <div class="controls">
          <button class="btn-action btn-primary" id="btn-an-save" type="button">Save Analog Settings</button>
          <button class="btn-action" id="btn-an-cal" type="button">Calibrate Current Position as Center</button>
          <button class="btn-action" id="btn-an-reset-cal" type="button">Reset Calibration</button>
        </div>
        ` : ''}
        <div class="muted mono" id="an-cal-info" style="margin-top:8px;">Calibration offset: (0.000, 0.000)</div>
        <div id="an-action-msg"></div>
      </div>
    </section>

    <!-- TAB 3: PPSSPP SETUP WIZARD -->
    <section class="panel" id="panel-wizard">
      <div class="notice">
        <strong>Two Ways to Map PPSSPP:</strong> Use <strong>Virtual Gamepad Mode (XInput)</strong> for genuine 360-degree analog steering, or <strong>Keyboard Mode</strong> (reads <code>config/key-mappings.json</code> as single source of truth). This tool never edits PPSSPP configuration files automatically.
      </div>

      <div class="grid">
        <div class="card">
          <h2>Option A: Map Virtual Gamepad (Recommended for Analog)</h2>
          <ol class="step-list">
            <li>Finish setup in the <strong>Virtual Gamepad Setup</strong> tab and confirm <strong>Virtual Controller: connected</strong>.</li>
            <li>Open <strong>PPSSPP</strong> → <strong>Settings</strong> → <strong>Controls</strong> → <strong>Control mapping</strong>.</li>
            <li>PPSSPP detects Xbox 360 XInput devices natively (often auto-mapped). Verify each control:
              <code>Cross→A</code>, <code>Circle→B</code>, <code>Square→X</code>, <code>Triangle→Y</code>, <code>L→LB</code>, <code>R→RB</code>, <code>Start→Start</code>, <code>Select→Back</code>, <code>D-Pad→DPad</code>, and <code>Analog Stick→Left Stick (XInput)</code>.
            </li>
            <li>Set PPSSPP's internal analog deadzone to <code>0.00–0.05</code> so the host's configurable deadzone &amp; response curve handle precision cleanly.</li>
          </ol>
        </div>

        <div class="card">
          <h2>Option B: Map Keyboard Fallback (No Driver Needed)</h2>
          <ol class="step-list">
            <li>Select <strong>Keyboard Mode</strong> on Overview and open PPSSPP → <strong>Settings</strong> → <strong>Controls</strong> → <strong>Control mapping</strong>.</li>
            <li>Click <strong>+</strong> next to each button and press the key shown in the diagram &amp; table below (from <code>config/key-mappings.json</code>).</li>
            <li>For analog stick directions, bind <strong>An.Up/Down/Left/Right</strong> to the configured fallback keys.</li>
            <li>Click <strong>Start Gameplay Mode</strong> after completing the checklist below.</li>
          </ol>
          ${isLoopback ? `
          <label class="approval-box" for="chk-gameplay-approve" style="margin-top:12px;">
            <input type="checkbox" id="chk-gameplay-approve" />
            <span>I confirm PPSSPP is mapped and explicitly approve enabling Keyboard Mode injection.</span>
          </label>
          <div class="controls">
            <button class="btn-action btn-success" id="btn-gameplay-start" type="button" disabled>Start Keyboard Gameplay Mode</button>
          </div>
          <div id="gameplay-msg"></div>
          ` : ''}
        </div>
      </div>

      <div class="card">
        <h2><span>Visual PSP Controller Diagram</span><span class="meta">Synced from <code>key-mappings.json</code></span></h2>
        <div class="psp-svg-wrap">
          <svg id="psp-diagram" viewBox="0 0 820 340" width="760" height="315" role="img" aria-label="PSP controller diagram showing assigned keyboard keys">
            <rect id="svg-L" x="58" y="24" width="150" height="34" rx="14" fill="#181d27" stroke="#364054" stroke-width="2"/>
            <text x="133" y="46" text-anchor="middle" fill="#b8c2d4" font-size="13" font-weight="600" id="lbl-L">L: Q</text>
            <rect id="svg-R" x="612" y="24" width="150" height="34" rx="14" fill="#181d27" stroke="#364054" stroke-width="2"/>
            <text x="687" y="46" text-anchor="middle" fill="#b8c2d4" font-size="13" font-weight="600" id="lbl-R">R: E</text>
            <rect x="28" y="60" width="764" height="252" rx="116" fill="#141820" stroke="#2c3547" stroke-width="2.5"/>
            <rect x="255" y="92" width="310" height="174" rx="12" fill="#0b0d12" stroke="#262e3e" stroke-width="2"/>
            <text x="410" y="170" text-anchor="middle" fill="#5e697f" font-size="13" font-weight="600">PPSSPP Display Window</text>
            <text x="410" y="192" text-anchor="middle" fill="#465064" font-size="11">Keyboard fallback + XInput ready</text>
            <circle cx="144" cy="148" r="64" fill="#0f131a" stroke="#242c3b" stroke-width="1.5"/>
            <rect id="svg-UP" x="122" y="94" width="44" height="34" rx="6" fill="#1c222e" stroke="#384359" stroke-width="1.5"/>
            <text x="144" y="115" text-anchor="middle" fill="#dce3ef" font-size="10" font-weight="600" id="lbl-UP">Up</text>
            <rect id="svg-DOWN" x="122" y="168" width="44" height="34" rx="6" fill="#1c222e" stroke="#384359" stroke-width="1.5"/>
            <text x="144" y="189" text-anchor="middle" fill="#dce3ef" font-size="10" font-weight="600" id="lbl-DOWN">Down</text>
            <rect id="svg-LEFT" x="88" y="131" width="42" height="34" rx="6" fill="#1c222e" stroke="#384359" stroke-width="1.5"/>
            <text x="109" y="152" text-anchor="middle" fill="#dce3ef" font-size="10" font-weight="600" id="lbl-LEFT">Left</text>
            <rect id="svg-RIGHT" x="158" y="131" width="42" height="34" rx="6" fill="#1c222e" stroke="#384359" stroke-width="1.5"/>
            <text x="179" y="152" text-anchor="middle" fill="#dce3ef" font-size="10" font-weight="600" id="lbl-RIGHT">Right</text>
            <circle cx="144" cy="258" r="34" fill="#0f131a" stroke="#2c3547" stroke-width="1.5"/>
            <circle id="svg-analog-nub" cx="144" cy="258" r="14" fill="#232a38" stroke="#4a5873" stroke-width="1.5"/>
            <text x="144" y="219" text-anchor="middle" fill="#8e9bb2" font-size="10" font-weight="600" id="lbl-ANALOG_UP">W</text>
            <text x="144" y="305" text-anchor="middle" fill="#8e9bb2" font-size="10" font-weight="600" id="lbl-ANALOG_DOWN">S</text>
            <text x="98" y="262" text-anchor="middle" fill="#8e9bb2" font-size="10" font-weight="600" id="lbl-ANALOG_LEFT">A</text>
            <text x="190" y="262" text-anchor="middle" fill="#8e9bb2" font-size="10" font-weight="600" id="lbl-ANALOG_RIGHT">D</text>
            <circle cx="676" cy="172" r="76" fill="#0f131a" stroke="#242c3b" stroke-width="1.5"/>
            <circle id="svg-TRIANGLE" cx="676" cy="122" r="22" fill="#1c222e" stroke="#2fd4a2" stroke-width="2"/>
            <text x="676" y="126" text-anchor="middle" fill="#e8ecf2" font-size="11" font-weight="700" id="lbl-TRIANGLE">I</text>
            <circle id="svg-CIRCLE" cx="726" cy="172" r="22" fill="#1c222e" stroke="#f0636e" stroke-width="2"/>
            <text x="726" y="176" text-anchor="middle" fill="#e8ecf2" font-size="11" font-weight="700" id="lbl-CIRCLE">L</text>
            <circle id="svg-CROSS" cx="676" cy="222" r="22" fill="#1c222e" stroke="#5fa8ff" stroke-width="2"/>
            <text x="676" y="226" text-anchor="middle" fill="#e8ecf2" font-size="11" font-weight="700" id="lbl-CROSS">K</text>
            <circle id="svg-SQUARE" cx="626" cy="172" r="22" fill="#1c222e" stroke="#d47ee8" stroke-width="2"/>
            <text x="626" y="176" text-anchor="middle" fill="#e8ecf2" font-size="11" font-weight="700" id="lbl-SQUARE">J</text>
            <rect id="svg-SELECT" x="310" y="278" width="88" height="24" rx="12" fill="#1c222e" stroke="#384359" stroke-width="1.5"/>
            <text x="354" y="294" text-anchor="middle" fill="#dce3ef" font-size="10" font-weight="600" id="lbl-SELECT">SELECT: Space</text>
            <rect id="svg-START" x="422" y="278" width="88" height="24" rx="12" fill="#1c222e" stroke="#384359" stroke-width="1.5"/>
            <text x="466" y="294" text-anchor="middle" fill="#dce3ef" font-size="10" font-weight="600" id="lbl-START">START: Enter</text>
          </svg>
        </div>
      </div>

      <div class="card">
        <h2><span>Guided Button Testing Checklist</span><span class="controls" style="margin-top:0;"><span class="meta mono" id="checklist-progress">0 / 16</span><button class="btn-action" id="btn-reset-checklist" type="button">Reset</button></span></h2>
        <div class="checklist" id="checklist-grid"></div>
      </div>
    </section>

    <!-- TAB 4: LIVE ANALOG DIAGNOSTIC VISUALIZER -->
    <section class="panel" id="panel-diagnostics">
      <div class="grid" style="grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));">
        <div class="card" style="display:flex; flex-direction:column; align-items:center;">
          <h2 style="width:100%;"><span>360° Analog Diagnostic Visualizer</span><span class="meta mono" id="viz-curve-lbl">linear</span></h2>
          <svg viewBox="0 0 260 260" width="248" height="248" role="img" aria-label="Analog stick 360 degree visualizer">
            <circle cx="130" cy="130" r="110" fill="#0d1015" stroke="#2c3547" stroke-width="2"/>
            <line x1="20" y1="130" x2="240" y2="130" stroke="#1f2530" stroke-width="1"/>
            <line x1="130" y1="20" x2="130" y2="240" stroke="#1f2530" stroke-width="1"/>
            <circle id="viz-dz-ring" cx="130" cy="130" r="9" fill="rgba(240,185,86,0.08)" stroke="#f0b956" stroke-width="1.2" stroke-dasharray="3 3"/>
            <line id="viz-vec" x1="130" y1="130" x2="130" y2="130" stroke="#5fa8ff" stroke-width="2.5" stroke-linecap="round"/>
            <circle id="viz-raw-dot" cx="130" cy="130" r="5" fill="#7c879b" opacity="0.7"/>
            <circle id="viz-out-dot" cx="130" cy="130" r="8" fill="#5fa8ff" stroke="#ffffff" stroke-width="1.5"/>
          </svg>
          <div class="meta" style="margin-top:8px;">Gray dot: raw phone input · Blue dot: processed output · Dashed ring: deadzone</div>
        </div>

        <div class="card">
          <h2>Processed Axis &amp; XInput Metrics</h2>
          <div class="stats" style="margin-top:0;">
            <div class="stat"><div class="stat-label">Processed X</div><div class="stat-val" id="viz-x">+0.000</div></div>
            <div class="stat"><div class="stat-label">Processed Y</div><div class="stat-val" id="viz-y">+0.000</div></div>
            <div class="stat"><div class="stat-label">Magnitude</div><div class="stat-val" id="viz-mag">0%</div></div>
            <div class="stat"><div class="stat-label">Angle</div><div class="stat-val" id="viz-angle">0°</div></div>
            <div class="stat"><div class="stat-label">XInput leftX</div><div class="stat-val" id="viz-xi-x">0</div></div>
            <div class="stat"><div class="stat-label">XInput leftY</div><div class="stat-val" id="viz-xi-y">0</div></div>
            <div class="stat"><div class="stat-label">Deadzone</div><div class="stat-val" id="viz-dz">8%</div></div>
            <div class="stat"><div class="stat-label">Latency</div><div class="stat-val" id="diag-latency">—</div></div>
          </div>
          <div class="muted mono" id="diag-phone-input" style="margin-top:12px;">Active Buttons: None</div>
          <div class="muted mono" id="diag-held-list" style="margin-top:6px;">Held Windows Keys: None</div>
          <div class="muted mono" id="diag-dispatch-detail" style="margin-top:6px;">Bridge Dispatch: idle</div>
        </div>
      </div>

      <div class="card">
        <h2>Keyboard Fallback Dispatch Matrix</h2>
        <div style="overflow-x:auto;">
          <table class="diag" id="diag-table">
            <thead><tr><th>PSP Input</th><th>Phone Input</th><th>Expected Windows Key</th><th>Dispatch Status</th><th>Last Time</th></tr></thead>
            <tbody></tbody>
          </table>
        </div>
      </div>
    </section>

    <!-- TAB 5: STAGE 6 PERFORMANCE & GAME PROFILES -->
    <section class="panel" id="panel-performance">
      <div class="card">
        <h2>
          <span>Host Performance Telemetry</span>
          ${isLoopback ? '<a class="btn-action btn-primary" href="/api/diagnostics/export" download="psp-pad-host-diagnostics.json" style="text-decoration:none;">Export Diagnostic Report (JSON)</a>' : ''}
        </h2>
        <div class="muted" style="margin-bottom:10px;">
          Values labeled <strong>[Measured]</strong> come directly from Node.js timers and process counters. No pairing PINs or session tokens are ever included in exported reports.
        </div>
        <div class="stats" style="margin-top:0;">
          <div class="stat"><div class="stat-label">Network RTT [Measured]</div><div class="stat-val" id="perf-rtt">—</div></div>
          <div class="stat"><div class="stat-label">Avg / Peak RTT [Measured]</div><div class="stat-val" style="font-size:12px;" id="perf-rtt-ap">—</div></div>
          <div class="stat"><div class="stat-label">Input Processing [Measured]</div><div class="stat-val" style="font-size:12px;" id="perf-proc">—</div></div>
          <div class="stat"><div class="stat-label">Input Dispatch [Measured]</div><div class="stat-val" style="font-size:12px;" id="perf-disp">—</div></div>
          <div class="stat"><div class="stat-label">Stability <span id="perf-stab-src">[Estimate]</span></div><div class="stat-val" id="perf-stab">100%</div></div>
          <div class="stat"><div class="stat-label">Accepted Packets</div><div class="stat-val" id="perf-acc">0</div></div>
          <div class="stat"><div class="stat-label">Rejected / Stale</div><div class="stat-val" id="perf-drop">0 / 0</div></div>
          <div class="stat"><div class="stat-label">Duplicates Skipped</div><div class="stat-val" id="perf-dup">0</div></div>
          <div class="stat"><div class="stat-label">Process CPU [Measured]</div><div class="stat-val" id="perf-cpu">0%</div></div>
          <div class="stat"><div class="stat-label">Heap / RSS [Measured]</div><div class="stat-val" style="font-size:12px;" id="perf-mem">—</div></div>
          <div class="stat"><div class="stat-label">Reconnects / Drops</div><div class="stat-val" id="perf-recon">0 / 0</div></div>
          <div class="stat"><div class="stat-label">Uptime [Measured]</div><div class="stat-val" id="perf-uptime">0s</div></div>
        </div>
      </div>

      <div class="card">
        <h2>
          <span>PSP Game Profiles (<code>config/game-profiles.json</code>)</span>
          ${isLoopback ? '<button class="btn-action" id="btn-prof-reload" type="button">Refresh Profiles</button>' : ''}
        </h2>
        <div class="muted" style="margin-bottom:10px;">Apply a saved profile to update analog settings (deadzone, sensitivity, response curve, smoothing, update rate) and preferred backend atomically.</div>
        <div id="profiles-list" class="map-grid"></div>
        <div id="profiles-msg"></div>
      </div>
    </section>

    <!-- TAB: FIRST-LAUNCH 8-STEP SETUP WIZARD -->
    <section class="panel" id="panel-setup">
      <div class="card">
        <h2>
          <span>First-Launch Setup Wizard</span>
          <span class="meta mono" id="wiz-step-counter">Step 1 / 8</span>
        </h2>
        <div class="wizard-steps" id="wiz-nav">
          <button type="button" class="wiz-pill active" data-step="1">1. Welcome</button>
          <button type="button" class="wiz-pill" data-step="2">2. System</button>
          <button type="button" class="wiz-pill" data-step="3">3. Mode</button>
          <button type="button" class="wiz-pill" data-step="4">4. Driver</button>
          <button type="button" class="wiz-pill" data-step="5">5. Connect</button>
          <button type="button" class="wiz-pill" data-step="6">6. Test</button>
          <button type="button" class="wiz-pill" data-step="7">7. PPSSPP</button>
          <button type="button" class="wiz-pill" data-step="8">8. Finish</button>
        </div>

        <div class="wiz-pane active" id="wiz-pane-1">
          <h3>Welcome to PSP Wireless Pad v${safeVer}</h3>
          <div class="muted">This guided 8-step setup gets your Android phone paired and ready for PPSSPP on Windows 10/11 — with no terminal commands or separate Node.js install required.</div>
          <div class="notice"><strong>Safety Defaults:</strong> Input injection starts <strong>disabled</strong> until you explicitly approve it. Dashboard controls stay restricted to localhost, and the Emergency Stop button stays pinned at the top.</div>
        </div>

        <div class="wiz-pane" id="wiz-pane-2">
          <h3>Check System Requirements</h3>
          <div class="muted">Verifying operating system, architecture, network addresses, native Windows helper files, and user-data folder.</div>
          <div id="wiz-sys-checks" style="display:flex;flex-direction:column;gap:8px;"></div>
          ${isLoopback ? '<div><button class="btn-action" id="btn-wiz-recheck" type="button">Re-run System Check</button></div>' : ''}
        </div>

        <div class="wiz-pane" id="wiz-pane-3">
          <h3>Select Input Mode</h3>
          <div class="muted">Only one backend can run at a time (strict mutual exclusion enforced). You can change this later from Overview.</div>
          <div class="backend-switch">
            <button type="button" class="backend-card selected" id="wiz-pick-kb"${isLoopback ? '' : ' disabled'}>
              <div class="status-line"><span>Keyboard Mode (Recommended Start)</span></div>
              <div class="muted" style="margin-top:6px;">Works immediately on Windows 10/11 via native <code>SendInput</code>. No driver install needed.</div>
            </button>
            <button type="button" class="backend-card" id="wiz-pick-vg"${isLoopback ? '' : ' disabled'}>
              <div class="status-line"><span>Virtual Gamepad Mode (True Analog XInput)</span></div>
              <div class="muted" style="margin-top:6px;">Full 360° analog steering via manually installed ViGEmBus v1.22.0 + optional <code>vigemclient</code>.</div>
            </button>
          </div>
          <div id="wiz-mode-msg"></div>
        </div>

        <div class="wiz-pane" id="wiz-pane-4">
          <h3>Check Driver Availability</h3>
          <div id="wiz-driver-status" class="notice">Checking Virtual Gamepad driver availability...</div>
          <div class="muted">This application <strong>never silently installs kernel drivers</strong> and <strong>never disables Windows security protections</strong>. If ViGEmBus v1.22.0 is missing, you can install it manually from the official release page or stay on Keyboard Mode.</div>
          <div class="controls">
            <button class="btn-action" id="btn-wiz-open-vigem" type="button">Open Official ViGEmBus v1.22.0 Page</button>
            ${isLoopback ? '<button class="btn-action" id="btn-wiz-probe-driver" type="button">Re-check Driver</button>' : ''}
            ${isLoopback ? '<button class="btn-action btn-primary" id="btn-wiz-fallback-kb" type="button">Use Keyboard Mode Fallback</button>' : ''}
          </div>
        </div>

        <div class="wiz-pane" id="wiz-pane-5">
          <h3>Connect Your Android Phone</h3>
          <div class="muted">Make sure your phone and PC share the same home Wi-Fi or Android Mobile Hotspot, then enter these values in the PSP Wireless Pad mobile controller:</div>
          <div class="grid">
            <div class="stat"><div class="stat-label">Pairing PIN</div><div class="stat-val" id="wiz-pin">${safePin}</div></div>
            <div class="stat"><div class="stat-label">Port</div><div class="stat-val">${port}</div></div>
            <div class="stat"><div class="stat-label">Connection Status</div><div class="stat-val" id="wiz-conn-status">Waiting...</div></div>
          </div>
          <div class="card" style="padding:12px;">${addressItems}</div>
          <div class="muted">If Windows Firewall blocks the connection, allow TCP port <code>${port}</code> on <strong>Private networks only</strong> (copyable command in About &amp; System).</div>
        </div>

        <div class="wiz-pane" id="wiz-pane-6">
          <h3>Test Controller Input</h3>
          <div class="muted">Press any button or move the analog stick on your phone to confirm real-time packets arrive cleanly.</div>
          <div class="grid">
            <div class="stat"><div class="stat-label">Active Buttons</div><div class="stat-val" style="font-size:12px;" id="wiz-test-btns">None</div></div>
            <div class="stat"><div class="stat-label">Analog Position</div><div class="stat-val" style="font-size:12px;" id="wiz-test-analog">(+0.00, +0.00)</div></div>
            <div class="stat"><div class="stat-label">Packets Received</div><div class="stat-val" id="wiz-test-pkts">0</div></div>
          </div>
        </div>

        <div class="wiz-pane" id="wiz-pane-7">
          <h3>Configure PPSSPP</h3>
          <ol class="step-list">
            <li>Open <strong>PPSSPP</strong> → <strong>Settings</strong> → <strong>Controls</strong> → <strong>Control mapping</strong>.</li>
            <li>For <strong>Keyboard Mode</strong>, bind each PSP button to the key shown in the <strong>PPSSPP Setup Wizard</strong> tab (read from <code>key-mappings.json</code>).</li>
            <li>For <strong>Virtual Gamepad Mode</strong>, confirm XInput Xbox 360 bindings (<code>A/B/X/Y</code>, <code>LB/RB</code>, <code>Left Stick</code>) and set PPSSPP deadzone to <code>0.00–0.05</code>.</li>
            <li>This app never edits PPSSPP config files automatically.</li>
          </ol>
        </div>

        <div class="wiz-pane" id="wiz-pane-8">
          <h3>Setup Complete</h3>
          <div class="notice">You are ready to play! Remember to explicitly enable your chosen backend only when PPSSPP is ready, and use <strong>EMERGENCY STOP</strong> anytime to neutralize all inputs immediately.</div>
          ${isLoopback ? '<div class="controls"><button class="btn-action btn-success" id="btn-wiz-finish" type="button">Finish Setup &amp; Open Dashboard</button></div>' : ''}
          <div id="wiz-finish-msg"></div>
        </div>

        <div class="controls" style="justify-content:space-between;border-top:1px solid #202631;padding-top:14px;margin-top:16px;">
          <button class="btn-action" id="btn-wiz-prev" type="button" disabled>Previous</button>
          <button class="btn-action btn-primary" id="btn-wiz-next" type="button">Next Step</button>
        </div>
      </div>
    </section>

    <!-- TAB: ABOUT, PREFERENCES, FIREWALL & UPDATE READINESS -->
    <section class="panel" id="panel-about">
      <div class="grid">
        <div class="card">
          <h2>About PSP Wireless Pad</h2>
          <dl class="about-kv">
            <dt>Application Name</dt><dd><strong>PSP Wireless Pad</strong></dd>
            <dt>Version</dt><dd class="mono">v${safeVer}</dd>
            <dt>Host Name</dt><dd class="mono">${safeHost}</dd>
            <dt>Runtime</dt><dd class="mono" id="about-runtime">—</dd>
            <dt>Packaged Mode</dt><dd class="mono" id="about-packaged">—</dd>
            <dt>User Data Folder</dt><dd class="mono" id="about-userdata">—</dd>
            <dt>Native Helper Dir</dt><dd class="mono" id="about-nativedir">—</dd>
          </dl>
          <div class="controls">
            <button class="btn-action" id="btn-about-wizard" type="button">Launch Setup Wizard</button>
            <button class="btn-action" id="btn-about-userdata" type="button" style="display:none;">Open User Data Folder</button>
            <button class="btn-action btn-danger" id="btn-about-quit" type="button" style="display:none;">Exit Application</button>
          </div>
        </div>

        <div class="card">
          <h2>Desktop Preferences</h2>
          <div class="muted" style="margin-bottom:10px;">Stored safely in your user-data directory so settings, profiles, layouts, and mappings persist across app upgrades.</div>
          ${isLoopback ? `
          <label class="approval-box" for="pref-tray">
            <input type="checkbox" id="pref-tray" checked />
            <span>Minimize to system tray when closing the window (keeps host active until you click Exit Application).</span>
          </label>
          <div class="controls">
            <button class="btn-action btn-primary" id="btn-pref-save" type="button">Save Preferences</button>
          </div>
          <div id="pref-msg"></div>
          ` : '<div class="muted">Desktop preferences can only be changed on localhost.</div>'}
        </div>
      </div>

      <div class="card">
        <h2>Windows Private Network Firewall Guidance</h2>
        <div class="muted">Allow inbound TCP port <code>${port}</code> only on your <strong>Private</strong> home Wi-Fi or hotspot profile. Never create unrestricted Public-network rules, and never disable Windows Defender Firewall. Dashboard management routes remain strictly localhost-only.</div>
        <pre class="cmd" id="about-fw-cmd">New-NetFirewallRule -DisplayName "PSP Wireless Pad Host" -Direction Inbound -Action Allow -Protocol TCP -LocalPort ${port} -Profile Private</pre>
        <div class="controls">
          <button class="btn-action" id="btn-copy-fw" type="button">Copy Private Firewall Command</button>
          <span class="meta" id="copy-fw-msg"></span>
        </div>
      </div>

      <div class="card">
        <h2>Update Readiness &amp; Code Signing</h2>
        <dl class="about-kv">
          <dt>Update Policy</dt><dd id="upd-policy">Manual verified-only (automatic downloads from unverified sources are disabled)</dd>
          <dt>Code Signing</dt><dd id="upd-signing">Unsigned Windows installers may display Windows Defender SmartScreen warnings until signed with an OV/EV certificate.</dd>
          <dt>Verification Status</dt><dd class="mono" id="upd-status">v${safeVer} · no unverified feeds configured</dd>
        </dl>
        <div class="controls">
          <button class="btn-action" id="btn-check-updates" type="button">Check Update Policy</button>
        </div>
      </div>

      <div class="card">
        <h2>Third-Party Components &amp; Licenses</h2>
        <div class="muted">
          <strong>ws</strong> (MIT) · <strong>Electron</strong> (MIT, desktop shell &amp; bundled Node.js runtime) · <strong>vigemclient</strong> (MIT, optional dependency) · <strong>ViGEmBus v1.22.0</strong> (archived Nov 2023, manually installed by user — never bundled or auto-installed) · <strong>WinUHid</strong> (MIT, documented future VHF option).
        </div>
      </div>
    </section>

    <!-- TAB 6: TROUBLESHOOTING -->
    <section class="panel" id="panel-troubleshoot">
      <div class="card">
        <h2>Troubleshooting (Windows 10/11 &amp; PPSSPP)</h2>
        <div class="ts-item">
          <h3>1. Virtual Gamepad driver not detected</h3>
          <div class="muted">ViGEmBus v1.22.0 must be installed manually on Windows 10/11 64-bit, and optional <code>vigemclient</code> must be compiled inside <code>desktop-host</code>. Click <strong>Re-check Driver</strong> on the Virtual Gamepad Setup tab. If you don't want to install a kernel driver, switch to <strong>Keyboard Mode</strong>.</div>
        </div>
        <div class="ts-item">
          <h3>2. PPSSPP not receiving inputs</h3>
          <div class="muted">Confirm only the intended backend is selected and enabled, and PPSSPP has keyboard focus (for Keyboard Mode). Do not run PPSSPP "As Administrator" unless the host matches its privilege level.</div>
        </div>
        <div class="ts-item">
          <h3>3. Windows Firewall &amp; Android hotspot issues</h3>
          <div class="muted">Ensure both devices share the same Wi-Fi network or Android Mobile Hotspot (with client isolation disabled). Allow TCP port <code>${port}</code> on Private networks:</div>
          <pre class="cmd">New-NetFirewallRule -DisplayName "PSP Wireless Pad Host" -Direction Inbound -Action Allow -Protocol TCP -LocalPort ${port} -Profile Private</pre>
        </div>
        <div class="ts-item">
          <h3>4. Stuck buttons or drifted stick</h3>
          <div class="muted">Click <strong>EMERGENCY STOP</strong> in the sticky header to immediately neutralize all axes and release every held button/key. Use <strong>Calibrate Current Position as Center</strong> if your thumb resting position drifts.</div>
        </div>
        <div class="ts-item">
          <h3>5. Input latency</h3>
          <div class="muted">Use 5 GHz Wi-Fi or an Android Mobile Hotspot close to the PC, disable battery optimization for your mobile browser/PWA, and tune <strong>Input Update Rate</strong> (60–120 Hz recommended).</div>
        </div>
      </div>
    </section>
  </div>

  <script>
    const BUTTONS = ['UP','DOWN','LEFT','RIGHT','L','R','SELECT','START','TRIANGLE','CIRCLE','CROSS','SQUARE'];
    const ALL_INPUTS = ['UP','DOWN','LEFT','RIGHT','TRIANGLE','CIRCLE','CROSS','SQUARE','L','R','START','SELECT','ANALOG_UP','ANALOG_DOWN','ANALOG_LEFT','ANALOG_RIGHT'];
    const testedInputs = new Set();
    let analogFormInitialized = false;

    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        switchTab(btn.dataset.tab);
      });
    });

    const grid = document.getElementById('btn-grid');
    const btnEls = {};
    for (const name of BUTTONS) {
      const el = document.createElement('div');
      el.className = 'chip';
      el.textContent = name;
      grid.appendChild(el);
      btnEls[name] = el;
    }

    const DISPATCH_LABELS = {
      idle: { text: 'idle', cls: 'tag-muted' },
      dispatched: { text: 'dispatched', cls: 'tag-ok' },
      dispatched_down: { text: 'key down sent', cls: 'tag-ok' },
      dispatched_up: { text: 'key up sent', cls: 'tag-ok' },
      skipped_disabled: { text: 'skipped (off)', cls: 'tag-warn' },
      skipped_unavailable: { text: 'unavailable OS', cls: 'tag-warn' },
      error: { text: 'dispatch error', cls: 'tag-err' },
    };

    function updateSvgDiagram(activeSet, activeAnalogDirs, ax, ay, ppssppMappings) {
      const mapByInput = {};
      for (const m of ppssppMappings || []) mapByInput[m.input] = m;
      const lbl = (k, fb) => (mapByInput[k] ? mapByInput[k].keyLabel.replace(' Arrow', '') : fb);
      const setTxt = (id, t) => { const el = document.getElementById(id); if (el) el.textContent = t; };
      setTxt('lbl-L', 'L: ' + lbl('L', 'Q')); setTxt('lbl-R', 'R: ' + lbl('R', 'E'));
      setTxt('lbl-UP', lbl('UP', 'Up')); setTxt('lbl-DOWN', lbl('DOWN', 'Down'));
      setTxt('lbl-LEFT', lbl('LEFT', 'Left')); setTxt('lbl-RIGHT', lbl('RIGHT', 'Right'));
      setTxt('lbl-TRIANGLE', lbl('TRIANGLE', 'I')); setTxt('lbl-CIRCLE', lbl('CIRCLE', 'L'));
      setTxt('lbl-CROSS', lbl('CROSS', 'K')); setTxt('lbl-SQUARE', lbl('SQUARE', 'J'));
      setTxt('lbl-SELECT', 'SELECT: ' + lbl('SELECT', 'Space'));
      setTxt('lbl-START', 'START: ' + lbl('START', 'Enter'));
      setTxt('lbl-ANALOG_UP', lbl('ANALOG_UP', 'W')); setTxt('lbl-ANALOG_DOWN', lbl('ANALOG_DOWN', 'S'));
      setTxt('lbl-ANALOG_LEFT', lbl('ANALOG_LEFT', 'A')); setTxt('lbl-ANALOG_RIGHT', lbl('ANALOG_RIGHT', 'D'));
      for (const b of BUTTONS) {
        const s = document.getElementById('svg-' + b);
        if (s) s.setAttribute('fill', activeSet.has(b) ? '#2a4166' : (b === 'L' || b === 'R' ? '#181d27' : '#1c222e'));
      }
      const nub = document.getElementById('svg-analog-nub');
      if (nub) {
        nub.setAttribute('cx', String(144 + ax * 18));
        nub.setAttribute('cy', String(258 + ay * 18));
        nub.setAttribute('fill', Math.hypot(ax, ay) > 0.05 ? '#5fa8ff' : '#232a38');
      }
    }

    function render(snap) {
      const connected = Boolean(snap.connected);
      const latencyText = connected && snap.latencyMs !== null && snap.latencyMs !== undefined ? snap.latencyMs + ' ms' : '—';
      const bridge = snap.bridge || {};
      const vg = bridge.virtualGamepad || {};
      const anSettings = bridge.analogSettings || { deadzone: 0.08, sensitivity: 1, responseCurve: 'linear', invertX: false, invertY: false, updateRateHz: 120, calibration: { offsetX: 0, offsetY: 0 } };
      const proc = bridge.analogProcessed || { rawX: 0, rawY: 0, x: 0, y: 0, magnitude: 0, angleDeg: 0, xinputX: 0, xinputY: 0 };
      const activeBackend = bridge.activeBackend || 'keyboard';

      // Top bar
      document.getElementById('top-backend').textContent = activeBackend;
      document.getElementById('top-conn-dot').className = connected ? 'dot on' : 'dot';
      document.getElementById('top-conn-text').textContent = connected ? (snap.deviceName || 'Connected') : 'No Phone';
      document.getElementById('top-latency').textContent = latencyText;

      // Backend selector cards
      document.getElementById('sel-keyboard').className = activeBackend === 'keyboard' ? 'backend-card selected' : 'backend-card';
      document.getElementById('sel-gamepad').className = activeBackend === 'virtual-gamepad' ? 'backend-card selected' : 'backend-card';
      document.getElementById('kb-mode-dot').className = activeBackend === 'keyboard' && bridge.status === 'ready' ? 'dot on' : 'dot';
      document.getElementById('vg-mode-dot').className = activeBackend === 'virtual-gamepad' && bridge.virtualGamepadEnabled ? 'dot on' : (vg.driverAvailable ? 'dot warn' : 'dot');
      document.getElementById('stat-backend').textContent = activeBackend === 'virtual-gamepad' ? 'gamepad' : 'keyboard';
      document.getElementById('active-ctrl-title').textContent = activeBackend === 'virtual-gamepad' ? 'Virtual Gamepad Control (XInput)' : 'Keyboard Bridge Control (SendInput)';
      const btnEnableEl = document.getElementById('btn-enable');
      if (btnEnableEl) {
        btnEnableEl.textContent = activeBackend === 'virtual-gamepad'
          ? 'Switch to Keyboard & Enable'
          : 'Enable Keyboard Injection';
      }

      const overall = bridge.overallStatus || bridge.status || 'disabled';
      const dotCls = overall === 'ready' ? 'dot on' : overall === 'emergency_stopped' || overall === 'error' ? 'dot err' : overall === 'unavailable' || overall === 'starting' ? 'dot warn' : 'dot';
      document.getElementById('bridge-dot').className = dotCls;
      document.getElementById('bridge-status-text').textContent =
        overall === 'ready'
          ? (activeBackend === 'virtual-gamepad' ? 'ACTIVE — Virtual Xbox 360 Controller Connected' : 'ACTIVE — Injecting Windows Keys via SendInput')
          : overall === 'emergency_stopped' ? 'EMERGENCY STOPPED — All outputs neutralized'
          : overall === 'unavailable' ? 'Unavailable (check driver or Windows OS)'
          : overall === 'error' ? 'Error — inspect details below'
          : 'Disabled (Safe default)';
      document.getElementById('bridge-backend').textContent = activeBackend === 'virtual-gamepad' ? 'vigemclient · XInput' : 'windows-sendinput · ' + ((bridge.backend && bridge.backend.platform) || '');
      document.getElementById('stat-downs').textContent = String(bridge.totalKeyDowns || 0);
      document.getElementById('stat-ups').textContent = String(bridge.totalKeyUps || 0);
      document.getElementById('stat-vg-updates').textContent = String(vg.totalUpdates || 0);

      // Virtual Gamepad probe status
      document.getElementById('vg-os').textContent = vg.windowsVersion || '—';
      document.getElementById('vg-binding').textContent = vg.bindingAvailable ? 'Installed' : 'Missing';
      document.getElementById('vg-driver').textContent = vg.driverAvailable ? 'Detected' : 'Not detected';
      document.getElementById('vg-ctrl').textContent = vg.controllerConnected ? 'Connected' : 'Disconnected';
      const vgErr = document.getElementById('vg-error-box');
      vgErr.innerHTML = '';
      if (vg.lastError) {
        const b = document.createElement('div');
        b.className = 'err-box';
        b.textContent = vg.lastError;
        vgErr.appendChild(b);
      }

      // Initialize analog tuning form once so live sliders don't snap while user drags
      if (!analogFormInitialized && bridge.analogSettings) {
        analogFormInitialized = true;
        document.getElementById('an-deadzone').value = String(anSettings.deadzone);
        document.getElementById('an-dz-lbl').textContent = Math.round(anSettings.deadzone * 100) + '%';
        document.getElementById('an-sens').value = String(anSettings.sensitivity);
        document.getElementById('an-sens-lbl').textContent = anSettings.sensitivity.toFixed(2) + '×';
        document.getElementById('an-curve').value = anSettings.responseCurve;
        document.getElementById('an-rate').value = String(anSettings.updateRateHz);
        const sm = typeof anSettings.smoothing === 'number' ? anSettings.smoothing : 0;
        document.getElementById('an-smooth').value = String(sm);
        document.getElementById('an-smooth-lbl').textContent = Math.round(sm * 100) + '%';
        document.getElementById('an-inv-x').checked = Boolean(anSettings.invertX);
        document.getElementById('an-inv-y').checked = Boolean(anSettings.invertY);
      }
      document.getElementById('an-cal-info').textContent =
        'Calibration offset: (' + anSettings.calibration.offsetX.toFixed(3) + ', ' + anSettings.calibration.offsetY.toFixed(3) + ') · Update rate: ' + anSettings.updateRateHz + ' Hz · Smoothing: ' + Math.round((anSettings.smoothing || 0) * 100) + '%';

      // Stage 6 Performance Telemetry
      const pf = snap.perf || null;
      if (pf) {
        document.getElementById('perf-rtt').textContent = pf.rtt && pf.rtt.samples > 0 ? pf.rtt.lastMs + ' ms' : '—';
        document.getElementById('perf-rtt-ap').textContent = pf.rtt && pf.rtt.samples > 0 ? pf.rtt.avgMs + ' / ' + pf.rtt.peakMs + ' ms' : '—';
        document.getElementById('perf-proc').textContent = pf.inputProcessing ? pf.inputProcessing.avgMs.toFixed(3) + ' / ' + pf.inputProcessing.peakMs.toFixed(3) + ' ms' : '—';
        document.getElementById('perf-disp').textContent = pf.inputDispatch ? pf.inputDispatch.avgMs.toFixed(3) + ' / ' + pf.inputDispatch.peakMs.toFixed(3) + ' ms' : '—';
        document.getElementById('perf-stab').textContent = pf.stabilityPct + '%';
        document.getElementById('perf-stab-src').textContent = pf.stabilitySource === 'measured' ? '[Measured]' : '[Estimate]';
        document.getElementById('perf-acc').textContent = String(pf.packetsAccepted || 0);
        document.getElementById('perf-drop').textContent = String(pf.packetsRejected || 0) + ' / ' + String(pf.packetsDroppedStale || 0);
        document.getElementById('perf-dup').textContent = String(pf.duplicatePacketsSkipped || 0);
        document.getElementById('perf-cpu').textContent = pf.system ? pf.system.cpuPercent.toFixed(1) + '%' : '0%';
        document.getElementById('perf-mem').textContent = pf.system ? pf.system.heapUsedMb + ' / ' + pf.system.rssMb + ' MB' : '—';
        document.getElementById('perf-recon').textContent = String(pf.reconnectCount || 0) + ' / ' + String(pf.disconnectCount || 0);
        document.getElementById('perf-uptime').textContent = pf.system ? pf.system.uptimeSec + 's' : '0s';
      }

      // Connection stats
      document.getElementById('conn-dot').className = connected ? 'dot on' : 'dot';
      document.getElementById('conn-text').textContent = connected ? 'Connected: ' + (snap.deviceName || 'Controller') : 'Waiting for Android controller';
      document.getElementById('conn-sub').textContent = connected ? 'Client IP: ' + (snap.clientIp || 'unknown') : (snap.lastResetReason ? 'Last event: ' + snap.lastResetReason : 'No paired device');
      document.getElementById('stat-latency').textContent = latencyText;
      document.getElementById('stat-pps').textContent = String(snap.packetsPerSecond || 0);
      document.getElementById('stat-seq').textContent = String(snap.lastSeq || 0);

      // Active buttons
      const activeSet = new Set(snap.buttons || []);
      for (const name of BUTTONS) {
        btnEls[name].className = activeSet.has(name) ? 'chip active' : 'chip';
        if (connected && activeSet.has(name)) testedInputs.add(name);
      }
      const activeAnalogDirs = new Set(bridge.activeAnalogDirs || []);
      for (const d of activeAnalogDirs) if (connected) testedInputs.add(d);

      document.getElementById('ax-val').textContent = (proc.x >= 0 ? '+' : '') + proc.x.toFixed(3);
      document.getElementById('ay-val').textContent = (proc.y >= 0 ? '+' : '') + proc.y.toFixed(3);
      document.getElementById('amag-val').textContent = Math.round(proc.magnitude * 100) + '%';
      document.getElementById('analog-dirs').textContent = activeAnalogDirs.size ? Array.from(activeAnalogDirs).join(' + ') : 'None';

      // 360° Analog Diagnostic Visualizer
      const rPx = 110;
      document.getElementById('viz-dz-ring').setAttribute('r', String(Math.max(2, anSettings.deadzone * rPx)));
      document.getElementById('viz-raw-dot').setAttribute('cx', String(130 + proc.rawX * rPx));
      document.getElementById('viz-raw-dot').setAttribute('cy', String(130 + proc.rawY * rPx));
      document.getElementById('viz-out-dot').setAttribute('cx', String(130 + proc.x * rPx));
      document.getElementById('viz-out-dot').setAttribute('cy', String(130 + proc.y * rPx));
      document.getElementById('viz-vec').setAttribute('x2', String(130 + proc.x * rPx));
      document.getElementById('viz-vec').setAttribute('y2', String(130 + proc.y * rPx));
      document.getElementById('viz-curve-lbl').textContent = anSettings.responseCurve + ' · ' + anSettings.updateRateHz + ' Hz';
      document.getElementById('viz-x').textContent = (proc.x >= 0 ? '+' : '') + proc.x.toFixed(3);
      document.getElementById('viz-y').textContent = (proc.y >= 0 ? '+' : '') + proc.y.toFixed(3);
      document.getElementById('viz-mag').textContent = Math.round(proc.magnitude * 100) + '%';
      document.getElementById('viz-angle').textContent = proc.angleDeg + '°';
      document.getElementById('viz-xi-x').textContent = String(proc.xinputX);
      document.getElementById('viz-xi-y').textContent = String(proc.xinputY);
      document.getElementById('viz-dz').textContent = Math.round(anSettings.deadzone * 100) + '%';
      document.getElementById('diag-latency').textContent = latencyText;
      document.getElementById('diag-phone-input').textContent = 'Active Buttons: ' + (snap.buttons && snap.buttons.length ? snap.buttons.join(' + ') : 'None');
      document.getElementById('diag-held-list').textContent = 'Held Windows Keys: ' + (bridge.heldKeys && bridge.heldKeys.length ? bridge.heldKeys.join(', ') : 'None');
      document.getElementById('diag-dispatch-detail').textContent = 'Bridge Dispatch: ' + (bridge.lastDispatchStatus || 'idle') + (bridge.lastDispatchDetail ? ' · ' + bridge.lastDispatchDetail : '');

      // Keyboard mappings grid & warnings
      const warnEl = document.getElementById('bridge-warnings');
      warnEl.innerHTML = '';
      if (bridge.configWarnings && bridge.configWarnings.length) {
        const b = document.createElement('div');
        b.className = 'warn-box';
        b.textContent = 'Config warnings: ' + bridge.configWarnings.join(' | ');
        warnEl.appendChild(b);
      }
      document.getElementById('mapping-mode-label').textContent = bridge.mode === 'test' ? 'Mode: Test (Notepad)' : 'Mode: Gamepad';
      const mapGrid = document.getElementById('map-grid');
      mapGrid.innerHTML = '';
      for (const row of bridge.mappings || []) {
        const item = document.createElement('div');
        item.className = row.held ? 'map-row held' : 'map-row';
        const l = document.createElement('span'); l.className = 'map-in'; l.textContent = row.input;
        const r = document.createElement('span'); r.className = 'map-key'; r.textContent = row.keyLabel + ' (' + row.keyName + ')';
        item.append(l, r);
        mapGrid.appendChild(item);
      }

      // Diagram & Checklist
      updateSvgDiagram(activeSet, activeAnalogDirs, proc.x, proc.y, bridge.ppssppMappings);
      const chkGrid = document.getElementById('checklist-grid');
      chkGrid.innerHTML = '';
      for (const name of ALL_INPUTS) {
        const passed = testedInputs.has(name);
        const item = document.createElement('div');
        item.className = passed ? 'chk-item passed' : 'chk-item';
        const l = document.createElement('span'); l.className = 'mono'; l.textContent = name;
        const r = document.createElement('span'); r.textContent = passed ? 'OK' : 'Pending'; r.className = passed ? 'tag-ok' : 'tag-muted';
        item.append(l, r);
        chkGrid.appendChild(item);
      }
      document.getElementById('checklist-progress').textContent = testedInputs.size + ' / ' + ALL_INPUTS.length;

      // Diagnostics table
      const diagBody = document.querySelector('#diag-table tbody');
      diagBody.innerHTML = '';
      for (const row of bridge.mappings || []) {
        const active = activeSet.has(row.input) || activeAnalogDirs.has(row.input);
        const dm = DISPATCH_LABELS[row.lastDispatch] || { text: row.lastDispatch || 'idle', cls: 'tag-muted' };
        const tr = document.createElement('tr');
        const td1 = document.createElement('td'); td1.className = 'mono'; td1.textContent = row.input;
        const td2 = document.createElement('td'); td2.className = active ? 'tag-ok' : 'tag-muted'; td2.textContent = active ? 'PRESSED' : 'Idle';
        const td3 = document.createElement('td'); td3.className = 'mono'; td3.textContent = row.keyLabel + ' (' + row.keyName + ')';
        const td4 = document.createElement('td'); td4.className = dm.cls; td4.textContent = dm.text;
        const td5 = document.createElement('td'); td5.className = 'mono muted'; td5.textContent = row.lastDispatchAt || '—';
        tr.append(td1, td2, td3, td4, td5);
        diagBody.appendChild(tr);
      }

      // Event log
      const logEl = document.getElementById('event-log');
      logEl.innerHTML = '';
      if (!snap.eventLog || !snap.eventLog.length) {
        const empty = document.createElement('div');
        empty.className = 'muted';
        empty.textContent = 'Waiting for controller packets or backend events...';
        logEl.appendChild(empty);
      } else {
        for (const item of snap.eventLog) {
          const row = document.createElement('div');
          row.className = 'log-row' + (item.kind === 'reset' ? ' log-reset' : item.kind === 'paired' ? ' log-paired' : item.kind === 'error' ? ' log-error' : item.kind === 'key' ? ' log-key' : item.kind === 'bridge' ? ' log-bridge' : '');
          const ts = document.createElement('span'); ts.className = 'log-ts'; ts.textContent = item.ts;
          row.appendChild(ts);
          row.appendChild(document.createTextNode(item.message));
          logEl.appendChild(row);
        }
      }
    }

    async function postControl(path, body, errTargetId) {
      const target = document.getElementById(errTargetId || 'global-bridge-error');
      if (target) target.innerHTML = '';
      const res = await fetch(path, {
        method: 'POST',
        headers: { 'X-Requested-With': 'dashboard', 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : '{}',
      });
      if (!res.ok) {
        try {
          const data = await res.json();
          if (data.error && target) {
            const b = document.createElement('div');
            b.className = 'err-box';
            b.textContent = data.error;
            target.appendChild(b);
          }
        } catch {}
      }
      return res;
    }

    const bind = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
    bind('sel-keyboard', () => postControl('/api/backend/select', { backend: 'keyboard' }));
    bind('sel-gamepad', () => postControl('/api/backend/select', { backend: 'virtual-gamepad' }));
    bind('btn-enable', () => postControl('/api/bridge/enable'));
    bind('btn-disable', () => postControl('/api/bridge/disable'));
    bind('btn-estop', () => postControl('/api/bridge/emergency-stop'));
    bind('btn-estop-top', () => postControl('/api/bridge/emergency-stop'));
    bind('btn-release', () => postControl('/api/bridge/release-all'));
    bind('btn-reload', () => postControl('/api/bridge/reload-config'));
    bind('btn-mode-gamepad', () => postControl('/api/bridge/mode', { mode: 'gamepad' }));
    bind('btn-mode-test', () => postControl('/api/bridge/mode', { mode: 'test' }));
    bind('btn-vg-probe', () => postControl('/api/gamepad/probe', {}, 'vg-action-msg'));
    bind('btn-vg-disable', () => postControl('/api/gamepad/disable', {}, 'vg-action-msg'));
    bind('btn-reset-checklist', () => {
      testedInputs.clear();
      document.getElementById('checklist-progress').textContent = '0 / ' + ALL_INPUTS.length;
      document.querySelectorAll('#checklist-grid .chk-item').forEach((item) => {
        item.className = 'chk-item';
        const status = item.querySelector('span:last-child');
        if (status) { status.textContent = 'Pending'; status.className = 'tag-muted'; }
      });
    });
    const showAnOk = (msg) => {
      const target = document.getElementById('an-action-msg');
      if (!target) return;
      target.innerHTML = '';
      const b = document.createElement('div');
      b.className = 'notice';
      b.style.marginTop = '10px';
      b.style.padding = '8px 11px';
      b.textContent = msg;
      target.appendChild(b);
    };
    bind('btn-an-cal', async () => {
      const res = await postControl('/api/analog/calibrate', {}, 'an-action-msg');
      if (res.ok) showAnOk('Center calibration saved from current stick position.');
    });
    bind('btn-an-reset-cal', async () => {
      const res = await postControl('/api/analog/reset-calibration', {}, 'an-action-msg');
      if (res.ok) showAnOk('Calibration reset to (0.000, 0.000).');
    });

    const dzInput = document.getElementById('an-deadzone');
    const sensInput = document.getElementById('an-sens');
    const smoothInput = document.getElementById('an-smooth');
    if (dzInput) dzInput.addEventListener('input', () => { document.getElementById('an-dz-lbl').textContent = Math.round(parseFloat(dzInput.value) * 100) + '%'; });
    if (sensInput) sensInput.addEventListener('input', () => { document.getElementById('an-sens-lbl').textContent = parseFloat(sensInput.value).toFixed(2) + '×'; });
    if (smoothInput) smoothInput.addEventListener('input', () => { document.getElementById('an-smooth-lbl').textContent = Math.round(parseFloat(smoothInput.value) * 100) + '%'; });

    bind('btn-an-save', async () => {
      const res = await postControl('/api/analog/settings', {
        deadzone: parseFloat(document.getElementById('an-deadzone').value),
        sensitivity: parseFloat(document.getElementById('an-sens').value),
        responseCurve: document.getElementById('an-curve').value,
        smoothing: parseFloat(document.getElementById('an-smooth').value),
        updateRateHz: parseInt(document.getElementById('an-rate').value, 10),
        invertX: document.getElementById('an-inv-x').checked,
        invertY: document.getElementById('an-inv-y').checked,
      }, 'an-action-msg');
      if (res.ok) showAnOk('Analog settings saved to config/analog-settings.json.');
    });

    async function loadHostProfiles() {
      const list = document.getElementById('profiles-list');
      if (!list) return;
      try {
        const res = await fetch('/api/profiles', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        list.innerHTML = '';
        for (const p of data.profiles || []) {
          const card = document.createElement('div');
          card.className = p.id === data.activeProfileId ? 'map-row held' : 'map-row';
          card.style.flexDirection = 'column';
          card.style.alignItems = 'flex-start';
          card.style.gap = '6px';
          const title = document.createElement('div');
          title.className = 'map-in';
          title.textContent = p.name;
          const meta = document.createElement('div');
          meta.className = 'meta mono';
          meta.textContent = p.backendPreference + ' · DZ ' + Math.round((p.analog.deadzone || 0) * 100) + '% · ' + p.analog.responseCurve + ' · ' + p.analog.updateRateHz + 'Hz';
          card.append(title, meta);
          if (${isLoopback ? 'true' : 'false'}) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'btn-action';
            btn.textContent = p.id === data.activeProfileId ? 'Active' : 'Apply';
            btn.addEventListener('click', async () => {
              const r = await postControl('/api/profiles/apply', { id: p.id }, 'profiles-msg');
              if (r.ok) { analogFormInitialized = false; loadHostProfiles(); }
            });
            card.appendChild(btn);
          }
          list.appendChild(card);
        }
      } catch {}
    }
    bind('btn-prof-reload', loadHostProfiles);
    loadHostProfiles();

    const vgApprove = document.getElementById('chk-vg-approve');
    const vgEnable = document.getElementById('btn-vg-enable');
    if (vgApprove && vgEnable) {
      vgApprove.addEventListener('change', () => { vgEnable.disabled = !vgApprove.checked; });
      vgEnable.addEventListener('click', () => postControl('/api/gamepad/enable', { confirmed: vgApprove.checked }, 'vg-action-msg'));
    }

    const gpApprove = document.getElementById('chk-gameplay-approve');
    const gpStart = document.getElementById('btn-gameplay-start');
    if (gpApprove && gpStart) {
      gpApprove.addEventListener('change', () => { gpStart.disabled = !gpApprove.checked; });
      gpStart.addEventListener('click', () => postControl('/api/bridge/gameplay/enable', { confirmed: gpApprove.checked }, 'gameplay-msg'));
    }

    bind('regen-btn', async () => {
      const res = await postControl('/api/regenerate-pin');
      if (res.ok) {
        const d = await res.json();
        document.getElementById('pin-value').textContent = d.pin;
        const wizPin = document.getElementById('wiz-pin');
        if (wizPin) wizPin.textContent = d.pin;
      }
    });

    // --- Stage 7 Setup Wizard, About Page & Electron Bridge ---
    function switchTab(tabName) {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabName));
      document.querySelectorAll('.panel').forEach((p) => p.classList.toggle('active', p.id === 'panel-' + tabName));
      if (tabName === 'setup') loadSystemCheck();
      if (tabName === 'about') loadAppInfo();
    }

    let wizStep = 1;
    function setWizStep(step) {
      wizStep = Math.max(1, Math.min(8, step));
      document.getElementById('wiz-step-counter').textContent = 'Step ' + wizStep + ' / 8';
      document.querySelectorAll('.wiz-pill').forEach((pill) => {
        const s = Number(pill.dataset.step);
        pill.className = s === wizStep ? 'wiz-pill active' : (s < wizStep ? 'wiz-pill done' : 'wiz-pill');
      });
      document.querySelectorAll('.wiz-pane').forEach((pane) => {
        pane.classList.toggle('active', pane.id === 'wiz-pane-' + wizStep);
      });
      document.getElementById('btn-wiz-prev').disabled = wizStep <= 1;
      document.getElementById('btn-wiz-next').disabled = wizStep >= 8;
      if (wizStep === 2 || wizStep === 4) loadSystemCheck();
    }
    document.querySelectorAll('.wiz-pill').forEach((p) => p.addEventListener('click', () => setWizStep(Number(p.dataset.step))));
    bind('btn-wiz-prev', () => setWizStep(wizStep - 1));
    bind('btn-wiz-next', () => setWizStep(wizStep + 1));
    bind('btn-wiz-recheck', loadSystemCheck);
    bind('btn-wiz-probe-driver', async () => {
      await postControl('/api/gamepad/probe', {}, 'wiz-mode-msg');
      loadSystemCheck();
    });
    bind('wiz-pick-kb', () => postControl('/api/backend/select', { backend: 'keyboard' }, 'wiz-mode-msg'));
    bind('wiz-pick-vg', () => postControl('/api/backend/select', { backend: 'virtual-gamepad' }, 'wiz-mode-msg'));
    bind('btn-wiz-fallback-kb', () => {
      postControl('/api/backend/select', { backend: 'keyboard' }, 'wiz-mode-msg');
      setWizStep(5);
    });
    bind('btn-wiz-open-vigem', () => {
      const url = 'https://github.com/nefarius/ViGEmBus/releases/tag/v1.22.0';
      if (window.pspDesktop && window.pspDesktop.openExternal) {
        window.pspDesktop.openExternal(url).catch(() => {});
      } else {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
    });
    bind('btn-wiz-finish', async () => {
      const r = await postControl('/api/preferences', { firstLaunchComplete: true }, 'wiz-finish-msg');
      if (r.ok) switchTab('overview');
    });
    bind('btn-about-wizard', () => { setWizStep(1); switchTab('setup'); });
    bind('btn-pref-save', async () => {
      const trayEl = document.getElementById('pref-tray');
      if (!trayEl) return;
      const body = { minimizeToTray: trayEl.checked };
      if (window.pspDesktop && window.pspDesktop.savePreferences) {
        try {
          await window.pspDesktop.savePreferences(body);
          document.getElementById('pref-msg').textContent = 'Preferences saved to user data.';
        } catch (e) {
          document.getElementById('pref-msg').textContent = String(e.message || e);
        }
      } else {
        const res = await postControl('/api/preferences', body, 'pref-msg');
        if (res.ok) document.getElementById('pref-msg').textContent = 'Preferences saved to user data.';
      }
    });
    bind('btn-copy-fw', async () => {
      const cmd = document.getElementById('about-fw-cmd').textContent || '';
      const msg = document.getElementById('copy-fw-msg');
      try {
        if (window.pspDesktop && window.pspDesktop.copyText) {
          await window.pspDesktop.copyText(cmd);
        } else if (navigator.clipboard) {
          await navigator.clipboard.writeText(cmd);
        }
        msg.textContent = 'Copied!';
      } catch {
        msg.textContent = 'Copy manually from the box above.';
      }
    });
    bind('btn-check-updates', async () => {
      const target = document.getElementById('upd-status');
      try {
        const data = window.pspDesktop && window.pspDesktop.checkForUpdates
          ? await window.pspDesktop.checkForUpdates()
          : await (await fetch('/api/update/status', { cache: 'no-store' })).json();
        target.textContent = 'v' + data.currentVersion + ' · ' + data.channel + ' · auto-update off';
      } catch {
        target.textContent = 'Unable to query update policy.';
      }
    });

    if (window.pspDesktop && window.pspDesktop.isElectron) {
      const udBtn = document.getElementById('btn-about-userdata');
      const quitBtn = document.getElementById('btn-about-quit');
      if (udBtn) { udBtn.style.display = ''; udBtn.addEventListener('click', () => window.pspDesktop.openUserDataFolder()); }
      if (quitBtn) { quitBtn.style.display = ''; quitBtn.addEventListener('click', () => window.pspDesktop.quitApp()); }
      if (window.pspDesktop.onOpenSection) {
        window.pspDesktop.onOpenSection((section) => {
          if (section === 'setup' || section === 'about') switchTab(section);
        });
      }
    }

    async function loadSystemCheck() {
      const list = document.getElementById('wiz-sys-checks');
      const drvBox = document.getElementById('wiz-driver-status');
      if (!list && !drvBox) return;
      try {
        const res = await fetch('/api/system/check', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (list) {
          list.innerHTML = '';
          for (const c of data.checks || []) {
            const row = document.createElement('div');
            row.className = 'check-row';
            const left = document.createElement('div');
            const title = document.createElement('strong');
            title.textContent = c.label;
            const detail = document.createElement('div');
            detail.className = 'muted';
            detail.textContent = c.detail;
            left.append(title, detail);
            const badge = document.createElement('span');
            badge.className = c.status === 'ok' ? 'tag-ok' : (c.status === 'error' ? 'tag-err' : 'tag-warn');
            badge.textContent = c.status.toUpperCase();
            row.append(left, badge);
            list.appendChild(row);
          }
        }
        if (drvBox && data.virtualGamepad) {
          const vg = data.virtualGamepad;
          drvBox.className = vg.driverAvailable ? 'notice' : 'notice warn';
          drvBox.textContent = vg.driverAvailable
            ? 'ViGEmBus driver detected and ready for Virtual Gamepad Mode.'
            : (vg.lastError || 'ViGEmBus driver not detected. Use Keyboard Mode fallback or install ViGEmBus v1.22.0 manually.');
        }
        const wKb = document.getElementById('wiz-pick-kb');
        const wVg = document.getElementById('wiz-pick-vg');
        if (wKb && wVg) {
          wKb.className = data.activeBackend === 'keyboard' ? 'backend-card selected' : 'backend-card';
          wVg.className = data.activeBackend === 'virtual-gamepad' ? 'backend-card selected' : 'backend-card';
        }
      } catch {}
    }

    async function loadAppInfo() {
      try {
        const [infoRes, prefsRes] = await Promise.all([
          fetch('/api/app/info', { cache: 'no-store' }),
          fetch('/api/preferences', { cache: 'no-store' }),
        ]);
        if (infoRes.ok) {
          const info = await infoRes.json();
          document.getElementById('about-runtime').textContent = 'Node ' + info.nodeVersion + ' · ' + info.platform + '/' + info.arch;
          document.getElementById('about-packaged').textContent = info.isPackaged ? 'Packaged Installer' : (info.isElectron ? 'Electron Dev' : 'Standalone Host');
          document.getElementById('about-userdata').textContent = info.paths.userDataDir;
          document.getElementById('about-nativedir').textContent = info.paths.nativeDir;
          document.getElementById('upd-policy').textContent = info.update.policy;
          document.getElementById('upd-signing').textContent = info.update.codeSigningNote;
        }
        if (prefsRes.ok) {
          const pf = await prefsRes.json();
          const trayEl = document.getElementById('pref-tray');
          if (trayEl && pf.preferences) trayEl.checked = Boolean(pf.preferences.minimizeToTray);
          if (${isDesktopApp ? 'true' : 'false'} && pf.preferences && pf.preferences.firstLaunchComplete === false && !window.__wizChecked) {
            window.__wizChecked = true;
            switchTab('setup');
          }
        }
      } catch {}
    }

    // Mirror live connection/controller telemetry into Setup Wizard Steps 5 & 6
    const _origRender = render;
    render = function(snap) {
      _origRender(snap);
      const wc = document.getElementById('wiz-conn-status');
      const wb = document.getElementById('wiz-test-btns');
      const wa = document.getElementById('wiz-test-analog');
      const wp = document.getElementById('wiz-test-pkts');
      if (wc) wc.textContent = snap.connected ? ('Connected (' + (snap.deviceName || 'Phone') + ')') : 'Waiting...';
      if (wb) wb.textContent = snap.buttons && snap.buttons.length ? snap.buttons.join(' + ') : 'None';
      if (wa) wa.textContent = '(' + (snap.ax >= 0 ? '+' : '') + Number(snap.ax || 0).toFixed(2) + ', ' + (snap.ay >= 0 ? '+' : '') + Number(snap.ay || 0).toFixed(2) + ')';
      if (wp) wp.textContent = String(snap.totalPackets || 0);
    };

    loadAppInfo();

    function connectDashboard() {
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(proto + '//' + location.host + '/dashboard-ws');
      ws.onmessage = (ev) => {
        try { const msg = JSON.parse(ev.data); if (msg.type === 'snapshot') render(msg.data); } catch {}
      };
      ws.onclose = () => setTimeout(connectDashboard, 1500);
    }
    connectDashboard();
  </script>
</body>
</html>`;
}
