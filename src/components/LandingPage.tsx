import {
  ArrowRight,
  Check,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  Gamepad2,
  Monitor,
  Smartphone,
} from 'lucide-react';
import { useState } from 'react';
import heroSetupImg from '../assets/images/hero_psp_wireless_setup_1798112455543.jpg';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface LandingPageProps {
  onOpenController: () => void;
  onOpenConnection: () => void;
}

interface CopyBlockProps {
  label: string;
  command: string;
  note?: string;
}

function CopyCommandBlock({ label, command, note }: CopyBlockProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback selection ignored silently when clipboard permission is unavailable
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-medium text-[#b5c0d4]">{label}</span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-[#9fb2cf] hover:bg-[#1c222e] hover:text-white transition whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5fa8ff]"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-[#2fd4a2]" />
              <span className="text-[#8ce7c9]">Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto rounded-lg border border-[#232a38] bg-[#0a0c10] px-3.5 py-2.5 font-mono text-xs leading-relaxed text-[#dce5f5] select-text">
        {command}
      </pre>
      {note && <p className="text-xs leading-relaxed text-[#7f8a9f]">{note}</p>}
    </div>
  );
}

const STEPS = [
  {
    num: '01',
    title: 'Prepare your Windows PC',
    detail:
      'Run the PSP Wireless Pad desktop host on Windows 10 or 11 (or build the standalone installer with build-windows.bat). It starts on port 8765 and displays your local IP and 6-digit pairing PIN.',
  },
  {
    num: '02',
    title: 'Open or install on your phone',
    detail:
      'Load this page on your Android phone connected to the same Wi-Fi or mobile hotspot. Install it to your home screen for fullscreen landscape play with no browser bars.',
  },
  {
    num: '03',
    title: 'Pair with the 6-digit PIN',
    detail:
      'Tap Open Controller, open the connection panel, enter your PC IP address, port 8765, and the 6-digit PIN shown on the desktop dashboard. Inputs stay disabled until you approve injection.',
  },
  {
    num: '04',
    title: 'Map controls in PPSSPP',
    detail:
      'Follow the desktop PPSSPP Setup Wizard for either zero-driver Keyboard Mode or optional Virtual Gamepad XInput mode, then start playing with low-latency multitouch controls.',
  },
];

const FAQ_ITEMS = [
  {
    q: 'My phone cannot connect to the Windows host.',
    a: 'Make sure both devices are on the same home Wi-Fi or Android Mobile Hotspot (with client isolation turned off). Run the Private-network firewall command in the Windows Setup section to allow TCP port 8765 without opening Public networks.',
  },
  {
    q: 'Do I need to install a kernel driver to play?',
    a: 'No. Keyboard Mode uses the built-in Windows SendInput bridge and works without installing extra drivers. ViGEmBus v1.22.0 is only needed if you want optional true 360-degree XInput analog steering.',
  },
  {
    q: 'How do I get the PSP-Wireless-Pad-Setup-1.0.0.exe installer?',
    a: 'Download the Windows Host package (.zip) above, extract it on Windows 10/11, and double-click build-windows.bat to generate PSP-Wireless-Pad-Setup-1.0.0.exe — or push this project to GitHub and run the included "Build Windows Installer" workflow to compile the .exe automatically in the cloud.',
  },
  {
    q: 'How do I prevent accidental touches or stuck buttons?',
    a: 'Launching the controller locks scroll, zoom, and text selection automatically. On the PC host, disconnecting, timing out, quitting, or clicking Emergency Stop immediately releases every held key and centers the analog stick.',
  },
];

export function LandingPage({
  onOpenController,
  onOpenConnection,
}: LandingPageProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [urlCopied, setUrlCopied] = useState(false);
  const [installNote, setInstallNote] = useState<string | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const appUrl =
    typeof window !== 'undefined' ? window.location.origin : '';

  const handleInstallPhoneApp = async () => {
    setInstallNote(null);
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        setInstallNote(
          'Install prompt dismissed. You can install anytime from your browser menu.'
        );
      }
      return;
    }
    if (isIOS) {
      setInstallNote(
        'On iPhone or iPad, tap the Share button in Safari, then choose Add to Home Screen.'
      );
      return;
    }
    if (isInstalled) {
      setInstallNote('PSP Wireless Pad is already installed on this device.');
      return;
    }
    setInstallNote(
      'Open your browser menu (⋮ in Chrome or Edge on Android) and tap "Install app" or "Add to Home screen".'
    );
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(appUrl);
      setUrlCopied(true);
      window.setTimeout(() => setUrlCopied(false), 1800);
    } catch {
      setInstallNote('Copy the address directly from your browser bar.');
    }
  };

  return (
    <div className="min-h-screen bg-[#0c0e12] text-[#e8ecf2] selection:bg-[#2e6fd6]/40 selection:text-white">
      {/* Top Bar Contract: exactly 3 zones (Wordmark — 4 nav links — 1 primary CTA) */}
      <header className="sticky top-0 z-30 border-b border-[#1d222e] bg-[#0c0e12]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-8 px-5 py-3.5 sm:px-8">
          <a
            href="#overview"
            className="text-base font-semibold tracking-tight text-white whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#5fa8ff]"
          >
            PSP Wireless Pad
          </a>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#9aa5b8]"
          >
            <a
              href="#overview"
              className="hover:text-white hover:underline underline-offset-4 decoration-[#3b475c] transition whitespace-nowrap shrink-0"
            >
              Overview
            </a>
            <a
              href="#how-it-works"
              className="hover:text-white hover:underline underline-offset-4 decoration-[#3b475c] transition whitespace-nowrap shrink-0"
            >
              How It Works
            </a>
            <a
              href="#windows-setup"
              className="hover:text-white hover:underline underline-offset-4 decoration-[#3b475c] transition whitespace-nowrap shrink-0"
            >
              Windows Setup
            </a>
            <a
              href="#phone-app"
              className="hover:text-white hover:underline underline-offset-4 decoration-[#3b475c] transition whitespace-nowrap shrink-0"
            >
              Phone App
            </a>
          </nav>

          <button
            type="button"
            onClick={onOpenController}
            className="inline-flex items-center justify-center rounded-lg bg-[#2e6fd6] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#3b7be0] active:scale-[0.98] transition whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5fa8ff]"
          >
            Open Controller
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-[1200px] px-5 sm:px-8">
        {/* Hero Section */}
        <section
          id="overview"
          className="pt-12 pb-12 sm:pt-16 sm:pb-16 lg:pt-20 lg:pb-20"
        >
          <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="flex flex-col justify-center lg:col-span-6">
              <p className="text-xs font-medium text-[#8fa2bf] tracking-wide">
                Android PWA · Windows 10/11 · Local Wi-Fi &amp; Hotspot · v1.0.0
              </p>
              <h1
                className="mt-4 font-semibold tracking-tight text-white"
                style={{
                  fontSize: 'clamp(2.2rem, 4.1vw, 3.6rem)',
                  lineHeight: 1.08,
                  textWrap: 'balance',
                }}
              >
                Turn your phone into a wireless PSP controller
              </h1>
              <p className="mt-5 max-w-[54ch] text-base leading-relaxed text-[#a4b0c4]">
                Play PPSSPP on Windows using low-latency multitouch controls, an
                analog stick, haptic feedback, and secure 6-digit PIN pairing
                over your home network — no cables or cloud accounts required.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={onOpenController}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#2e6fd6] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#3b7be0] active:scale-[0.98] transition whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5fa8ff]"
                >
                  <Gamepad2 className="h-4 w-4 shrink-0" />
                  <span>Open Controller</span>
                </button>
                <a
                  href="#windows-setup"
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-[#2a3242] bg-[#13171f] px-5 py-2.5 text-sm font-medium text-[#d4ddec] hover:border-[#3c485e] hover:bg-[#1a202b] hover:text-white transition whitespace-nowrap shrink-0"
                >
                  <span>Windows Setup Guide</span>
                  <ArrowRight className="h-4 w-4 shrink-0" />
                </a>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[240px] overflow-hidden rounded-2xl border border-[#232a38] bg-[#13161d]">
                {heroImgFailed ? (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-[radial-gradient(ellipse_at_50%_40%,#1c2434_0%,#0f1218_80%)] p-8 text-center">
                    <div className="flex items-center gap-4 text-[#6d82a3]">
                      <Smartphone className="h-10 w-10" />
                      <Monitor className="h-12 w-12" />
                    </div>
                    <p className="text-sm font-medium text-[#cbd5e6]">
                      Android controller paired directly with your Windows host
                    </p>
                  </div>
                ) : (
                  <img
                    src={heroSetupImg}
                    alt="Minimalist matte-black smartphone placed horizontally in front of a dark Windows laptop on a slate desk"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="h-full w-full object-cover aspect-[16/9] lg:aspect-auto"
                  />
                )}
              </div>
            </div>
          </div>

          {/* 4-column summary strip directly below hero */}
          <div className="mt-12 grid grid-cols-1 gap-6 border-t border-[#1e2430] pt-8 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <p className="text-xs font-mono tabular-nums text-[#7f8ca3]">01</p>
              <h2 className="mt-1 text-sm font-semibold text-white">
                Zero-driver keyboard mode
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#8d98ac]">
                Works out of the box on Windows 10/11 via native SendInput with
                configurable key mappings.
              </p>
            </div>
            <div>
              <p className="text-xs font-mono tabular-nums text-[#7f8ca3]">02</p>
              <h2 className="mt-1 text-sm font-semibold text-white">
                Optional 360° analog mode
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#8d98ac]">
                Supports XInput virtual Xbox 360 controllers with deadzone,
                curve, and smoothing controls.
              </p>
            </div>
            <div>
              <p className="text-xs font-mono tabular-nums text-[#7f8ca3]">03</p>
              <h2 className="mt-1 text-sm font-semibold text-white">
                PIN-protected local link
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#8d98ac]">
                Random 6-digit pairing PIN, rate-limiting, automatic reconnect,
                and Emergency Stop safety.
              </p>
            </div>
            <div>
              <p className="text-xs font-mono tabular-nums text-[#7f8ca3]">04</p>
              <h2 className="mt-1 text-sm font-semibold text-white">
                Custom touch layouts
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#8d98ac]">
                Drag, resize, tune opacity, and save per-game profiles directly
                inside the phone controller.
              </p>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section
          id="how-it-works"
          className="border-t border-[#1e2430] py-16 sm:py-20"
        >
          <div className="max-w-2xl">
            <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
              How to get playing in four steps
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-[#9aa5b8] sm:text-base">
              Run the host on your Windows PC, open this controller on your
              Android phone, and pair over the same local network.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-x-10 gap-y-8 md:grid-cols-2">
            {STEPS.map((step) => (
              <div
                key={step.num}
                className="border-t border-[#232a38] pt-5"
              >
                <span className="font-mono text-xs tabular-nums text-[#5fa8ff]">
                  {step.num}
                </span>
                <h3 className="mt-1.5 text-base font-semibold text-white">
                  {step.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#9aa5b8]">
                  {step.detail}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Windows Setup & Desktop Host */}
        <section
          id="windows-setup"
          className="border-t border-[#1e2430] py-16 sm:py-20"
        >
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            <div className="rounded-2xl border border-[#232a38] bg-[#13161d] p-6 sm:p-8 lg:col-span-7">
              <div className="flex items-center gap-2.5 text-[#c8d4e8]">
                <Monitor className="h-5 w-5 shrink-0 text-[#5fa8ff]" />
                <h2 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">
                  Windows Desktop Setup
                </h2>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-[#9aa5b8]">
                Download{' '}
                <code className="font-mono text-xs text-[#c7d6ed]">
                  PSP-Wireless-Pad-Setup-1.0.0.exe
                </code>{' '}
                and double-click to install on Windows 10/11 — Node.js is
                bundled inside, so no terminal setup is required. A standalone
                portable <code className="font-mono text-xs text-[#c7d6ed]">.exe</code>{' '}
                and the full host source <code className="font-mono text-xs text-[#c7d6ed]">.zip</code>{' '}
                are also available below.
              </p>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <a
                  href="https://github.com/El-zoe/PSPWIRELESSPAD-/releases/download/v1.0.0/PSP-Wireless-Pad-Setup-1.0.0.exe"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#2e6fd6] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#3b7be0] active:scale-[0.98] transition whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5fa8ff]"
                >
                  <Download className="h-4 w-4 shrink-0" />
                  <span>Download Installer (.exe · 87.4 MB)</span>
                </a>
                <a
                  href="https://github.com/El-zoe/PSPWIRELESSPAD-/releases/download/v1.0.0/PSP-Wireless-Pad-Portable-1.0.0.exe"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[#2a3242] bg-[#171c25] px-4 py-2.5 text-sm font-medium text-[#dce5f5] hover:border-[#3c485e] hover:bg-[#202633] hover:text-white transition whitespace-nowrap shrink-0"
                >
                  <Download className="h-4 w-4 shrink-0" />
                  <span>Portable (.exe · 80.2 MB)</span>
                </a>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#7f8a9f]">
                <a
                  href="https://github.com/El-zoe/PSPWIRELESSPAD-/releases/tag/v1.0.0"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#7ab4ff] hover:text-[#a1cbff] hover:underline underline-offset-4 transition"
                >
                  <span>View v1.0.0 Release on GitHub</span>
                  <ExternalLink className="h-3 w-3 shrink-0" />
                </a>
                <a
                  href="/downloads/psp-wireless-pad-desktop-host-1.0.0.zip"
                  download="psp-wireless-pad-desktop-host-1.0.0.zip"
                  className="inline-flex items-center gap-1 text-[#9fb2cf] hover:text-white hover:underline underline-offset-4 transition"
                >
                  <span>Download Host Source (.zip · 155 KB)</span>
                </a>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#7f8a9f]">
                If Windows Defender SmartScreen shows a warning for the unsigned community build, click{' '}
                <strong className="text-[#c5d0e3]">More info</strong> →{' '}
                <strong className="text-[#c5d0e3]">Run anyway</strong>.
              </p>

              <div className="mt-6 space-y-5">
                <CopyCommandBlock
                  label="Option A: Build the .exe installer locally on Windows (requires Node.js 18+)"
                  command="cd desktop-host && npm install && npm run build:win"
                  note="Or extract the zip and double-click build-windows.bat. Outputs PSP-Wireless-Pad-Setup-1.0.0.exe and PSP-Wireless-Pad-Portable-1.0.0.exe to desktop-host\release\. (For zero-packaging play, double-click start-windows.bat.)"
                />
                <CopyCommandBlock
                  label="Option B: Publish a public one-click GitHub Release"
                  command="git tag v1.0.0 && git push origin v1.0.0"
                  note="The El-zoe/PSPWIRELESSPAD- workflow already builds automatically on every push to main. Pushing a v1.0.0 tag (or creating a v1.0.0 Release on GitHub) attaches both .exe files publicly so anyone can download without signing in."
                />
                <CopyCommandBlock
                  label="Private Windows Firewall rule (one-time if phone cannot reach PC)"
                  command='New-NetFirewallRule -DisplayName "PSP Wireless Pad Host" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8765 -Profile Private'
                  note="Applies only to Private home Wi-Fi or hotspot networks. Never expose the host to Public networks or disable Windows Defender Firewall."
                />
              </div>
            </div>

            <div className="flex flex-col justify-between gap-6 rounded-2xl border border-[#232a38] bg-[#13161d] p-6 sm:p-8 lg:col-span-5">
              <div>
                <h3 className="text-base font-semibold text-white">
                  Choose an input mode on Windows
                </h3>
                <div className="mt-4 space-y-4 text-sm leading-relaxed text-[#9aa5b8]">
                  <div className="border-t border-[#202736] pt-4">
                    <p className="font-semibold text-[#e8ecf2]">
                      Keyboard Mode (Default)
                    </p>
                    <p className="mt-1 text-xs leading-relaxed">
                      Zero extra drivers required. Uses Windows SendInput with
                      your mappings in{' '}
                      <code className="font-mono text-[#c7d6ed]">
                        key-mappings.json
                      </code>{' '}
                      and includes digital analog fallback.
                    </p>
                  </div>
                  <div className="border-t border-[#202736] pt-4">
                    <p className="font-semibold text-[#e8ecf2]">
                      Virtual Gamepad Mode (Optional)
                    </p>
                    <p className="mt-1 text-xs leading-relaxed">
                      Enables true 360° XInput analog steering. Requires
                      manually installing the final signed{' '}
                      <strong className="text-[#dce5f5]">
                        ViGEmBus v1.22.0
                      </strong>{' '}
                      driver and optional{' '}
                      <code className="font-mono text-[#c7d6ed]">
                        vigemclient
                      </code>{' '}
                      package. Note: ViGEmBus was archived in Nov 2023.
                    </p>
                    <a
                      href="https://github.com/nefarius/ViGEmBus/releases/tag/v1.22.0"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-medium text-[#7ab4ff] hover:text-[#a1cbff] hover:underline underline-offset-4 transition"
                    >
                      <span>Official ViGEmBus v1.22.0 release</span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                    </a>
                  </div>
                </div>
              </div>

              <div className="border-t border-[#202736] pt-4 text-xs leading-relaxed text-[#8894a8]">
                Safety defaults: input injection always starts disabled until
                you approve it locally, PPSSPP config files are never modified
                automatically, and Emergency Stop stays pinned at the top of
                the Windows dashboard.
              </div>
            </div>
          </div>
        </section>

        {/* Phone App Download / Install (PWA) */}
        <section
          id="phone-app"
          className="border-t border-[#1e2430] py-16 sm:py-20"
        >
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            <div className="rounded-2xl border border-[#232a38] bg-[#13161d] p-6 sm:p-8 lg:col-span-7">
              <div className="flex items-center gap-2.5">
                <Smartphone className="h-5 w-5 shrink-0 text-[#5fa8ff]" />
                <h2 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">
                  Android &amp; Phone App Install
                </h2>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-[#9aa5b8]">
                PSP Wireless Pad installs directly as a lightweight Progressive
                Web App (PWA) — no Play Store account or APK sideloading needed.
                Once installed on your phone, it launches fullscreen in
                landscape mode and caches assets for reliable startup.
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => void handleInstallPhoneApp()}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#2e6fd6] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#3b7be0] active:scale-[0.98] transition whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5fa8ff]"
                >
                  <Download className="h-4 w-4 shrink-0" />
                  <span>
                    {isInstalled
                      ? 'App Installed'
                      : isIOS
                        ? 'How to Install on iOS'
                        : 'Install Phone App'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyUrl()}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[#2a3242] bg-[#171c25] px-4 py-2.5 text-sm font-medium text-[#dce5f5] hover:border-[#3c485e] hover:bg-[#202633] transition whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {urlCopied ? (
                    <>
                      <Check className="h-4 w-4 text-[#2fd4a2]" />
                      <span className="text-[#8ce7c9]">URL Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" />
                      <span>Copy App Link</span>
                    </>
                  )}
                </button>
              </div>

              {installNote && (
                <p className="mt-4 text-xs leading-relaxed text-[#b9c8df]">
                  {installNote}
                </p>
              )}

              <ol className="mt-6 space-y-2 border-t border-[#202736] pt-5 text-xs leading-relaxed text-[#9aa5b8] list-decimal list-inside">
                <li>Open this link in Chrome or Edge on your Android phone.</li>
                <li>
                  Tap <strong className="text-[#e8ecf2]">Install Phone App</strong>{' '}
                  above, or open the browser menu and select{' '}
                  <strong className="text-[#e8ecf2]">Install app</strong> /{' '}
                  <strong className="text-[#e8ecf2]">Add to Home screen</strong>.
                </li>
                <li>
                  Rotate your phone to landscape, tap the connection status bar,
                  and pair with your PC&apos;s IP and 6-digit PIN.
                </li>
              </ol>
            </div>

            <div className="flex flex-col justify-between gap-6 rounded-2xl border border-[#232a38] bg-[#13161d] p-6 sm:p-8 lg:col-span-5">
              <div>
                <h3 className="text-base font-semibold text-white">
                  Jump straight into the controller
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#9aa5b8]">
                  Test every button, slide-chord, analog deadzone, custom layout
                  preset, and haptic buzz right in local mode — even before
                  setting up your Windows PC.
                </p>
                <div className="mt-6 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={onOpenController}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#e8ecf2] px-5 py-2.5 text-sm font-semibold text-[#0c0e12] hover:bg-white transition whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Gamepad2 className="h-4 w-4 shrink-0" />
                    <span>Launch Controller</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenConnection}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[#2a3242] px-4 py-2.5 text-sm font-medium text-[#d4ddec] hover:bg-[#1a202b] hover:text-white transition whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Open Pairing Screen
                  </button>
                </div>
              </div>

              <div className="border-t border-[#202736] pt-4 text-xs leading-relaxed text-[#8894a8]">
                Supported controls: 8-way D-Pad, Triangle / Circle / Cross /
                Square with slide-chords, L / R shoulders, Start / Select, and
                360° virtual analog stick.
              </div>
            </div>
          </div>
        </section>

        {/* Quiet Troubleshooting FAQ */}
        <section className="border-t border-[#1e2430] py-16 sm:py-20">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-semibold tracking-tight text-white">
              Common setup questions
            </h2>
          </div>

          <div className="mt-8 divide-y divide-[#1e2430] border-y border-[#1e2430]">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 py-4 text-left text-sm font-medium text-[#e8ecf2] hover:text-white transition cursor-pointer"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-[#7f8a9f] transition-transform duration-150 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="pb-4 max-w-[70ch] text-sm leading-relaxed text-[#9aa5b8]">
                      {item.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#1d222e] py-8">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-4 px-5 text-xs text-[#7f8a9f] sm:px-8">
          <span className="font-medium text-[#c5d0e3]">
            PSP Wireless Pad · v1.0.0
          </span>
          <div className="flex flex-wrap items-center gap-6">
            <a href="#overview" className="hover:text-white transition">
              Overview
            </a>
            <a href="#windows-setup" className="hover:text-white transition">
              Windows Setup
            </a>
            <a href="#phone-app" className="hover:text-white transition">
              Phone App
            </a>
            <button
              type="button"
              onClick={onOpenController}
              className="hover:text-white transition cursor-pointer"
            >
              Open Controller
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
