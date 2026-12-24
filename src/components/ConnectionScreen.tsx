import {
  AlertTriangle,
  Check,
  Copy,
  Laptop,
  Plug,
  Radio,
  ShieldCheck,
  Unplug,
  Wifi,
  X,
} from 'lucide-react';
import { useState } from 'react';
import {
  buildWebSocketUrl,
  isMixedContentBlocked,
  isValidHostInput,
  isValidPin,
  isValidPort,
  type ConnectionConfig,
} from '../engine/protocol';
import {
  ALL_PSP_BUTTONS,
  type ConnectionStatus,
  type ControllerSettings,
  type ControllerState,
  type TransportTelemetry,
} from '../engine/types';

export type ConnectionTab = 'connect' | 'dashboard' | 'setup';

interface ConnectionScreenProps {
  isOpen: boolean;
  initialTab?: ConnectionTab;
  settings: ControllerSettings;
  connectionStatus: ConnectionStatus;
  telemetry: TransportTelemetry;
  controllerState: ControllerState;
  onUpdateSetting: <K extends keyof ControllerSettings>(
    key: K,
    value: ControllerSettings[K]
  ) => void;
  onConnect: (config: ConnectionConfig) => void;
  onDisconnect: () => void;
  onUseLocalMode: () => void;
  onClose: () => void;
}

const STATUS_BADGE: Record<
  ConnectionStatus,
  { label: string; dot: string; text: string }
> = {
  local: { label: 'Local Mode', dot: 'bg-[#5fa8ff]', text: 'text-[#b5c4de]' },
  connecting: {
    label: 'Connecting',
    dot: 'bg-[#f0b956]',
    text: 'text-[#f0cf8b]',
  },
  pairing: { label: 'Pairing PIN', dot: 'bg-[#f0b956]', text: 'text-[#f0cf8b]' },
  connected: { label: 'Connected', dot: 'bg-[#2fd4a2]', text: 'text-[#8ce7c9]' },
  reconnecting: {
    label: 'Reconnecting',
    dot: 'bg-[#f0b956]',
    text: 'text-[#f0cf8b]',
  },
  timeout: { label: 'Timed Out', dot: 'bg-[#f0636e]', text: 'text-[#f5a3aa]' },
  auth_failed: {
    label: 'Auth Failed',
    dot: 'bg-[#f0636e]',
    text: 'text-[#f5a3aa]',
  },
  disconnected: {
    label: 'Disconnected',
    dot: 'bg-[#7d889d]',
    text: 'text-[#9aa5b8]',
  },
  error: { label: 'Error', dot: 'bg-[#f0636e]', text: 'text-[#f5a3aa]' },
};

const FIREWALL_CMD =
  'New-NetFirewallRule -DisplayName "PSP Wireless Pad Host" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8765 -Profile Private';

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      className="inline-flex items-center gap-1.5 rounded-md border border-[#303848] bg-[#1a1f28] px-2.5 py-1 text-[11px] font-medium text-[#c5cede] hover:bg-[#232a36] transition shrink-0 cursor-pointer"
    >
      {copied ? (
        <>
          <Check className="h-3.5 w-3.5 text-[#2fd4a2]" />
          <span>Copied</span>
        </>
      ) : (
        <>
          <Copy className="h-3.5 w-3.5" />
          <span>{label}</span>
        </>
      )}
    </button>
  );
}

export function ConnectionScreen({
  isOpen,
  initialTab = 'connect',
  settings,
  connectionStatus,
  telemetry,
  controllerState,
  onUpdateSetting,
  onConnect,
  onDisconnect,
  onUseLocalMode,
  onClose,
}: ConnectionScreenProps) {
  const [tab, setTab] = useState<ConnectionTab>(initialTab);
  // Keep pairing PIN strictly in memory (never saved to localStorage)
  const [pin, setPin] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  if (!isOpen) return null;

  const badge = STATUS_BADGE[connectionStatus];
  const mixedContent = isMixedContentBlocked(settings.hostProtocol);
  const wsUrlPreview = buildWebSocketUrl({
    protocol: settings.hostProtocol,
    host: settings.hostIp || '192.168.1.100',
    port: settings.hostPort || 8765,
  });

  const isBusy =
    connectionStatus === 'connecting' ||
    connectionStatus === 'pairing' ||
    connectionStatus === 'reconnecting';
  const isConnected = connectionStatus === 'connected';

  const handleSubmitConnect = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!isValidHostInput(settings.hostIp)) {
      setFormError('Enter a valid IPv4 address (e.g. 192.168.1.42) or hostname.');
      return;
    }
    if (!isValidPort(settings.hostPort)) {
      setFormError('Port must be a number between 1 and 65535.');
      return;
    }
    if (!isValidPin(pin)) {
      setFormError('Enter the 6-digit pairing PIN displayed on the Windows host.');
      return;
    }

    onConnect({
      protocol: settings.hostProtocol,
      host: settings.hostIp.trim(),
      port: settings.hostPort,
      pin: pin.trim(),
      deviceName: settings.deviceName.trim() || 'Android PSP Pad',
    });
  };

  const dotX = 50 + controllerState.analog.x * 38;
  const dotY = 50 + controllerState.analog.y * 38;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-5 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Wireless Connection"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[94dvh] w-full max-w-2xl flex-col rounded-2xl border border-[#2a313f] bg-[#13161c] shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#222834] px-5 py-3.5 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <Wifi className="h-4.5 w-4.5 text-[#5fa8ff] shrink-0" />
            <h2 className="text-base font-semibold text-[#e8ecf2] truncate">
              Wireless Connection
            </h2>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:flex items-center gap-2 text-xs font-medium">
              <span className={`h-2 w-2 rounded-full ${badge.dot}`} />
              <span className={badge.text}>{badge.label}</span>
              {telemetry.latencyMs !== null && isConnected && (
                <span className="font-mono tabular-nums text-[#cfd7e6]">
                  · {telemetry.latencyMs} ms
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close connection screen"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-[#8e99ad] hover:bg-[#1f2530] hover:text-[#e8ecf2] transition cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Navigation tabs */}
        <div className="flex items-center gap-1 border-b border-[#222834] bg-[#0f1217] px-5 py-2 shrink-0 overflow-x-auto">
          {(
            [
              { id: 'connect', label: 'Host Pairing' },
              { id: 'dashboard', label: 'Test Dashboard' },
              { id: 'setup', label: 'Windows Setup' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={[
                'rounded-lg px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition cursor-pointer',
                tab === item.id
                  ? 'bg-[#232935] text-[#e8ecf2]'
                  : 'text-[#848fa3] hover:text-[#c7d0df]',
              ].join(' ')}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="settings-scroll flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {tab === 'connect' && (
            <>
              {/* Live status & latency summary strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 rounded-xl border border-[#232936] bg-[#0e1116] p-3.5">
                <div>
                  <div className="text-[11px] text-[#7c879b]">Status</div>
                  <div className={`mt-1 flex items-center gap-1.5 text-xs font-semibold ${badge.text}`}>
                    <span className={`h-2 w-2 rounded-full shrink-0 ${badge.dot}`} />
                    <span className="truncate">
                      {connectionStatus === 'reconnecting' && telemetry.reconnectAttempt > 0
                        ? `Retry #${telemetry.reconnectAttempt}`
                        : badge.label}
                    </span>
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#7c879b]">Latency (RTT)</div>
                  <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#e8ecf2]">
                    {telemetry.latencyMs !== null && isConnected
                      ? `${telemetry.latencyMs} ms`
                      : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#7c879b]">Avg / Min</div>
                  <div className="mt-1 font-mono text-xs font-medium tabular-nums text-[#b5bfd1]">
                    {telemetry.avgLatencyMs !== null && isConnected
                      ? `${telemetry.avgLatencyMs} / ${telemetry.minLatencyMs} ms`
                      : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#7c879b]">Packets Sent</div>
                  <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#e8ecf2]">
                    {telemetry.packetsSent}
                  </div>
                </div>
              </div>

              {mixedContent && (
                <div className="flex items-start gap-2.5 rounded-xl border border-[#5f4a1f] bg-[#1e1910] px-3.5 py-2.5 text-xs leading-relaxed text-[#f0cf8b]">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-[#f0b956]" />
                  <span>
                    This page is served over <strong>HTTPS</strong>, so browsers
                    block direct <code>ws://</code> LAN connections. Switch to{' '}
                    <strong>wss://</strong> (with a TLS proxy) or run the web
                    controller from a local HTTP origin on Wi-Fi/hotspot.
                  </span>
                </div>
              )}

              {(formError || telemetry.lastError) && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-[#5f2a30] bg-[#211316] px-3.5 py-2.5 text-xs leading-relaxed text-[#f5b0b6]"
                >
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-[#f0636e]" />
                  <span>{formError || telemetry.lastError}</span>
                </div>
              )}

              {/* Pairing Form */}
              <form onSubmit={handleSubmitConnect} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-3">
                    <label
                      htmlFor="conn-protocol"
                      className="block text-xs font-medium text-[#9aa5b8] mb-1.5"
                    >
                      Protocol
                    </label>
                    <select
                      id="conn-protocol"
                      value={settings.hostProtocol}
                      onChange={(e) =>
                        onUpdateSetting(
                          'hostProtocol',
                          e.target.value === 'wss' ? 'wss' : 'ws'
                        )
                      }
                      className="w-full rounded-lg border border-[#2e3545] bg-[#0f1217] px-3 py-2.5 font-mono text-xs text-[#e8ecf2] focus:border-[#5fa8ff] focus:outline-none"
                    >
                      <option value="ws">ws:// (LAN)</option>
                      <option value="wss">wss:// (TLS)</option>
                    </select>
                  </div>

                  <div className="sm:col-span-6">
                    <label
                      htmlFor="conn-ip"
                      className="block text-xs font-medium text-[#9aa5b8] mb-1.5"
                    >
                      Host IP Address
                    </label>
                    <input
                      id="conn-ip"
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      value={settings.hostIp}
                      onChange={(e) => onUpdateSetting('hostIp', e.target.value)}
                      placeholder="192.168.1.42"
                      className="w-full rounded-lg border border-[#2e3545] bg-[#0f1217] px-3 py-2.5 font-mono text-sm text-[#e8ecf2] placeholder-[#556074] focus:border-[#5fa8ff] focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label
                      htmlFor="conn-port"
                      className="block text-xs font-medium text-[#9aa5b8] mb-1.5"
                    >
                      Port
                    </label>
                    <input
                      id="conn-port"
                      type="number"
                      min={1}
                      max={65535}
                      value={settings.hostPort}
                      onChange={(e) =>
                        onUpdateSetting(
                          'hostPort',
                          parseInt(e.target.value, 10) || 8765
                        )
                      }
                      className="w-full rounded-lg border border-[#2e3545] bg-[#0f1217] px-3 py-2.5 font-mono text-sm tabular-nums text-[#e8ecf2] focus:border-[#5fa8ff] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="conn-pin"
                      className="block text-xs font-medium text-[#9aa5b8] mb-1.5"
                    >
                      Pairing PIN (6 digits)
                    </label>
                    <input
                      id="conn-pin"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      value={pin}
                      onChange={(e) =>
                        setPin(e.target.value.replace(/\D/g, '').slice(0, 6))
                      }
                      placeholder="000000"
                      className="w-full rounded-lg border border-[#2e3545] bg-[#0f1217] px-3 py-2.5 font-mono text-sm tracking-[0.28em] text-[#e8ecf2] placeholder-[#4a5468] focus:border-[#5fa8ff] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="conn-device"
                      className="block text-xs font-medium text-[#9aa5b8] mb-1.5"
                    >
                      Device Name
                    </label>
                    <input
                      id="conn-device"
                      type="text"
                      maxLength={32}
                      value={settings.deviceName}
                      onChange={(e) =>
                        onUpdateSetting('deviceName', e.target.value)
                      }
                      placeholder="Android PSP Pad"
                      className="w-full rounded-lg border border-[#2e3545] bg-[#0f1217] px-3 py-2.5 text-sm text-[#e8ecf2] placeholder-[#556074] focus:border-[#5fa8ff] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] text-[#7c879b]">
                  <span className="truncate font-mono">{wsUrlPreview}</span>
                  <span className="inline-flex items-center gap-1 shrink-0 ml-2 text-[#8f9cb2]">
                    <ShieldCheck className="h-3.5 w-3.5 text-[#5fa8ff]" />
                    PIN kept in memory only
                  </span>
                </div>

                {/* Action buttons */}
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  {isConnected || isBusy ? (
                    <button
                      type="button"
                      onClick={onDisconnect}
                      className="inline-flex flex-1 sm:flex-none items-center justify-center gap-2 rounded-lg border border-[#5f2a30] bg-[#2a171a] px-5 py-2.5 text-sm font-medium text-[#f5b0b6] hover:bg-[#361e22] transition cursor-pointer"
                    >
                      <Unplug className="h-4 w-4" />
                      <span>{isBusy ? 'Cancel & Disconnect' : 'Disconnect'}</span>
                    </button>
                  ) : (
                    <button
                      type="submit"
                      className="inline-flex flex-1 sm:flex-none items-center justify-center gap-2 rounded-lg bg-[#2e6fd6] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#3a7ce4] transition cursor-pointer"
                    >
                      <Plug className="h-4 w-4" />
                      <span>Connect to Host</span>
                    </button>
                  )}

                  {telemetry.mode === 'websocket' && (
                    <button
                      type="button"
                      onClick={onUseLocalMode}
                      className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#303848] bg-[#1a1f28] px-4 py-2.5 text-sm font-medium text-[#cfd7e6] hover:bg-[#232a36] transition cursor-pointer"
                    >
                      <Radio className="h-4 w-4" />
                      <span>Switch to Local Mode</span>
                    </button>
                  )}
                </div>
              </form>

              <p className="border-t border-[#202631] pt-3 text-xs leading-relaxed text-[#7c879b]">
                Connected host:{' '}
                <strong className="text-[#b8c2d4]">
                  {telemetry.hostName || 'None'}
                </strong>{' '}
                · Input bridge:{' '}
                <strong className="text-[#dce3ef]">
                  {telemetry.bridgeStatus === 'ready'
                    ? 'Active (Windows SendInput)'
                    : telemetry.bridgeStatus === 'starting'
                    ? 'Starting helper'
                    : telemetry.bridgeStatus === 'emergency_stopped'
                    ? 'Emergency stopped'
                    : telemetry.bridgeStatus === 'unavailable'
                    ? 'Unavailable (non-Windows OS)'
                    : telemetry.bridgeStatus === 'error'
                    ? 'Error (check host dashboard)'
                    : telemetry.bridgeStatus === 'disabled'
                    ? 'Disabled (enable on host dashboard)'
                    : 'Waiting for host'}
                </strong>
                . Enable/disable injection and Emergency Stop on{' '}
                <span className="font-mono text-[#b8c2d4]">
                  http://localhost:{settings.hostPort}
                </span>
                .
              </p>
            </>
          )}

          {tab === 'dashboard' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#8f9bb0]">
                <span>
                  Active transport:{' '}
                  <strong className="text-[#e8ecf2]">
                    {telemetry.mode === 'websocket'
                      ? `WebSocket (${settings.hostIp}:${settings.hostPort})`
                      : 'Local Loopback (no network)'}
                  </strong>
                </span>
                <span className="font-mono tabular-nums">
                  Seq #{controllerState.sequence} · Mask 0x
                  {controllerState.buttonMask.toString(16).toUpperCase().padStart(4, '0')}
                </span>
              </div>

              {/* All 12 PSP button states */}
              <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                {ALL_PSP_BUTTONS.map((btn) => {
                  const active = controllerState.buttons.has(btn);
                  return (
                    <div
                      key={btn}
                      className={[
                        'rounded-lg border px-2 py-2.5 text-center font-mono text-[11px] font-semibold transition-colors',
                        active
                          ? 'border-[#5fa8ff] bg-[#1f2f47] text-white'
                          : 'border-[#232936] bg-[#0e1116] text-[#6d788c]',
                      ].join(' ')}
                    >
                      {btn}
                    </div>
                  );
                })}
              </div>

              {/* Analog X/Y scope */}
              <div className="flex items-center justify-between gap-4 rounded-xl border border-[#232936] bg-[#0e1116] p-4">
                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-[#b8c2d4]">
                    Analog Joystick Output
                  </div>
                  <div className="font-mono text-sm tabular-nums text-[#e8ecf2]">
                    X: {controllerState.analog.x >= 0 ? '+' : ''}
                    {controllerState.analog.x.toFixed(3)}{' '}
                    <span className="text-[#3e485b]">|</span> Y:{' '}
                    {controllerState.analog.y >= 0 ? '+' : ''}
                    {controllerState.analog.y.toFixed(3)}
                  </div>
                  <div className="text-xs text-[#7c879b]">
                    All held buttons and analog axes automatically reset to
                    neutral when disconnected or timed out.
                  </div>
                </div>
                <div className="relative h-20 w-20 shrink-0 rounded-full border border-[#2c3445] bg-[#12161d]">
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-2 top-1/2 h-px bg-[#222936]"
                  />
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-2 left-1/2 w-px bg-[#222936]"
                  />
                  <span
                    aria-hidden="true"
                    style={{
                      left: `${dotX}%`,
                      top: `${dotY}%`,
                      transform: 'translate(-50%, -50%)',
                    }}
                    className={[
                      'absolute h-3 w-3 rounded-full',
                      controllerState.analog.active
                        ? 'bg-[#5fa8ff] shadow-[0_0_10px_rgba(95,168,255,0.8)]'
                        : 'bg-[#556074]',
                    ].join(' ')}
                  />
                </div>
              </div>

              <div className="rounded-xl border border-[#232936] bg-[#0e1116] p-3.5 text-xs leading-relaxed text-[#929eb2]">
                On your Windows PC, open{' '}
                <strong className="font-mono text-[#e8ecf2]">
                  http://localhost:{settings.hostPort}
                </strong>{' '}
                to view the live desktop-side Connection Testing Dashboard with
                incoming packet rate, button highlights, and event history.
              </div>
            </div>
          )}

          {tab === 'setup' && (
            <div className="space-y-4 text-xs leading-relaxed text-[#b2bccf]">
              <div className="flex items-start gap-3 rounded-xl border border-[#232936] bg-[#0e1116] p-3.5">
                <Laptop className="h-4.5 w-4.5 text-[#5fa8ff] shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-semibold text-[#e8ecf2]">
                    1. Start the Node.js Desktop Host on Windows
                  </div>
                  <p className="mt-1 text-[#8f9bb0]">
                    Install Node.js 18 LTS or newer, open PowerShell inside the{' '}
                    <code className="text-[#dce3ef]">desktop-host</code> folder,
                    and run:
                  </p>
                  <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-[#222834] bg-[#0b0d11] px-3 py-2 font-mono text-[11px] text-[#e8ecf2]">
                    <span className="truncate">npm install && npm start</span>
                    <CopyButton text="npm install && npm start" label="Copy" />
                  </div>
                  <p className="mt-1.5 text-[#7c879b]">
                    Or double-click <code className="text-[#c5cede]">start-windows.bat</code>.
                    The terminal prints your local IPv4 address and a random
                    6-digit Pairing PIN.
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-[#232936] bg-[#0e1116] p-3.5">
                <div className="text-sm font-semibold text-[#e8ecf2]">
                  2. Allow Port 8765 in Windows Firewall (One-Time)
                </div>
                <p className="mt-1 text-[#8f9bb0]">
                  If your phone times out connecting over Wi-Fi or hotspot, run
                  this in an <strong>Administrator PowerShell</strong>:
                </p>
                <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-[#222834] bg-[#0b0d11] px-3 py-2 font-mono text-[11px] text-[#e8ecf2]">
                  <span className="truncate">{FIREWALL_CMD}</span>
                  <CopyButton text={FIREWALL_CMD} label="Copy" />
                </div>
              </div>

              <div className="rounded-xl border border-[#232936] bg-[#0e1116] p-3.5 space-y-1.5">
                <div className="text-sm font-semibold text-[#e8ecf2]">
                  3. Wi-Fi or Android Mobile Hotspot
                </div>
                <p className="text-[#8f9bb0]">
                  <strong className="text-[#dce3ef]">Home Wi-Fi:</strong> Connect
                  both devices to the same router (disable AP/client isolation if
                  enabled) and enter the PC&apos;s{' '}
                  <code className="text-[#dce3ef]">192.168.x.x</code> IP.
                </p>
                <p className="text-[#8f9bb0]">
                  <strong className="text-[#dce3ef]">Android Hotspot:</strong>{' '}
                  Enable Mobile Hotspot on your Android phone, connect your
                  Windows PC to it, and use the Hotspot IPv4 shown by the host
                  terminal (often <code className="text-[#dce3ef]">192.168.43.x</code>).
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[#222834] bg-[#0f1217] px-5 py-3 shrink-0">
          <span className="text-xs text-[#7c879b]">
            PPSSPP remains a separate Windows application.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#e8ecf2] px-5 py-2 text-xs font-semibold text-[#0c0e12] hover:bg-white transition cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
