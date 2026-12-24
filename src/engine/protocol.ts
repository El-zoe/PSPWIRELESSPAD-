import { ALL_PSP_BUTTONS, type BridgeStatus, type PspButton } from './types';

export const PROTOCOL_VERSION = 1;
export const DEFAULT_HOST_PORT = 8765;
export const DEFAULT_WS_PATH = '/ws';
export const HEARTBEAT_INTERVAL_MS = 2000;
export const HEARTBEAT_TIMEOUT_MS = 6500;
export const CONNECT_TIMEOUT_MS = 5000;
export const MAX_RECONNECT_DELAY_MS = 10000;
export const MAX_RECONNECT_ATTEMPTS = 8;

const VALID_BUTTONS = new Set<string>(ALL_PSP_BUTTONS);

/** Client -> Desktop Host messages */
export interface AuthMessage {
  type: 'auth';
  version: number;
  pin: string;
  deviceName: string;
  sessionToken?: string;
}

export interface InputMessage {
  type: 'input';
  version: number;
  seq: number;
  ts: number;
  mask: number;
  buttons: PspButton[];
  ax: number;
  ay: number;
}

export interface PingMessage {
  type: 'ping';
  clientTime: number;
  lastRttMs?: number;
}

export interface DisconnectMessage {
  type: 'bye';
  reason: 'user' | 'hidden';
}

export type ClientWireMessage =
  | AuthMessage
  | InputMessage
  | PingMessage
  | DisconnectMessage;

/** Desktop Host -> Client messages */
export interface AuthOkMessage {
  type: 'auth_ok';
  version: number;
  sessionToken: string;
  hostName: string;
  heartbeatIntervalMs: number;
  bridgeStatus: BridgeStatus;
}

export interface BridgeStatusMessage {
  type: 'bridge_status';
  bridgeStatus: BridgeStatus;
}

export interface AuthErrorMessage {
  type: 'auth_error';
  code: 'INVALID_PIN' | 'RATE_LIMITED' | 'BAD_PROTOCOL' | 'HOST_BUSY';
  message: string;
  retryAfterSec?: number;
}

export interface PongMessage {
  type: 'pong';
  clientTime: number;
  serverTime: number;
}

export interface ResetAckMessage {
  type: 'reset';
  reason: string;
}

export interface ServerErrorMessage {
  type: 'error';
  code: string;
  message: string;
}

export type ServerWireMessage =
  | AuthOkMessage
  | BridgeStatusMessage
  | AuthErrorMessage
  | PongMessage
  | ResetAckMessage
  | ServerErrorMessage;

export interface ConnectionConfig {
  protocol: 'ws' | 'wss';
  host: string;
  port: number;
  pin: string;
  deviceName: string;
}

export function buildWebSocketUrl(config: Pick<ConnectionConfig, 'protocol' | 'host' | 'port'>): string {
  const cleanHost = config.host.trim().replace(/^wss?:\/\//i, '').replace(/\/.*$/, '');
  const port = Math.min(65535, Math.max(1, Math.round(config.port)));
  return `${config.protocol}://${cleanHost}:${port}${DEFAULT_WS_PATH}`;
}

export function isValidHostInput(host: string): boolean {
  const trimmed = host.trim();
  if (!trimmed || trimmed.length > 253) return false;
  // Allow IPv4, IPv6 bracketed, localhost, or LAN hostname
  const ipv4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
  const hostname = /^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;
  return ipv4.test(trimmed) || hostname.test(trimmed);
}

export function isValidPort(port: number): boolean {
  return Number.isInteger(port) && port >= 1 && port <= 65535;
}

export function isValidPin(pin: string): boolean {
  return /^\d{6}$/.test(pin.trim());
}

export function isMixedContentBlocked(protocol: 'ws' | 'wss'): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.protocol === 'https:' && protocol === 'ws';
}

export function parseServerMessage(raw: unknown): ServerWireMessage | null {
  if (typeof raw !== 'string') return null;
  if (raw.length > 8192) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== 'object') return null;
  const msg = parsed as Record<string, unknown>;

  const VALID_BRIDGE_STATUSES = new Set<string>([
    'disabled',
    'starting',
    'ready',
    'unavailable',
    'emergency_stopped',
    'error',
    'not_implemented',
  ]);

  const toBridgeStatus = (val: unknown): BridgeStatus =>
    typeof val === 'string' && VALID_BRIDGE_STATUSES.has(val)
      ? (val as BridgeStatus)
      : 'disabled';

  switch (msg.type) {
    case 'auth_ok':
      if (
        typeof msg.sessionToken === 'string' &&
        typeof msg.hostName === 'string'
      ) {
        return {
          type: 'auth_ok',
          version: typeof msg.version === 'number' ? msg.version : PROTOCOL_VERSION,
          sessionToken: msg.sessionToken,
          hostName: msg.hostName,
          heartbeatIntervalMs:
            typeof msg.heartbeatIntervalMs === 'number'
              ? msg.heartbeatIntervalMs
              : HEARTBEAT_INTERVAL_MS,
          bridgeStatus: toBridgeStatus(msg.bridgeStatus),
        };
      }
      return null;

    case 'bridge_status':
      return {
        type: 'bridge_status',
        bridgeStatus: toBridgeStatus(msg.bridgeStatus),
      };

    case 'auth_error':
      if (typeof msg.code === 'string' && typeof msg.message === 'string') {
        return {
          type: 'auth_error',
          code: msg.code as AuthErrorMessage['code'],
          message: msg.message,
          retryAfterSec:
            typeof msg.retryAfterSec === 'number' ? msg.retryAfterSec : undefined,
        };
      }
      return null;

    case 'pong':
      if (
        typeof msg.clientTime === 'number' &&
        typeof msg.serverTime === 'number'
      ) {
        return {
          type: 'pong',
          clientTime: msg.clientTime,
          serverTime: msg.serverTime,
        };
      }
      return null;

    case 'reset':
      return {
        type: 'reset',
        reason: typeof msg.reason === 'string' ? msg.reason : 'host_reset',
      };

    case 'error':
      return {
        type: 'error',
        code: typeof msg.code === 'string' ? msg.code : 'UNKNOWN',
        message: typeof msg.message === 'string' ? msg.message : 'Host error',
      };

    default:
      return null;
  }
}

export function sanitizeButtons(buttons: readonly PspButton[]): PspButton[] {
  return buttons.filter((b) => VALID_BUTTONS.has(b));
}
