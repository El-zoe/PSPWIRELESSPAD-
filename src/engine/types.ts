export type PspButton =
  | 'UP'
  | 'DOWN'
  | 'LEFT'
  | 'RIGHT'
  | 'TRIANGLE'
  | 'CIRCLE'
  | 'CROSS'
  | 'SQUARE'
  | 'L'
  | 'R'
  | 'START'
  | 'SELECT';

export const ALL_PSP_BUTTONS: readonly PspButton[] = [
  'UP',
  'DOWN',
  'LEFT',
  'RIGHT',
  'TRIANGLE',
  'CIRCLE',
  'CROSS',
  'SQUARE',
  'L',
  'R',
  'START',
  'SELECT',
] as const;

export interface AnalogVector {
  /** Normalized horizontal axis in range [-1, 1] */
  x: number;
  /** Normalized vertical axis in range [-1, 1] (-1 = up, +1 = down) */
  y: number;
  /** Raw radial magnitude in [0, 1] before deadzone clamping */
  magnitude: number;
  active: boolean;
}

export interface ControllerState {
  buttons: ReadonlySet<PspButton>;
  /** Bitmask matching standard PSP button layout order for compact wire encoding */
  buttonMask: number;
  analog: AnalogVector;
  timestamp: number;
  sequence: number;
}

export interface InputPacket {
  type: 'state';
  seq: number;
  ts: number;
  mask: number;
  buttons: PspButton[];
  ax: number;
  ay: number;
}

export type ConnectionStatus =
  | 'local'
  | 'connecting'
  | 'pairing'
  | 'connected'
  | 'reconnecting'
  | 'timeout'
  | 'auth_failed'
  | 'disconnected'
  | 'error';

export type LeftClusterLayout = 'dpad-top' | 'analog-top';
export type AnalogCurve = 'linear' | 'quadratic' | 'cubic' | 'precision' | 'aggressive';
export type InputUpdateRateHz = 30 | 60 | 120 | 250;

export interface ControllerSettings {
  /** Global multiplier applied to all controls (0.7 - 1.3) */
  globalScale: number;
  dpadScale: number;
  faceScale: number;
  analogScale: number;
  shoulderScale: number;
  /** Opacity of controller clusters (0.25 - 1.0) */
  controlOpacity: number;
  /** Haptic vibration enabled */
  hapticsEnabled: boolean;
  /** Haptic pulse duration in milliseconds (6 - 35) */
  hapticDurationMs: number;
  /** Radial analog deadzone (0.0 - 0.35) */
  analogDeadzone: number;
  /** Analog sensitivity multiplier (0.7 - 1.6) */
  analogSensitivity: number;
  /** Analog response curve */
  analogCurve: AnalogCurve;
  /** Analog EMA smoothing factor (0.0 = off, up to 0.8) */
  analogSmoothing: number;
  /** Input update rate for continuous analog packets */
  updateRateHz: InputUpdateRateHz;
  /** Classic PSP (dpad-top) or swapped (analog-top) */
  leftLayout: LeftClusterLayout;
  /** Enable custom dragged/resized responsive control layout */
  useCustomLayout: boolean;
  /** Per-control layout transforms stored in viewport percentages */
  customLayout: import('./layout').CustomLayoutMap;
  /** Toggle center live input monitor bay */
  showInputMonitor: boolean;
  /** Enable keyboard bindings for desktop testing */
  keyboardFallback: boolean;
  /** Saved host protocol for Stage 2 Windows desktop host */
  hostProtocol: 'ws' | 'wss';
  /** Saved host IP address or hostname */
  hostIp: string;
  /** Saved host port number */
  hostPort: number;
  /** Saved friendly device name shown on Windows host dashboard */
  deviceName: string;
  /** Saved WebSocket host URL (derived helper kept for backward compatibility) */
  hostUrl: string;
}

export interface TransportTelemetry {
  mode: 'loopback' | 'websocket';
  status: ConnectionStatus;
  packetsSent: number;
  lastPacketAt: number | null;
  lastError: string | null;
  /** Most recent measured round-trip heartbeat latency in ms */
  latencyMs: number | null;
  /** Smoothed rolling average latency in ms */
  avgLatencyMs: number | null;
  /** Minimum observed latency in current session */
  minLatencyMs: number | null;
  /** Peak observed latency in current session */
  peakLatencyMs: number | null;
  /** Count of packets dropped because socket was disconnected/busy */
  droppedPackets: number;
  /** Count of packets rejected by host error response */
  rejectedPackets: number;
  /** Measured ping/pong success stability percentage (0-100) */
  connectionStabilityPct: number;
  /** Whether stabilityPct is measured from real pings or initial estimate */
  stabilitySource: 'measured' | 'estimate';
  /** Most recent input engine processing duration in ms */
  inputProcessingMs: number;
  /** Average input engine processing duration in ms */
  avgInputProcessingMs: number;
  /** Peak input engine processing duration in ms */
  peakInputProcessingMs: number;
  /** Connected desktop host name returned on auth_ok */
  hostName: string | null;
  /** Last successful heartbeat timestamp */
  lastPongAt: number | null;
  /** Current automatic reconnect attempt count */
  reconnectAttempt: number;
  /** Total reconnect attempts during this session */
  reconnectTotal: number;
  /** Real input bridge status reported by the Windows desktop host */
  bridgeStatus: BridgeStatus | null;
}

export type BridgeStatus =
  | 'disabled'
  | 'starting'
  | 'ready'
  | 'unavailable'
  | 'emergency_stopped'
  | 'error'
  | 'not_implemented';

export interface ControllerTransport {
  readonly id: 'loopback' | 'websocket';
  readonly label: string;
  getStatus(): ConnectionStatus;
  getTelemetry(): TransportTelemetry;
  connect(): void;
  disconnect(): void;
  send(packet: InputPacket): void;
  onStatusChange(listener: (status: ConnectionStatus) => void): () => void;
  onTelemetryChange(listener: (telemetry: TransportTelemetry) => void): () => void;
  onConnectionLost(listener: (reason: string) => void): () => void;
  dispose(): void;
}

export const BUTTON_BITMASK: Record<PspButton, number> = {
  SELECT: 1 << 0,
  START: 1 << 1,
  UP: 1 << 4,
  RIGHT: 1 << 5,
  DOWN: 1 << 6,
  LEFT: 1 << 7,
  L: 1 << 8,
  R: 1 << 9,
  TRIANGLE: 1 << 12,
  CIRCLE: 1 << 13,
  CROSS: 1 << 14,
  SQUARE: 1 << 15,
};

export const BUTTON_LABELS: Record<PspButton, string> = {
  UP: 'Up',
  DOWN: 'Down',
  LEFT: 'Left',
  RIGHT: 'Right',
  TRIANGLE: '△',
  CIRCLE: '○',
  CROSS: '×',
  SQUARE: '□',
  L: 'L',
  R: 'R',
  START: 'START',
  SELECT: 'SELECT',
};
