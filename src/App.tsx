import { Home, Maximize2, Minimize2, SlidersHorizontal } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AnalogStick } from './components/AnalogStick';
import {
  ConnectionScreen,
  type ConnectionTab,
} from './components/ConnectionScreen';
import { DPad } from './components/DPad';
import { FaceButtons } from './components/FaceButtons';
import { InputMonitor } from './components/InputMonitor';
import { LandingPage } from './components/LandingPage';
import { LayoutEditorOverlay } from './components/LayoutEditorOverlay';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { RotatePrompt } from './components/RotatePrompt';
import { SettingsModal, type SettingsTab } from './components/SettingsModal';
import { ShoulderButton } from './components/ShoulderButton';
import { SystemButtons } from './components/SystemButtons';
import { HapticsService } from './engine/haptics';
import type { GameProfile } from './engine/profiles';
import type { ConnectionStatus } from './engine/types';
import { useControllerEngine } from './hooks/useControllerEngine';
import { useFullscreen } from './hooks/useFullscreen';
import { useSettings } from './hooks/useSettings';

const STATUS_META: Record<
  ConnectionStatus,
  { label: string; dotClass: string; textClass: string }
> = {
  local: {
    label: 'Local Mode',
    dotClass: 'bg-[#5fa8ff]',
    textClass: 'text-[#b5c4de]',
  },
  connecting: {
    label: 'Connecting',
    dotClass: 'bg-[#f0b956]',
    textClass: 'text-[#f0cf8b]',
  },
  pairing: {
    label: 'Pairing',
    dotClass: 'bg-[#f0b956]',
    textClass: 'text-[#f0cf8b]',
  },
  connected: {
    label: 'Connected',
    dotClass: 'bg-[#2fd4a2]',
    textClass: 'text-[#8ce7c9]',
  },
  reconnecting: {
    label: 'Reconnecting',
    dotClass: 'bg-[#f0b956]',
    textClass: 'text-[#f0cf8b]',
  },
  timeout: {
    label: 'Timed Out',
    dotClass: 'bg-[#f0636e]',
    textClass: 'text-[#f5a3aa]',
  },
  auth_failed: {
    label: 'Auth Failed',
    dotClass: 'bg-[#f0636e]',
    textClass: 'text-[#f5a3aa]',
  },
  disconnected: {
    label: 'Disconnected',
    dotClass: 'bg-[#7d889d]',
    textClass: 'text-[#9aa5b8]',
  },
  error: {
    label: 'Error',
    dotClass: 'bg-[#f0636e]',
    textClass: 'text-[#f5a3aa]',
  },
};

function latencyColorClass(ms: number): string {
  if (ms < 25) return 'text-[#8ce7c9]';
  if (ms < 60) return 'text-[#f0cf8b]';
  return 'text-[#f5a3aa]';
}

const hapticsProbe = new HapticsService();

export default function App() {
  const { settings, updateSetting, resetSettings } = useSettings();
  const {
    engine,
    state,
    connectionStatus,
    telemetry,
    connectHost,
    disconnectHost,
    switchToLocalMode,
  } = useControllerEngine(settings);
  const { isFullscreen, isSupported: fullscreenSupported, toggleFullscreen } =
    useFullscreen();

  const [activeView, setActiveView] = useState<'landing' | 'controller'>(() => {
    if (typeof window === 'undefined') return 'landing';
    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') === 'controller' || window.location.hash === '#controller') {
      return 'controller';
    }
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    return isStandalone ? 'controller' : 'landing';
  });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('layout');
  const [connectionOpen, setConnectionOpen] = useState(false);
  const [connectionTab, setConnectionTab] = useState<ConnectionTab>('connect');
  const [layoutEditorOpen, setLayoutEditorOpen] = useState(false);

  useEffect(() => {
    const locked = activeView === 'controller';
    document.documentElement.classList.toggle('controller-locked', locked);
    document.body.classList.toggle('controller-locked', locked);
    return () => {
      document.documentElement.classList.remove('controller-locked');
      document.body.classList.remove('controller-locked');
    };
  }, [activeView]);

  const enterController = (openPairing = false) => {
    setActiveView('controller');
    window.scrollTo({ top: 0 });
    if (openPairing) {
      setConnectionTab('connect');
      setConnectionOpen(true);
    }
  };

  const leaveController = () => {
    engine.releaseAll();
    setSettingsOpen(false);
    setConnectionOpen(false);
    setLayoutEditorOpen(false);
    setActiveView('landing');
    window.scrollTo({ top: 0 });
  };

  const openSettings = (tab: SettingsTab = 'layout') => {
    setSettingsTab(tab);
    setSettingsOpen(true);
  };

  const openConnection = (tab: ConnectionTab = 'connect') => {
    setSettingsOpen(false);
    setConnectionTab(tab);
    setConnectionOpen(true);
  };

  const openLayoutEditor = () => {
    setSettingsOpen(false);
    updateSetting('useCustomLayout', true);
    setLayoutEditorOpen(true);
  };

  const handleApplyProfile = (profile: GameProfile) => {
    updateSetting('leftLayout', profile.leftLayout);
    updateSetting('useCustomLayout', profile.useCustomLayout);
    updateSetting('customLayout', profile.customLayout);
    updateSetting('controlOpacity', profile.controlOpacity);
    updateSetting('analogDeadzone', profile.analogDeadzone);
    updateSetting('analogSensitivity', profile.analogSensitivity);
    updateSetting('analogCurve', profile.analogCurve);
    updateSetting('analogSmoothing', profile.analogSmoothing);
    updateSetting('updateRateHz', profile.updateRateHz);
  };

  const statusMeta = STATUS_META[connectionStatus];
  const dpadScale = settings.globalScale * settings.dpadScale;
  const faceScale = settings.globalScale * settings.faceScale;
  const analogScale = settings.globalScale * settings.analogScale;
  const shoulderScale = settings.globalScale * settings.shoulderScale;
  const systemScale = Math.min(1.15, Math.max(0.8, settings.globalScale));

  const dpadNode = (
    <DPad pressed={state.buttons} scale={dpadScale} engine={engine} />
  );
  const analogNode = (
    <AnalogStick
      analog={state.analog}
      deadzone={settings.analogDeadzone}
      scale={analogScale}
      engine={engine}
    />
  );

  if (activeView === 'landing') {
    return (
      <LandingPage
        onOpenController={() => enterController(false)}
        onOpenConnection={() => enterController(true)}
      />
    );
  }

  return (
    <div
      className="gamepad-surface relative h-[100dvh] w-screen overflow-hidden bg-[#0c0e12] text-[#e8ecf2]"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Subtle chassis vignette */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_45%,#161a23_0%,#0c0e12_72%)]"
      />

      {/* Molded handheld silhouette frame */}
      <main className="relative z-10 flex h-full w-full flex-col justify-between px-3 py-2 sm:px-5 sm:py-3">
        {/* Top Shoulder Rail + Utility HUD */}
        <header className="flex w-full items-start justify-between gap-3 shrink-0">
          <div
            style={{ opacity: settings.useCustomLayout ? 0 : settings.controlOpacity }}
            className={settings.useCustomLayout ? 'pointer-events-none shrink-0' : 'shrink-0'}
          >
            {!settings.useCustomLayout && (
              <ShoulderButton
                side="L"
                pressed={state.buttons.has('L')}
                scale={shoulderScale}
                engine={engine}
              />
            )}
          </div>

          {/* Center compact utility bar */}
          <div className="flex items-center justify-center gap-1.5 sm:gap-3 pt-0.5 min-w-0 z-20">
            <div className="hidden md:flex items-center gap-2 pr-2 border-r border-[#232936]">
              <h1 className="text-sm font-semibold tracking-tight text-[#dce3ef] whitespace-nowrap">
                PSP Wireless Pad
              </h1>
            </div>

            <button
              type="button"
              onClick={() => openConnection('connect')}
              aria-label={`Connection status: ${statusMeta.label}${
                telemetry.latencyMs !== null && connectionStatus === 'connected'
                  ? `, latency ${telemetry.latencyMs} milliseconds`
                  : ''
              }`}
              className="flex items-center gap-2 min-h-[40px] rounded-lg px-2.5 text-xs font-medium hover:bg-[#181c24] transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span
                className={`h-2 w-2 rounded-full shrink-0 ${statusMeta.dotClass}`}
              />
              <span className={statusMeta.textClass}>{statusMeta.label}</span>
              {connectionStatus === 'connected' && telemetry.latencyMs !== null && (
                <span
                  className={`font-mono text-[11px] tabular-nums ${latencyColorClass(
                    telemetry.latencyMs
                  )}`}
                >
                  · {telemetry.latencyMs}ms
                </span>
              )}
            </button>

            <PWAInstallButton compact />

            {fullscreenSupported && (
              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                className="flex items-center justify-center min-w-[40px] min-h-[40px] rounded-lg border border-[#2a313f] bg-[#151921] text-[#b8c2d4] hover:bg-[#1f2530] hover:text-white active:scale-95 transition shrink-0 cursor-pointer"
              >
                {isFullscreen ? (
                  <Minimize2 className="h-4 w-4" />
                ) : (
                  <Maximize2 className="h-4 w-4" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={leaveController}
              aria-label="Back to setup guide"
              title="Setup Guide"
              className="flex items-center justify-center min-w-[40px] min-h-[40px] rounded-lg border border-[#2a313f] bg-[#151921] text-[#b8c2d4] hover:bg-[#1f2530] hover:text-white active:scale-95 transition shrink-0 cursor-pointer"
            >
              <Home className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => openSettings('layout')}
              aria-label="Open controller settings"
              className="flex items-center justify-center min-w-[40px] min-h-[40px] rounded-lg border border-[#2a313f] bg-[#151921] text-[#b8c2d4] hover:bg-[#1f2530] hover:text-white active:scale-95 transition shrink-0 cursor-pointer"
            >
              <SlidersHorizontal className="h-4 w-4" />
            </button>
          </div>

          <div
            style={{ opacity: settings.useCustomLayout ? 0 : settings.controlOpacity }}
            className={settings.useCustomLayout ? 'pointer-events-none shrink-0' : 'shrink-0'}
          >
            {!settings.useCustomLayout && (
              <ShoulderButton
                side="R"
                pressed={state.buttons.has('R')}
                scale={shoulderScale}
                engine={engine}
              />
            )}
          </div>
        </header>

        {settings.useCustomLayout ? (
          /* Responsive percentage-based custom dragged layout */
          <section aria-label="Custom Gamepad Controls" className="relative flex-1 w-full min-h-0">
            {settings.showInputMonitor && (
              <div className="pointer-events-none fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-0 opacity-85">
                <InputMonitor state={state} />
              </div>
            )}
            <div
              style={{
                left: `${settings.customLayout.lShoulder.xPct}%`,
                top: `${settings.customLayout.lShoulder.yPct}%`,
                opacity: settings.customLayout.lShoulder.opacity * settings.controlOpacity,
                transform: 'translate(-50%, -50%)',
              }}
              className="fixed z-10"
            >
              <ShoulderButton
                side="L"
                pressed={state.buttons.has('L')}
                scale={shoulderScale * settings.customLayout.lShoulder.scale}
                engine={engine}
              />
            </div>
            <div
              style={{
                left: `${settings.customLayout.rShoulder.xPct}%`,
                top: `${settings.customLayout.rShoulder.yPct}%`,
                opacity: settings.customLayout.rShoulder.opacity * settings.controlOpacity,
                transform: 'translate(-50%, -50%)',
              }}
              className="fixed z-10"
            >
              <ShoulderButton
                side="R"
                pressed={state.buttons.has('R')}
                scale={shoulderScale * settings.customLayout.rShoulder.scale}
                engine={engine}
              />
            </div>
            <div
              style={{
                left: `${settings.customLayout.dpad.xPct}%`,
                top: `${settings.customLayout.dpad.yPct}%`,
                opacity: settings.customLayout.dpad.opacity * settings.controlOpacity,
                transform: 'translate(-50%, -50%)',
              }}
              className="fixed z-10"
            >
              <DPad
                pressed={state.buttons}
                scale={dpadScale * settings.customLayout.dpad.scale}
                engine={engine}
              />
            </div>
            <div
              style={{
                left: `${settings.customLayout.analog.xPct}%`,
                top: `${settings.customLayout.analog.yPct}%`,
                opacity: settings.customLayout.analog.opacity * settings.controlOpacity,
                transform: 'translate(-50%, -50%)',
              }}
              className="fixed z-10"
            >
              <AnalogStick
                analog={state.analog}
                deadzone={settings.analogDeadzone}
                scale={analogScale * settings.customLayout.analog.scale}
                engine={engine}
              />
            </div>
            <div
              style={{
                left: `${settings.customLayout.face.xPct}%`,
                top: `${settings.customLayout.face.yPct}%`,
                opacity: settings.customLayout.face.opacity * settings.controlOpacity,
                transform: 'translate(-50%, -50%)',
              }}
              className="fixed z-10"
            >
              <FaceButtons
                pressed={state.buttons}
                scale={faceScale * settings.customLayout.face.scale}
                engine={engine}
              />
            </div>
            <div
              style={{
                left: `${settings.customLayout.select.xPct}%`,
                top: `${settings.customLayout.select.yPct}%`,
                opacity: settings.customLayout.select.opacity * settings.controlOpacity,
                transform: 'translate(-50%, -50%)',
              }}
              className="fixed z-10"
            >
              <SystemButtons
                only="SELECT"
                pressed={state.buttons}
                scale={systemScale * settings.customLayout.select.scale}
                engine={engine}
              />
            </div>
            <div
              style={{
                left: `${settings.customLayout.start.xPct}%`,
                top: `${settings.customLayout.start.yPct}%`,
                opacity: settings.customLayout.start.opacity * settings.controlOpacity,
                transform: 'translate(-50%, -50%)',
              }}
              className="fixed z-10"
            >
              <SystemButtons
                only="START"
                pressed={state.buttons}
                scale={systemScale * settings.customLayout.start.scale}
                engine={engine}
              />
            </div>
          </section>
        ) : (
          /* Primary Landscape Controller Body (default PSP layout preserved) */
          <section
            aria-label="Gamepad Controls"
            className="flex flex-1 w-full items-center justify-between gap-2 sm:gap-4 min-h-0 px-1 sm:px-3"
          >
            {/* Left Thumb Zone: D-Pad + Analog Nub */}
            <div
              style={{ opacity: settings.controlOpacity }}
              className="flex h-full flex-col items-center justify-center gap-2 sm:gap-4 shrink-0"
            >
              {settings.leftLayout === 'dpad-top' ? (
                <>
                  {dpadNode}
                  {analogNode}
                </>
              ) : (
                <>
                  {analogNode}
                  {dpadNode}
                </>
              )}
            </div>

            {/* Center Faceplate Bay: Live Input Monitor + System Controls */}
            <div className="flex flex-1 flex-col items-center justify-between h-full py-2 sm:py-4 min-w-0">
              <div className="flex-1 flex items-center justify-center w-full">
                {settings.showInputMonitor ? (
                  <InputMonitor state={state} />
                ) : (
                  <div
                    aria-hidden="true"
                    className="h-px w-16 rounded-full bg-[#1f2530]"
                  />
                )}
              </div>

              <div
                style={{ opacity: settings.controlOpacity }}
                className="shrink-0 pt-2"
              >
                <SystemButtons
                  pressed={state.buttons}
                  scale={systemScale}
                  engine={engine}
                />
              </div>
            </div>

            {/* Right Thumb Zone: Triangle, Circle, Cross, Square */}
            <div
              style={{ opacity: settings.controlOpacity }}
              className="flex h-full flex-col items-center justify-center shrink-0"
            >
              <FaceButtons
                pressed={state.buttons}
                scale={faceScale}
                engine={engine}
              />
            </div>
          </section>
        )}
      </main>

      {layoutEditorOpen && (
        <LayoutEditorOverlay
          layout={settings.customLayout}
          onChangeLayout={(next) => updateSetting('customLayout', next)}
          onExit={() => setLayoutEditorOpen(false)}
        />
      )}

      <RotatePrompt />
      <OfflineIndicator />
      <ConnectionScreen
        key={connectionOpen ? connectionTab : 'conn-closed'}
        isOpen={connectionOpen}
        initialTab={connectionTab}
        settings={settings}
        connectionStatus={connectionStatus}
        telemetry={telemetry}
        controllerState={state}
        onUpdateSetting={updateSetting}
        onConnect={connectHost}
        onDisconnect={disconnectHost}
        onUseLocalMode={switchToLocalMode}
        onClose={() => setConnectionOpen(false)}
      />
      <SettingsModal
        key={settingsOpen ? settingsTab : 'closed'}
        isOpen={settingsOpen}
        initialTab={settingsTab}
        settings={settings}
        connectionStatus={connectionStatus}
        hapticsSupported={hapticsProbe.isSupported}
        packetsSent={telemetry.packetsSent}
        telemetry={telemetry}
        onUpdate={updateSetting}
        onReset={resetSettings}
        onOpenConnection={() => openConnection('connect')}
        onOpenLayoutEditor={openLayoutEditor}
        onApplyProfile={handleApplyProfile}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  );
}
