import {
  CONNECT_TIMEOUT_MS,
  HEARTBEAT_INTERVAL_MS,
  HEARTBEAT_TIMEOUT_MS,
  MAX_RECONNECT_ATTEMPTS,
  MAX_RECONNECT_DELAY_MS,
  PROTOCOL_VERSION,
  buildWebSocketUrl,
  isMixedContentBlocked,
  parseServerMessage,
  sanitizeButtons,
  type ClientWireMessage,
  type ConnectionConfig,
} from './protocol';
import type {
  ConnectionStatus,
  ControllerTransport,
  InputPacket,
  TransportTelemetry,
} from './types';

function createInitialTelemetry(
  mode: 'loopback' | 'websocket',
  status: ConnectionStatus
): TransportTelemetry {
  return {
    mode,
    status,
    packetsSent: 0,
    lastPacketAt: null,
    lastError: null,
    latencyMs: null,
    avgLatencyMs: null,
    minLatencyMs: null,
    peakLatencyMs: null,
    droppedPackets: 0,
    rejectedPackets: 0,
    connectionStabilityPct: 100,
    stabilitySource: 'estimate',
    inputProcessingMs: 0,
    avgInputProcessingMs: 0,
    peakInputProcessingMs: 0,
    hostName: null,
    lastPongAt: null,
    reconnectAttempt: 0,
    reconnectTotal: 0,
    bridgeStatus: null,
  };
}

/**
 * Active Stage 1 local testing transport.
 * Receives real input packets straight from ControllerInputEngine with zero network calls.
 */
export class LoopbackTransport implements ControllerTransport {
  readonly id = 'loopback' as const;
  readonly label = 'Local Mode';

  private statusListeners = new Set<(status: ConnectionStatus) => void>();
  private telemetryListeners = new Set<(telemetry: TransportTelemetry) => void>();
  private lostListeners = new Set<(reason: string) => void>();
  private telemetry: TransportTelemetry = createInitialTelemetry('loopback', 'local');

  getStatus(): ConnectionStatus {
    return this.telemetry.status;
  }

  getTelemetry(): TransportTelemetry {
    return { ...this.telemetry };
  }

  connect(): void {
    this.setStatus('local');
  }

  disconnect(): void {
    this.setStatus('local');
  }

  private lastEmitAt = 0;
  private emitTimer: number | null = null;

  send(packet: InputPacket): void {
    this.telemetry.packetsSent += 1;
    this.telemetry.lastPacketAt = packet.ts;
    const now = performance.now();
    if (now - this.lastEmitAt >= 100) {
      this.lastEmitAt = now;
      this.emitTelemetry();
    } else if (this.emitTimer === null) {
      this.emitTimer = window.setTimeout(() => {
        this.emitTimer = null;
        this.lastEmitAt = performance.now();
        this.emitTelemetry();
      }, 100);
    }
  }

  onStatusChange(listener: (status: ConnectionStatus) => void): () => void {
    this.statusListeners.add(listener);
    listener(this.telemetry.status);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  onTelemetryChange(listener: (telemetry: TransportTelemetry) => void): () => void {
    this.telemetryListeners.add(listener);
    listener(this.getTelemetry());
    return () => {
      this.telemetryListeners.delete(listener);
    };
  }

  onConnectionLost(listener: (reason: string) => void): () => void {
    this.lostListeners.add(listener);
    return () => {
      this.lostListeners.delete(listener);
    };
  }

  dispose(): void {
    if (this.emitTimer !== null) {
      window.clearTimeout(this.emitTimer);
      this.emitTimer = null;
    }
    this.statusListeners.clear();
    this.telemetryListeners.clear();
    this.lostListeners.clear();
  }

  private setStatus(next: ConnectionStatus): void {
    if (this.telemetry.status === next) return;
    this.telemetry.status = next;
    for (const listener of this.statusListeners) listener(next);
    this.emitTelemetry();
  }

  private emitTelemetry(): void {
    const snap = this.getTelemetry();
    for (const listener of this.telemetryListeners) listener(snap);
  }
}

/**
 * Production Stage 2 WebSocket transport connecting the Android controller
 * to the standalone Node.js Windows desktop host.
 *
 * Features:
 * - Secure 6-digit PIN pairing handshake (never stored in localStorage)
 * - In-memory session token for seamless auto-reconnect without re-entering PIN
 * - Real RTT ping/pong heartbeat measurement & timeout detection
 * - Bounded exponential backoff reconnection (stops on auth failure or manual close)
 * - Immediate connection-lost callback so the input engine releases all held inputs
 */
export class WebSocketTransport implements ControllerTransport {
  readonly id = 'websocket' as const;
  readonly label = 'Wireless Host';

  private config: ConnectionConfig;
  private socket: WebSocket | null = null;
  private sessionToken: string | null = null;
  private manualClose = false;
  private disposed = false;

  private connectTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private lastPingSentAt: number | null = null;
  private heartbeatIntervalMs = HEARTBEAT_INTERVAL_MS;
  private latencySamples: number[] = [];
  private pingsSent = 0;
  private pongsReceived = 0;
  private lastTelemetryEmitAt = 0;
  private telemetryTimer: number | null = null;
  private detachNetworkListeners: (() => void) | null = null;

  private statusListeners = new Set<(status: ConnectionStatus) => void>();
  private telemetryListeners = new Set<(telemetry: TransportTelemetry) => void>();
  private lostListeners = new Set<(reason: string) => void>();
  private telemetry: TransportTelemetry = createInitialTelemetry(
    'websocket',
    'disconnected'
  );

  constructor(config: ConnectionConfig) {
    this.config = { ...config };
    this.bindNetworkRecovery();
  }

  private bindNetworkRecovery(): void {
    if (typeof window === 'undefined') return;
    const onOffline = () => {
      if (this.telemetry.status === 'connected') {
        this.notifyConnectionLost('network_offline');
        this.closeSocket(false);
        this.handleTransportFailure('Wi-Fi or hotspot connection lost.', 'disconnected');
      }
    };
    const onOnline = () => {
      if (
        !this.disposed &&
        !this.manualClose &&
        (this.telemetry.status === 'reconnecting' || this.telemetry.status === 'disconnected')
      ) {
        this.clearReconnectTimer();
        this.openConnection(true);
      }
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    this.detachNetworkListeners = () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }

  updateConfig(config: ConnectionConfig): void {
    const hostChanged =
      config.host !== this.config.host ||
      config.port !== this.config.port ||
      config.protocol !== this.config.protocol;
    this.config = { ...config };
    if (hostChanged) {
      // Clear previous host session token if switching hosts
      this.sessionToken = null;
    }
  }

  getStatus(): ConnectionStatus {
    return this.telemetry.status;
  }

  getTelemetry(): TransportTelemetry {
    return { ...this.telemetry };
  }

  connect(): void {
    if (this.disposed) return;
    this.manualClose = false;
    this.clearTimers();
    this.closeSocket(false);
    this.telemetry.reconnectAttempt = 0;
    this.telemetry.lastError = null;
    this.latencySamples = [];
    this.pingsSent = 0;
    this.pongsReceived = 0;
    this.telemetry.latencyMs = null;
    this.telemetry.avgLatencyMs = null;
    this.telemetry.minLatencyMs = null;
    this.telemetry.peakLatencyMs = null;
    this.telemetry.droppedPackets = 0;
    this.telemetry.rejectedPackets = 0;
    this.telemetry.connectionStabilityPct = 100;
    this.telemetry.stabilitySource = 'estimate';
    this.openConnection(false);
  }

  disconnect(): void {
    this.manualClose = true;
    this.clearTimers();
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.sendRaw({ type: 'bye', reason: 'user' });
    }
    this.closeSocket(true);
    this.sessionToken = null;
    this.telemetry.hostName = null;
    this.telemetry.reconnectAttempt = 0;
    this.telemetry.latencyMs = null;
    this.telemetry.avgLatencyMs = null;
    this.telemetry.minLatencyMs = null;
    this.telemetry.peakLatencyMs = null;
    this.telemetry.bridgeStatus = null;
    this.setStatus('disconnected');
  }

  send(packet: InputPacket): void {
    if (
      this.telemetry.status !== 'connected' ||
      !this.socket ||
      this.socket.readyState !== WebSocket.OPEN
    ) {
      if (this.telemetry.status === 'reconnecting' || this.telemetry.status === 'connecting') {
        this.telemetry.droppedPackets += 1;
        this.emitTelemetryThrottled();
      }
      return;
    }

    const msg: ClientWireMessage = {
      type: 'input',
      version: PROTOCOL_VERSION,
      seq: packet.seq,
      ts: packet.ts,
      mask: packet.mask,
      buttons: sanitizeButtons(packet.buttons),
      ax: packet.ax,
      ay: packet.ay,
    };

    const ok = this.sendRaw(msg);
    if (ok) {
      this.telemetry.packetsSent += 1;
      this.telemetry.lastPacketAt = packet.ts;
      this.emitTelemetryThrottled();
    } else {
      this.telemetry.droppedPackets += 1;
      this.emitTelemetryThrottled();
    }
  }

  onStatusChange(listener: (status: ConnectionStatus) => void): () => void {
    this.statusListeners.add(listener);
    listener(this.telemetry.status);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  onTelemetryChange(listener: (telemetry: TransportTelemetry) => void): () => void {
    this.telemetryListeners.add(listener);
    listener(this.getTelemetry());
    return () => {
      this.telemetryListeners.delete(listener);
    };
  }

  onConnectionLost(listener: (reason: string) => void): () => void {
    this.lostListeners.add(listener);
    return () => {
      this.lostListeners.delete(listener);
    };
  }

  dispose(): void {
    this.disposed = true;
    if (this.telemetryTimer !== null) {
      window.clearTimeout(this.telemetryTimer);
      this.telemetryTimer = null;
    }
    if (this.detachNetworkListeners) {
      this.detachNetworkListeners();
      this.detachNetworkListeners = null;
    }
    this.disconnect();
    this.statusListeners.clear();
    this.telemetryListeners.clear();
    this.lostListeners.clear();
  }

  private openConnection(isReconnect: boolean): void {
    if (this.disposed || this.manualClose) return;

    if (isMixedContentBlocked(this.config.protocol)) {
      this.telemetry.lastError =
        'Browser blocked ws:// from an HTTPS page. Open the controller from the host HTTP URL (http://<PC-IP>:' +
        this.config.port +
        ') or switch to wss://.';
      this.setStatus('error');
      return;
    }

    let url: string;
    try {
      url = buildWebSocketUrl(this.config);
      new URL(url);
    } catch {
      this.telemetry.lastError = 'Invalid host IP address or port.';
      this.setStatus('error');
      return;
    }

    this.setStatus(isReconnect ? 'reconnecting' : 'connecting');

    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      this.handleTransportFailure('Failed to open WebSocket connection.', 'error');
      return;
    }

    this.socket = ws;

    this.connectTimer = window.setTimeout(() => {
      if (this.socket === ws && this.telemetry.status !== 'connected') {
        this.closeSocket(false);
        this.handleTransportFailure(
          `Connection timed out after ${Math.round(CONNECT_TIMEOUT_MS / 1000)}s.`,
          'timeout'
        );
      }
    }, CONNECT_TIMEOUT_MS);

    ws.onopen = () => {
      if (this.socket !== ws) return;
      this.setStatus('pairing');
      const authMsg: ClientWireMessage = {
        type: 'auth',
        version: PROTOCOL_VERSION,
        pin: this.config.pin.trim(),
        deviceName: this.config.deviceName.trim() || 'Android PSP Pad',
        ...(this.sessionToken ? { sessionToken: this.sessionToken } : {}),
      };
      this.sendRaw(authMsg);
    };

    ws.onmessage = (event) => {
      if (this.socket !== ws) return;
      const msg = parseServerMessage(event.data);
      if (!msg) return;
      this.handleServerMessage(msg);
    };

    ws.onerror = () => {
      if (this.socket !== ws) return;
      // onclose fires immediately after onerror in browsers; record hint here
      if (!this.telemetry.lastError) {
        this.telemetry.lastError =
          'Host unreachable. Check IP, port, Wi-Fi/hotspot network, and Windows Firewall.';
      }
    };

    ws.onclose = (event) => {
      if (this.socket !== ws) return;
      this.socket = null;
      this.clearConnectAndHeartbeatTimers();

      if (this.manualClose || this.disposed) return;

      // Do not loop reconnection if pairing failed
      if (this.telemetry.status === 'auth_failed') {
        return;
      }

      const wasConnected = this.telemetry.status === 'connected';
      if (wasConnected) {
        this.notifyConnectionLost(event.reason || 'connection_closed');
      }

      const reason =
        this.telemetry.lastError ||
        (event.code === 1006
          ? 'Connection dropped or host unreachable.'
          : event.reason || `Disconnected (code ${event.code}).`);

      this.handleTransportFailure(reason, 'disconnected');
    };
  }

  private handleServerMessage(msg: NonNullable<ReturnType<typeof parseServerMessage>>): void {
    switch (msg.type) {
      case 'auth_ok': {
        this.clearConnectTimer();
        this.sessionToken = msg.sessionToken;
        this.heartbeatIntervalMs = Math.max(1000, msg.heartbeatIntervalMs);
        this.telemetry.hostName = msg.hostName;
        this.telemetry.bridgeStatus = msg.bridgeStatus;
        this.telemetry.lastError = null;
        this.telemetry.reconnectAttempt = 0;
        this.telemetry.lastPongAt = Date.now();
        this.setStatus('connected');
        this.startHeartbeat();
        break;
      }

      case 'auth_error': {
        this.clearTimers();
        this.sessionToken = null;
        this.telemetry.lastError = msg.message;
        this.setStatus('auth_failed');
        this.manualClose = true; // Stop auto-reconnect on rejected PIN
        this.closeSocket(true);
        break;
      }

      case 'pong': {
        const now = Date.now();
        this.telemetry.lastPongAt = now;
        this.pongsReceived += 1;
        const rtt = Math.max(0, Math.round(now - msg.clientTime));
        this.latencySamples.push(rtt);
        if (this.latencySamples.length > 16) {
          this.latencySamples.shift();
        }
        const sum = this.latencySamples.reduce((acc, v) => acc + v, 0);
        this.telemetry.latencyMs = rtt;
        this.telemetry.avgLatencyMs = Math.round(sum / this.latencySamples.length);
        this.telemetry.minLatencyMs =
          this.telemetry.minLatencyMs === null
            ? rtt
            : Math.min(this.telemetry.minLatencyMs, rtt);
        this.telemetry.peakLatencyMs =
          this.telemetry.peakLatencyMs === null
            ? rtt
            : Math.max(this.telemetry.peakLatencyMs, rtt);
        if (this.pingsSent > 0) {
          this.telemetry.connectionStabilityPct = Math.min(
            100,
            Math.round((this.pongsReceived / this.pingsSent) * 100)
          );
          this.telemetry.stabilitySource = 'measured';
        }
        this.lastPingSentAt = null;
        this.emitTelemetry();
        break;
      }

      case 'reset': {
        this.notifyConnectionLost(msg.reason);
        break;
      }

      case 'bridge_status': {
        this.telemetry.bridgeStatus = msg.bridgeStatus;
        this.emitTelemetry();
        break;
      }

      case 'error': {
        this.telemetry.rejectedPackets += 1;
        this.telemetry.lastError = msg.message;
        this.emitTelemetry();
        break;
      }
    }
  }

  private startHeartbeat(): void {
    this.clearHeartbeatTimer();
    const sendPing = () => {
      if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return;
      const now = Date.now();

      // Detect silent drop (e.g. Wi-Fi roam or hotspot sleep)
      if (
        this.telemetry.lastPongAt !== null &&
        now - this.telemetry.lastPongAt > HEARTBEAT_TIMEOUT_MS
      ) {
        this.notifyConnectionLost('heartbeat_timeout');
        this.closeSocket(false);
        this.handleTransportFailure(
          'Heartbeat timed out — connection lost.',
          'timeout'
        );
        return;
      }

      this.lastPingSentAt = now;
      this.pingsSent += 1;
      this.sendRaw({
        type: 'ping',
        clientTime: now,
        ...(this.telemetry.latencyMs !== null
          ? { lastRttMs: this.telemetry.latencyMs }
          : {}),
      });
    };

    // Send first ping immediately to populate latency badge right away
    sendPing();
    this.heartbeatTimer = window.setInterval(sendPing, this.heartbeatIntervalMs);
  }

  private handleTransportFailure(
    message: string,
    failureStatus: 'timeout' | 'disconnected' | 'error'
  ): void {
    this.telemetry.lastError = message;
    this.telemetry.latencyMs = null;

    if (
      this.manualClose ||
      this.disposed ||
      this.telemetry.reconnectAttempt >= MAX_RECONNECT_ATTEMPTS
    ) {
      this.setStatus(
        this.telemetry.reconnectAttempt >= MAX_RECONNECT_ATTEMPTS
          ? 'error'
          : failureStatus
      );
      return;
    }

    this.telemetry.reconnectAttempt += 1;
    this.telemetry.reconnectTotal += 1;
    const baseDelay = Math.min(
      MAX_RECONNECT_DELAY_MS,
      1000 * Math.pow(1.65, this.telemetry.reconnectAttempt - 1)
    );
    const jitter = Math.round(Math.random() * 250);
    const delay = baseDelay + jitter;
    this.setStatus('reconnecting');

    this.clearReconnectTimer();
    this.reconnectTimer = window.setTimeout(() => {
      this.openConnection(true);
    }, delay);
  }

  private sendRaw(payload: ClientWireMessage): boolean {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return false;
    try {
      this.socket.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  private closeSocket(notifyLost: boolean): void {
    this.clearConnectAndHeartbeatTimers();
    if (this.socket) {
      const ws = this.socket;
      this.socket = null;
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      try {
        ws.close();
      } catch {
        // Ignore close errors
      }
      if (notifyLost) {
        this.notifyConnectionLost('disconnected');
      }
    }
  }

  private notifyConnectionLost(reason: string): void {
    for (const listener of this.lostListeners) {
      listener(reason);
    }
  }

  private clearConnectTimer(): void {
    if (this.connectTimer !== null) {
      window.clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
  }

  private clearHeartbeatTimer(): void {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    this.lastPingSentAt = null;
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private clearConnectAndHeartbeatTimers(): void {
    this.clearConnectTimer();
    this.clearHeartbeatTimer();
  }

  private clearTimers(): void {
    this.clearConnectAndHeartbeatTimers();
    this.clearReconnectTimer();
  }

  private setStatus(next: ConnectionStatus): void {
    if (this.telemetry.status === next) {
      this.emitTelemetry();
      return;
    }
    this.telemetry.status = next;
    for (const listener of this.statusListeners) listener(next);
    this.emitTelemetry();
  }

  private emitTelemetryThrottled(): void {
    const now = performance.now();
    if (now - this.lastTelemetryEmitAt >= 100) {
      this.lastTelemetryEmitAt = now;
      this.emitTelemetry();
      return;
    }
    if (this.telemetryTimer === null) {
      this.telemetryTimer = window.setTimeout(() => {
        this.telemetryTimer = null;
        this.lastTelemetryEmitAt = performance.now();
        this.emitTelemetry();
      }, 100);
    }
  }

  private emitTelemetry(): void {
    const snap = this.getTelemetry();
    for (const listener of this.telemetryListeners) listener(snap);
  }
}
