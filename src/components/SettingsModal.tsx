import { Move, RotateCcw, X } from 'lucide-react';
import { useState } from 'react';
import type { GameProfile } from '../engine/profiles';
import type {
  AnalogCurve,
  ConnectionStatus,
  ControllerSettings,
  InputUpdateRateHz,
  TransportTelemetry,
} from '../engine/types';
import { PWAInstallButton } from './PWAInstallButton';
import { PerformancePanel } from './PerformancePanel';
import { ProfilesPanel } from './ProfilesPanel';

export type SettingsTab = 'layout' | 'controls' | 'profiles' | 'performance' | 'connection';

interface SettingsModalProps {
  isOpen: boolean;
  initialTab?: SettingsTab;
  settings: ControllerSettings;
  connectionStatus: ConnectionStatus;
  hapticsSupported: boolean;
  packetsSent: number;
  telemetry: TransportTelemetry;
  onUpdate: <K extends keyof ControllerSettings>(
    key: K,
    value: ControllerSettings[K]
  ) => void;
  onReset: () => void;
  onOpenConnection: () => void;
  onOpenLayoutEditor: () => void;
  onApplyProfile: (profile: GameProfile) => void;
  onClose: () => void;
}

function SliderRow({
  label,
  valueLabel,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  valueLabel: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (next: number) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between text-sm">
        <span className="text-[#dce3ef] font-medium">{label}</span>
        <span className="font-mono text-xs tabular-nums text-[#8e99ad]">
          {valueLabel}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="pad-slider w-full"
      />
    </div>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  disabled = false,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={[
        'flex w-full items-center justify-between gap-4 py-2 text-left transition',
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer',
      ].join(' ')}
    >
      <div className="min-w-0">
        <div className="text-sm font-medium text-[#dce3ef]">{label}</div>
        <div className="text-xs text-[#7e899e]">{description}</div>
      </div>
      <span
        className={[
          'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors',
          checked
            ? 'bg-[#2e6fd6] border-[#4b8bf0]'
            : 'bg-[#1c212b] border-[#313847]',
        ].join(' ')}
      >
        <span
          className={[
            'inline-block h-4 w-4 rounded-full bg-[#e8ecf2] shadow-sm transition-transform',
            checked ? 'translate-x-6' : 'translate-x-1',
          ].join(' ')}
        />
      </span>
    </button>
  );
}

export function SettingsModal({
  isOpen,
  initialTab = 'layout',
  settings,
  connectionStatus,
  hapticsSupported,
  packetsSent,
  telemetry,
  onUpdate,
  onReset,
  onOpenConnection,
  onOpenLayoutEditor,
  onApplyProfile,
  onClose,
}: SettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>(initialTab);

  if (!isOpen) return null;

  const statusText: Record<ConnectionStatus, string> = {
    local: 'Local Mode (No network)',
    connecting: 'Connecting to desktop host...',
    pairing: 'Verifying 6-digit pairing PIN...',
    connected: 'Connected to desktop host',
    reconnecting: 'Reconnecting automatically...',
    timeout: 'Connection timed out',
    auth_failed: 'Pairing PIN rejected',
    disconnected: 'Disconnected',
    error: 'Connection error',
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-6 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Controller Settings"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-xl flex-col rounded-2xl border border-[#2a313f] bg-[#13161c] shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#222834] px-5 py-3.5 shrink-0">
          <h2 className="text-base font-semibold text-[#e8ecf2]">
            Controller Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#8e99ad] hover:bg-[#1f2530] hover:text-[#e8ecf2] transition cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Segmented tabs */}
        <div className="flex items-center gap-1 border-b border-[#222834] bg-[#0f1217] px-5 py-2 shrink-0 overflow-x-auto">
          {(
            [
              { id: 'layout', label: 'Layout' },
              { id: 'controls', label: 'Controls' },
              { id: 'profiles', label: 'Profiles' },
              { id: 'performance', label: 'Performance' },
              { id: 'connection', label: 'Connection' },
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

        {/* Scrollable content body */}
        <div className="settings-scroll flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {tab === 'layout' && (
            <>
              <SliderRow
                label="Global Control Size"
                valueLabel={`${Math.round(settings.globalScale * 100)}%`}
                value={settings.globalScale}
                min={0.7}
                max={1.3}
                step={0.02}
                onChange={(v) => onUpdate('globalScale', v)}
              />
              <SliderRow
                label="Control Opacity"
                valueLabel={`${Math.round(settings.controlOpacity * 100)}%`}
                value={settings.controlOpacity}
                min={0.3}
                max={1.0}
                step={0.02}
                onChange={(v) => onUpdate('controlOpacity', v)}
              />

              <div className="border-t border-[#202631] pt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <SliderRow
                  label="D-Pad Size"
                  valueLabel={`${Math.round(settings.dpadScale * 100)}%`}
                  value={settings.dpadScale}
                  min={0.75}
                  max={1.35}
                  step={0.05}
                  onChange={(v) => onUpdate('dpadScale', v)}
                />
                <SliderRow
                  label="Face Buttons Size"
                  valueLabel={`${Math.round(settings.faceScale * 100)}%`}
                  value={settings.faceScale}
                  min={0.75}
                  max={1.35}
                  step={0.05}
                  onChange={(v) => onUpdate('faceScale', v)}
                />
                <SliderRow
                  label="Analog Stick Size"
                  valueLabel={`${Math.round(settings.analogScale * 100)}%`}
                  value={settings.analogScale}
                  min={0.75}
                  max={1.35}
                  step={0.05}
                  onChange={(v) => onUpdate('analogScale', v)}
                />
                <SliderRow
                  label="Shoulder Triggers"
                  valueLabel={`${Math.round(settings.shoulderScale * 100)}%`}
                  value={settings.shoulderScale}
                  min={0.8}
                  max={1.3}
                  step={0.05}
                  onChange={(v) => onUpdate('shoulderScale', v)}
                />
              </div>

              <div className="border-t border-[#202631] pt-4">
                <div className="text-sm font-medium text-[#dce3ef] mb-2">
                  Left Cluster Layout
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onUpdate('leftLayout', 'dpad-top')}
                    className={[
                      'rounded-lg border px-3 py-2.5 text-xs font-medium transition cursor-pointer',
                      settings.leftLayout === 'dpad-top'
                        ? 'border-[#4b8bf0] bg-[#1d2a3d] text-[#e8ecf2]'
                        : 'border-[#2b3240] bg-[#171b23] text-[#8e99ad] hover:text-[#dce3ef]',
                    ].join(' ')}
                  >
                    Classic PSP (D-Pad Top)
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdate('leftLayout', 'analog-top')}
                    className={[
                      'rounded-lg border px-3 py-2.5 text-xs font-medium transition cursor-pointer',
                      settings.leftLayout === 'analog-top'
                        ? 'border-[#4b8bf0] bg-[#1d2a3d] text-[#e8ecf2]'
                        : 'border-[#2b3240] bg-[#171b23] text-[#8e99ad] hover:text-[#dce3ef]',
                    ].join(' ')}
                  >
                    Modern (Analog Top)
                  </button>
                </div>
              </div>

              <div className="border-t border-[#202631] pt-4 space-y-3">
                <ToggleRow
                  label="Use Custom Dragged Layout"
                  description="Enable per-button positions, sizes, and transparency across screen sizes"
                  checked={settings.useCustomLayout}
                  onChange={(v) => onUpdate('useCustomLayout', v)}
                />
                <button
                  type="button"
                  onClick={onOpenLayoutEditor}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#3a4a63] bg-[#192436] px-4 py-2.5 text-xs font-semibold text-[#dce7f8] hover:bg-[#22314a] transition cursor-pointer"
                >
                  <Move className="h-3.5 w-3.5 text-[#5fa8ff]" />
                  <span>Customize Layout (Drag, Resize &amp; Presets)</span>
                </button>
              </div>

              <ToggleRow
                label="Show Live Input Monitor"
                description="Display active buttons and analog X/Y vector in the center bay"
                checked={settings.showInputMonitor}
                onChange={(v) => onUpdate('showInputMonitor', v)}
              />
            </>
          )}

          {tab === 'controls' && (
            <>
              <ToggleRow
                label="Haptic Feedback"
                description={
                  hapticsSupported
                    ? 'Vibrate briefly when pressing buttons or engaging the analog nub'
                    : 'Not supported on this browser or device'
                }
                checked={settings.hapticsEnabled}
                disabled={!hapticsSupported}
                onChange={(v) => onUpdate('hapticsEnabled', v)}
              />

              <SliderRow
                label="Haptic Pulse Duration"
                valueLabel={`${settings.hapticDurationMs} ms`}
                value={settings.hapticDurationMs}
                min={6}
                max={35}
                step={1}
                onChange={(v) => onUpdate('hapticDurationMs', v)}
              />

              <div className="border-t border-[#202631] pt-4 space-y-5">
                <SliderRow
                  label="Analog Deadzone"
                  valueLabel={`${Math.round(settings.analogDeadzone * 100)}%`}
                  value={settings.analogDeadzone}
                  min={0}
                  max={0.35}
                  step={0.01}
                  onChange={(v) => onUpdate('analogDeadzone', v)}
                />
                <SliderRow
                  label="Analog Sensitivity"
                  valueLabel={`${settings.analogSensitivity.toFixed(2)}×`}
                  value={settings.analogSensitivity}
                  min={0.7}
                  max={1.6}
                  step={0.05}
                  onChange={(v) => onUpdate('analogSensitivity', v)}
                />
                <SliderRow
                  label="Analog Smoothing"
                  valueLabel={`${Math.round(settings.analogSmoothing * 100)}%`}
                  value={settings.analogSmoothing}
                  min={0}
                  max={0.8}
                  step={0.05}
                  onChange={(v) => onUpdate('analogSmoothing', v)}
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="cfg-curve"
                      className="block text-xs font-medium text-[#9aa5b8] mb-1.5"
                    >
                      Response Curve
                    </label>
                    <select
                      id="cfg-curve"
                      value={settings.analogCurve}
                      onChange={(e) =>
                        onUpdate('analogCurve', e.target.value as AnalogCurve)
                      }
                      className="w-full rounded-lg border border-[#2e3545] bg-[#0f1217] px-3 py-2 text-xs text-[#e8ecf2]"
                    >
                      <option value="linear">Linear (1:1)</option>
                      <option value="quadratic">Quadratic (smooth low end)</option>
                      <option value="cubic">Cubic (fine center)</option>
                      <option value="precision">Precision (x^1.65)</option>
                      <option value="aggressive">Aggressive (x^0.65)</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="cfg-rate"
                      className="block text-xs font-medium text-[#9aa5b8] mb-1.5"
                    >
                      Input Update Rate
                    </label>
                    <select
                      id="cfg-rate"
                      value={settings.updateRateHz}
                      onChange={(e) =>
                        onUpdate(
                          'updateRateHz',
                          parseInt(e.target.value, 10) as InputUpdateRateHz
                        )
                      }
                      className="w-full rounded-lg border border-[#2e3545] bg-[#0f1217] px-3 py-2 text-xs text-[#e8ecf2]"
                    >
                      <option value={30}>30 Hz (battery saver)</option>
                      <option value={60}>60 Hz</option>
                      <option value={120}>120 Hz (recommended)</option>
                      <option value={250}>250 Hz (lowest delay)</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="border-t border-[#202631] pt-3">
                <ToggleRow
                  label="Keyboard Testing Fallback"
                  description="Use Arrows/WASD, I/J/K/L, Q/E, Enter, Backspace on desktop"
                  checked={settings.keyboardFallback}
                  onChange={(v) => onUpdate('keyboardFallback', v)}
                />
              </div>
            </>
          )}

          {tab === 'profiles' && (
            <ProfilesPanel
              settings={settings}
              onApplyProfile={(profile) => {
                onApplyProfile(profile);
              }}
            />
          )}

          {tab === 'performance' && (
            <PerformancePanel settings={settings} telemetry={telemetry} />
          )}

          {tab === 'connection' && (
            <div className="space-y-5">
              <div className="rounded-xl border border-[#262d3b] bg-[#0f1218] p-4 space-y-2">
                <div className="flex items-center justify-between text-xs text-[#8a95a8]">
                  <span>Active Transport</span>
                  <span className="font-mono tabular-nums text-[#cfd7e6]">
                    {packetsSent} packets emitted
                  </span>
                </div>
                <div className="text-sm font-semibold text-[#e8ecf2]">
                  {statusText[connectionStatus]}
                </div>
                <p className="text-xs leading-relaxed text-[#7e899e]">
                  Switch seamlessly between Local Mode testing and a paired
                  WebSocket connection to the Node.js Windows desktop host.
                </p>
              </div>

              <button
                type="button"
                onClick={onOpenConnection}
                className="w-full rounded-lg bg-[#2e6fd6] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#3a7ce4] transition cursor-pointer"
              >
                Open Wireless Connection & Pairing Screen
              </button>

              <p className="text-xs text-[#7e899e]">
                Configured host:{' '}
                <span className="font-mono text-[#c5cede]">
                  {settings.hostProtocol}://{settings.hostIp}:{settings.hostPort}/ws
                </span>
              </p>

              <div className="border-t border-[#202631] pt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <div className="text-sm font-medium text-[#dce3ef]">
                    Install as App
                  </div>
                  <div className="text-xs text-[#7e899e]">
                    Add PSP Wireless Pad to your Android home screen for standalone
                    landscape launch.
                  </div>
                </div>
                <PWAInstallButton />
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[#222834] bg-[#0f1217] px-5 py-3 shrink-0">
          <button
            type="button"
            onClick={onReset}
            className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-[#9aa5b8] hover:bg-[#1e2430] hover:text-[#e8ecf2] transition cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset defaults</span>
          </button>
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
