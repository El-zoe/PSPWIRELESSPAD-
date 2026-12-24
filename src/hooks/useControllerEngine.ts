import { useCallback, useEffect, useRef, useState } from 'react';
import { ControllerInputEngine } from '../engine/ControllerInputEngine';
import type { ConnectionConfig } from '../engine/protocol';
import { LoopbackTransport, WebSocketTransport } from '../engine/transport';
import type {
  ConnectionStatus,
  ControllerSettings,
  ControllerState,
  TransportTelemetry,
} from '../engine/types';

export function useControllerEngine(settings: ControllerSettings) {
  const engineRef = useRef<ControllerInputEngine | null>(null);

  if (engineRef.current === null) {
    engineRef.current = new ControllerInputEngine();
  }

  const [state, setState] = useState<ControllerState>(() =>
    engineRef.current!.getSnapshot()
  );
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>(() =>
    engineRef.current!.getConnectionStatus()
  );
  const [telemetry, setTelemetry] = useState<TransportTelemetry>(() =>
    engineRef.current!.getTransport().getTelemetry()
  );

  useEffect(() => {
    const engine = engineRef.current!;
    const unsubState = engine.subscribe((next) => {
      setState(next);
    });
    const unsubStatus = engine.subscribeStatus((status) => {
      setConnectionStatus(status);
    });
    const unsubTelemetry = engine.subscribeTelemetry((next) => {
      const proc = engine.getProcessingStats();
      setTelemetry({
        ...next,
        inputProcessingMs: proc.lastMs,
        avgInputProcessingMs: proc.avgMs,
        peakInputProcessingMs: proc.peakMs,
      });
    });
    return () => {
      unsubState();
      unsubStatus();
      unsubTelemetry();
      engine.dispose();
    };
  }, []);

  useEffect(() => {
    engineRef.current?.configure({
      hapticsEnabled: settings.hapticsEnabled,
      hapticDurationMs: settings.hapticDurationMs,
      analogDeadzone: settings.analogDeadzone,
      analogSensitivity: settings.analogSensitivity,
      analogCurve: settings.analogCurve,
      analogSmoothing: settings.analogSmoothing,
      updateRateHz: settings.updateRateHz,
      keyboardFallback: settings.keyboardFallback,
    });
  }, [
    settings.hapticsEnabled,
    settings.hapticDurationMs,
    settings.analogDeadzone,
    settings.analogSensitivity,
    settings.analogCurve,
    settings.analogSmoothing,
    settings.updateRateHz,
    settings.keyboardFallback,
  ]);

  const connectHost = useCallback((config: ConnectionConfig) => {
    const engine = engineRef.current!;
    const current = engine.getTransport();

    if (current instanceof WebSocketTransport) {
      current.updateConfig(config);
      current.connect();
      return;
    }

    const wsTransport = new WebSocketTransport(config);
    engine.setTransport(wsTransport);
    wsTransport.connect();
  }, []);

  const disconnectHost = useCallback(() => {
    const engine = engineRef.current!;
    const current = engine.getTransport();
    if (current instanceof WebSocketTransport) {
      current.disconnect();
    }
    engine.releaseAll();
  }, []);

  const switchToLocalMode = useCallback(() => {
    const engine = engineRef.current!;
    if (engine.getTransport().id === 'loopback') return;
    engine.setTransport(new LoopbackTransport());
  }, []);

  return {
    engine: engineRef.current,
    state,
    connectionStatus,
    telemetry,
    connectHost,
    disconnectHost,
    switchToLocalMode,
  };
}
