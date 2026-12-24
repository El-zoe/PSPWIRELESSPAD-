# PSP Wireless Pad — Windows Desktop Host (Stage 5)

Standalone Node.js WebSocket host for **PSP Wireless Pad** featuring:
- **Keyboard Mode (default fallback):** Native Win32 `SendInput` helper (`native/win-sendinput.ps1` or optional `WinSendInput.exe`) — zero driver installs required.
- **Virtual Gamepad Mode (optional true analog XInput):** Pluggable Xbox 360 virtual controller backend using `vigemclient` (`node-ViGEmClient`, MIT License) and manually installed Microsoft-signed `ViGEmBus v1.22.0`.
- **Mutual exclusion:** Only one backend (`keyboard` or `virtual-gamepad`) can ever run at a time.

## Driver Maintenance & Licensing Disclosure

| Component | Status | License | Notes |
| --- | --- | --- | --- |
| `vigemclient` (npm optional) | Community Node.js addon | MIT | Requires Visual Studio C++ Build Tools if compiled from source on Windows |
| `ViGEmBus v1.22.0` | **Archived / retired Nov 2, 2023** | BSD-3-Clause / GPL-3.0 (by component) | Final Microsoft-signed release works on Windows 10/11 64-bit, but receives no future patches |
| `vJoy` | Original unmaintained | Public domain / forks | DirectInput-only; Windows 11 driver signature hurdles — not chosen |
| `WinUHid` (`cgutman/WinUHid`) | Active modern VHF direction | MIT | Tracked as future long-term backend once a drop-in Node.js binding is available |

> **Important:** This host **never installs kernel drivers automatically**, **never disables Windows security features**, and **never simulates virtual controller creation** when the OS, `vigemclient` binding, or `ViGEmBus` driver is missing.

## Quick Start (Windows 10/11)

1. Open PowerShell inside `desktop-host` and run:
   ```powershell
   npm install
   npm start
   ```
   *(Or double-click `start-windows.bat`.)*
   `vigemclient` is listed under `optionalDependencies`, so `npm install` succeeds even if you only use Keyboard Mode.
2. Open `http://localhost:8765` on your Windows PC.
3. Pair your Android phone via Wi-Fi or Android Mobile Hotspot using the shown IPv4, Port `8765`, and 6-digit Pairing PIN.

## Optional: Enable True Analog Virtual Gamepad Mode

1. Manually download and install the final signed **ViGEmBus v1.22.0** driver from:
   `https://github.com/nefarius/ViGEmBus/releases/tag/v1.22.0`
2. Install **Visual Studio Build Tools** (*Desktop development with C++* workload) if compiling `vigemclient` from source.
3. Inside `desktop-host`, run:
   ```powershell
   npm install vigemclient
   ```
4. Restart the host, open the **Virtual Gamepad Setup** tab, click **Re-check Driver**, tune analog deadzone/sensitivity/curve/calibration, check the **explicit approval box**, and click **Enable Virtual Gamepad Mode**.

### Analog Mapping (XInput Xbox 360)

- Left Analog Stick: Full 360° continuous `axis.leftX` / `axis.leftY` (`-32767..32767`)
- D-Pad: `DPAD_UP / DOWN / LEFT / RIGHT`
- Face buttons (physical diamond match): `CROSS → A`, `CIRCLE → B`, `SQUARE → X`, `TRIANGLE → Y`
- Shoulders: `L → LB`, `R → RB`
- System: `START → START`, `SELECT → BACK`

## Configuring PPSSPP

Open **PPSSPP → Settings → Controls → Control mapping**:
- **Virtual Gamepad Mode:** Map PPSSPP to the XInput virtual Xbox 360 controller (`A/B/X/Y`, `LB/RB`, `Left Stick`). Set PPSSPP's internal deadzone to `0.00–0.05` so the host's configured deadzone and response curve stay in charge.
- **Keyboard Mode Fallback:** Follow the **PPSSPP Setup Wizard** diagram & table (synced directly from `desktop-host/config/key-mappings.json`).

*This host never modifies PPSSPP configuration files automatically.*

## Analog Settings (`config/analog-settings.json`)

Configurable from the **Virtual Gamepad Setup** tab or by editing the file directly:
- Radial **deadzone** (`0%–45%`, rescaled smoothly with no snap jump)
- **Sensitivity** (`0.5×–2.0×`)
- **Response curve** (`linear`, `quadratic`, `cubic`, `precision`, `aggressive`)
- **Axis inversion** (`invertX`, `invertY`)
- **Calibration** (`offsetX`, `offsetY`, `maxRadius` + one-click *Calibrate Current Position as Center*)
- **Input update rate** (`30`, `60`, `120`, `250 Hz`)

## Automated Tests

Run from inside `desktop-host`:
```powershell
npm test
```

Tests cover axis normalization, radial deadzones, response curves, inversion, calibration, button mapping, strict backend mutual exclusion, explicit approval gates, honest missing-driver refusal, and neutral-state recovery.

## Firewall Rule (One-Time if Needed)

```powershell
New-NetFirewallRule -DisplayName "PSP Wireless Pad Host" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8765 -Profile Private
```

## Safety Safeguards

- Both backends start **disabled by default** and require explicit approval before enabling.
- Strict mutual exclusion prevents Keyboard Mode and Virtual Gamepad Mode from ever running simultaneously.
- Disconnecting, heartbeat timeout (`7s`), Emergency Stop, backend switching, and shutdown immediately release all buttons and return all analog axes to `(0, 0)` neutral and dispose the virtual controller.
- All Pairing PIN, dashboard telemetry, and control API routes are strictly localhost-only with `X-Requested-With: dashboard` checks.

## Stage 6: Performance, Stability, Profiles & Diagnostics

- **WebSocket & CPU Optimization:** Disabled `perMessageDeflate` for small real-time JSON frames, added duplicate state suppression, circular PPS/latency buffers, stale sequence rejection after reconnects, and ~30 Hz dashboard broadcast throttling during continuous analog sweeps.
- **Analog Smoothing:** Configurable EMA smoothing (`0%–80%`) with immediate bypass when returning to neutral `(0, 0)`.
- **Performance & Profiles Tab:** Displays measured RTT, input processing/dispatch timings, stability percentage, dropped/rejected/stale/duplicate counters, process CPU%, heap/RSS memory, and atomic per-game profile switching (`config/game-profiles.json`).
- **Diagnostic Report Export:** `GET /api/diagnostics/export` (localhost-only) downloads a structured JSON report with pairing PINs and session tokens automatically redacted.
- **Benchmarks:** Run `npm run benchmark` inside `desktop-host` to measure local parse, analog processing, and state-update latency on your Windows PC.

---

## Stage 7: Windows Desktop Application, Packaging & Installer (v1.0.0)

### 1. Installation Instructions (End Users — No Terminal or Node.js Required)

1. Download **`PSP-Wireless-Pad-Setup-1.0.0.exe`** (Windows x64 NSIS installer) or **`PSP-Wireless-Pad-Portable-1.0.0.exe`** from your release build folder (`desktop-host/release/`).
2. Double-click `PSP-Wireless-Pad-Setup-1.0.0.exe`.
   - *SmartScreen Note:* Unsigned community/dev builds may trigger **"Windows protected your PC"**. Click **More info → Run anyway** only if you trust the build source or built the installer yourself.
3. Choose an installation folder, keep **Desktop shortcut** / **Start menu shortcut** checked as desired, and optionally launch **PSP Wireless Pad** after installation completes.
4. No separate Node.js installation, `npm install`, or `npm start` is needed — Electron bundles the Node.js runtime and dependencies.

### 2. First-Time Setup (8-Step Guided Wizard)

On first launch, **PSP Wireless Pad v1.0.0** opens the dark gaming splash screen, starts the local host automatically, and presents the **Setup Wizard**:
1. **Welcome** — overview & safety defaults (injection disabled until explicitly approved).
2. **System Check** — verifies Windows version, architecture, LAN IPv4 addresses, native SendInput helper files, and writable user-data folder.
3. **Select Mode** — choose **Keyboard Mode** (no driver required) or **Virtual Gamepad Mode** (optional true analog XInput). Strict mutual exclusion is always enforced.
4. **Driver Check** — honestly checks for manually installed `ViGEmBus v1.22.0` + `vigemclient`. Never auto-installs kernel drivers or disables Windows security protections.
5. **Connect Android Phone** — shows your local IPv4, port (`8765`), and 6-digit pairing PIN.
6. **Test Controller** — confirms live buttons, analog movement, and packet count.
7. **Configure PPSSPP** — guided summary for binding PPSSPP controls.
8. **Finish Setup** — saves `firstLaunchComplete: true` into your user-data directory.

### 3. Phone Pairing & System Tray

- Ensure your PC and Android phone share the same **Wi-Fi network** or **Android Mobile Hotspot**.
- Open the **PSP Wireless Pad** mobile controller app, enter the IP address, port (`8765`), and 6-digit **Pairing PIN**, and tap **Connect**.
- Closing the window minimizes the app to the **system tray** by default (configurable in **About & System**). Right-click the tray icon to view status/PIN, trigger **Emergency Stop**, open your user-data folder, or click **Exit Application** to fully stop the host and release all held keys/axes.

### 4. PPSSPP Configuration

- Open **PPSSPP → Settings → Controls → Control mapping**.
- **Keyboard Mode:** Use the exact keys displayed in the **PPSSPP Setup Wizard** tab (read from `%APPDATA%\PSP Wireless Pad\config\key-mappings.json`).
- **Virtual Gamepad Mode:** Map PPSSPP to the XInput Xbox 360 virtual controller (`A/B/X/Y`, `LB/RB`, `Left Stick`) with PPSSPP deadzone at `0.00–0.05`.
- *PSP Wireless Pad never modifies PPSSPP configuration files automatically.*

### 5. User Data & Upgrade Preservation

Mutable settings are stored in `%APPDATA%\PSP Wireless Pad\config\` (never inside Program Files):
- `key-mappings.json` — keyboard bindings
- `analog-settings.json` — deadzone, sensitivity, curve, smoothing, calibration
- `game-profiles.json` — per-PSP-game profiles
- `desktop-preferences.json` — tray preference, first-launch status, backend preference, saved layouts

Upgrading or uninstalling preserves your user data (`deleteAppDataOnUninstall: false`).

### 6. Troubleshooting & Firewall

- **Windows Firewall (Private profile only):** Never allow unrestricted Public-network rules or disable Windows Defender Firewall.
  ```powershell
  New-NetFirewallRule -DisplayName "PSP Wireless Pad Host" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8765 -Profile Private
  ```
- **Missing Virtual Gamepad driver:** Install the final signed **ViGEmBus v1.22.0** manually from `https://github.com/nefarius/ViGEmBus/releases/tag/v1.22.0` or use **Keyboard Mode**.
- **Duplicate instance:** Only one instance of PSP Wireless Pad can run at a time; launching it again focuses the existing window.
- **Stuck inputs:** Click **EMERGENCY STOP** in the top bar or tray menu. All keys/axes are also released automatically on disconnect, timeout, and app exit.

### 7. Uninstallation

1. Exit PSP Wireless Pad completely from the system tray (**Exit Application**).
2. Open **Windows Settings → Apps → Installed apps → PSP Wireless Pad → Uninstall**.
3. Your saved profiles, mappings, and preferences remain in `%APPDATA%\PSP Wireless Pad\`. Delete that folder manually only if you want a full clean reset.

### 8. Developer Build Instructions (Windows 10/11)

Prerequisites on the **build machine** only: Node.js 18+ and npm.

```powershell
cd desktop-host
npm install                 # Installs ws, electron, electron-builder (vigemclient is optional)
npm run desktop:dev         # Run Electron desktop app in development mode
npm run build:prod          # Regenerate brand icons (.ico/.png) and verify packaging config
npm test                    # Run Stage 5, 6, and 7 automated tests
npm run build:win:portable  # Build release\PSP-Wireless-Pad-Portable-1.0.0.exe
npm run build:win:installer # Build release\PSP-Wireless-Pad-Setup-1.0.0.exe
npm run build:win           # Verify + build both NSIS installer and portable .exe
```

You can also double-click `build-windows.bat` inside `desktop-host/` on Windows.

### 9. Code Signing & Update Readiness

- Automatic updates from unverified sources are **disabled** (`publish: null`).
- Future auto-update support requires an HTTPS release feed, SHA-512 checksum verification, and explicit user approval before downloading or installing.
- Set `CSC_LINK` and `CSC_KEY_PASSWORD` (or use Azure Trusted Signing) with an OV/EV code-signing certificate when building public releases to avoid Microsoft Defender SmartScreen warnings.


