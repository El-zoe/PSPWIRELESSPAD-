# PSP Wireless Pad v1.0.0 — Windows Installer Guide

This guide walks you through installing and packaging **PSP Wireless Pad** on Windows 10 or Windows 11 **without typing terminal commands**.

---

## Choose Your Path

| Path | Who it is for | Needs Node.js? | Needs terminal? |
| :--- | :--- | :---: | :---: |
| **Path 1 — Install the `.exe`** | Players who already have `PSP-Wireless-Pad-Setup-1.0.0.exe` | **No** | **No** |
| **Path 2 — One-Click Windows Build** | Users downloading the `.zip` from the web landing page | Yes (LTS 18+ only to build; auto-offered) | **No** |
| **Path 3 — Cloud Build (GitHub Actions)** | Users who want GitHub's Windows build servers to compile the `.exe` | **No** | **No** |

---

## Path 1 — Install `PSP-Wireless-Pad-Setup-1.0.0.exe` (Recommended for Players)

1. Double-click **`PSP-Wireless-Pad-Setup-1.0.0.exe`**.
2. If **Windows Defender SmartScreen** shows *"Windows protected your PC"* (common for unsigned community builds):
   - Verify the file checksum matches `SHA256SUMS.txt` if provided.
   - Click **More info** → **Run anyway**.
3. Follow the installer wizard:
   - **Running App Check:** If an older copy is still open in the system tray, right-click the tray icon and choose **Exit Application** before continuing.
   - **Install Location:** Choose your preferred folder (default is per-user inside your Windows profile — no administrator password needed for the app itself).
   - **Shortcuts:** Desktop and Start Menu shortcuts are created automatically.
   - **Optional Private-Network Firewall Prompt:** The wizard asks if you want to allow incoming connections on **TCP port 8765** for **Private Wi-Fi / hotspot networks only**.
     - Public networks stay blocked.
     - Windows Defender Firewall stays enabled.
     - You can safely choose **No** if you only test locally or prefer to configure the firewall manually.
4. Click **Finish** to launch **PSP Wireless Pad** immediately.

> **Portable Edition:** If you prefer not to install, double-click **`PSP-Wireless-Pad-Portable-1.0.0.exe`** to run the desktop host straight from any folder.

---

## Path 2 — Build the Installer Yourself with One Double-Click (No Terminal)

1. Download **`psp-wireless-pad-desktop-host-1.0.0.zip`** from the PSP Wireless Pad landing page.
2. Right-click the `.zip` file → **Extract All…** → extract to a regular folder (for example, `C:\Users\<You>\Downloads\psp-wireless-pad`).
3. Open the extracted **`desktop-host`** folder and double-click **`build-windows.bat`**.
4. The automated PowerShell packager (`scripts\build-installer.ps1`) will handle everything step by step:
   - **Checks for Node.js 18+.** If it is missing, it offers to install Node.js LTS automatically via `winget` (or opens `https://nodejs.org/` so you can click the LTS installer).
   - **Installs dependencies** (`vigemclient` stays optional, so missing Visual Studio C++ Build Tools will never block packaging).
   - **Generates brand icons** (`.ico` / `.png`) and checks security invariants.
   - **Runs all automated tests** before packaging.
   - **Builds the Windows x64 installer & portable executable** with NSIS / `electron-builder`.
   - **Generates `SHA256SUMS.txt`** and automatically opens the **`release\`** folder in File Explorer.
5. Double-click **`release\PSP-Wireless-Pad-Setup-1.0.0.exe`** to install!

**Build outputs inside `desktop-host\release\`:**
- `PSP-Wireless-Pad-Setup-1.0.0.exe` — NSIS Windows x64 installer
- `PSP-Wireless-Pad-Portable-1.0.0.exe` — Standalone portable executable
- `SHA256SUMS.txt` — SHA-256 verification checksums for both executables
- `..\build-installer.log` — Full transcript log if anything ever fails

---

## Path 3 — Cloud Build via GitHub Actions (No Local Build Tools)

If you sync this project to a GitHub repository, `.github/workflows/build-windows-installer.yml` compiles the real Windows binaries on Microsoft's `windows-latest` runners:

1. Open your repository on **GitHub**.
2. Click the **Actions** tab.
3. Select **Build Windows Installer** on the left.
4. Click **Run workflow** → **Run workflow**.
5. Wait a few minutes for the green check mark, then open the run and download the **`PSP-Wireless-Pad-Windows-x64`** artifact.
6. Extract the downloaded `.zip` and double-click **`PSP-Wireless-Pad-Setup-1.0.0.exe`**.

*(Tagging a commit as `v1.0.0` also attaches the `.exe` installer and portable build to a GitHub Release automatically.)*

---

## First Launch & Pairing Your Android Phone

When **PSP Wireless Pad** opens for the first time, the built-in **8-Step Setup Wizard** guides you through:

1. **Welcome** — Overview and safety defaults (input injection starts **OFF** until you approve it).
2. **System Check** — Verifies Windows version, native `SendInput` helper availability, and port `8765`.
3. **Input Mode** — Choose **Keyboard Mode** (works immediately with PPSSPP) or **Virtual Gamepad Mode** (true analog stick).
4. **Driver Status** — Checks whether the optional **ViGEmBus** driver is installed.
   - *Important:* PSP Wireless Pad **never** installs kernel drivers automatically. For true analog Virtual Gamepad Mode, install **ViGEmBus v1.22.0** manually only if you want it.
5. **Connect Phone** — Make sure your Windows PC and Android phone are on the same **Private Wi-Fi** network or Android mobile hotspot, then enter the shown **Local IP**, **Port (8765)**, and **6-digit Pairing PIN** on your phone.
6. **Live Test** — Confirm button presses and stick movement appear on the desktop dashboard.
7. **PPSSPP Controls** — Follow the on-screen diagram to assign keys in **PPSSPP → Settings → Controls → Control mapping**. *(PPSSPP config files are never edited automatically.)*
8. **Finish** — Enable input injection when ready to play, and keep the **Emergency Stop** button handy.

---

## Verifying the Installer Checksum (Optional)

In PowerShell or File Explorer properties, compare the SHA-256 hash of `PSP-Wireless-Pad-Setup-1.0.0.exe` against the line inside `release\SHA256SUMS.txt`. A match confirms the file was not modified or corrupted.

---

## Troubleshooting

- **`build-windows.bat` says Node.js is missing:** Accept the automatic `winget` prompt (or install **LTS** from `https://nodejs.org/`), close the window, and double-click `build-windows.bat` again.
- **Installer build failed partway through:** Open `desktop-host\build-installer.log` in Notepad to see the exact step and message. Temporary internet drops during `npm install` are fixed by running `build-windows.bat` again.
- **SmartScreen warning on launch:** Expected for locally built unsigned executables. Always verify you downloaded or built the file yourself (and check `SHA256SUMS.txt`) before clicking **More info → Run anyway**.
- **Phone cannot connect on Wi-Fi / hotspot:**
  - Confirm your Windows network profile is set to **Private** (Windows Settings → Network & internet → Properties).
  - Verify both devices are on the same Wi-Fi network or hotspot (no guest isolation).
  - If you skipped the optional firewall prompt during setup, allow **TCP port 8765** on the **Private** profile only.
- **Virtual Gamepad Mode shows unavailable:** Keyboard Mode works out of the box. Install **ViGEmBus v1.22.0** manually if you want XInput analog stick support.
- **Upgrading to a newer version:** Run the new `PSP-Wireless-Pad-Setup-*.exe` after exiting the tray app. Your custom mappings, analog settings, layouts, and game profiles in `%APPDATA%\PSP Wireless Pad\` are automatically preserved.

---

## Uninstalling Cleanly

1. Open **Windows Settings → Apps → Installed apps**.
2. Find **PSP Wireless Pad 1.0.0** → click **⋯** → **Uninstall**.
3. The uninstaller removes the application, shortcuts, and the optional **Private-network TCP 8765** firewall rule created during setup.
4. Your saved user settings in **`%APPDATA%\PSP Wireless Pad\`** are kept safely in case you reinstall later. Delete that folder manually only if you want a full reset.

---

## Security Defaults Built Into the Installer

- **Per-user installation** — No administrator privileges needed for everyday use.
- **Strict firewall scoping** — Only offers an optional **Private**-profile rule for **TCP 8765**; Public networks remain blocked and Windows Firewall stays enabled.
- **No silent kernel drivers** — ViGEmBus is never downloaded or installed automatically.
- **No unverified auto-updates** — Auto-update publishing stays disabled (`publish: null`) until a signed HTTPS update feed is configured.
- **No telemetry or hidden terminal access** — The Electron window enforces `contextIsolation`, `sandbox`, strict CSP, and a single-instance lock.
