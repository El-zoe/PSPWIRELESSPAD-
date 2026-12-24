const MAX_EVENT_LOG = 40;
const PPS_RING_SIZE = 512;

export class HostControllerState {
  constructor() {
    this.connected = false;
    this.deviceName = null;
    this.clientIp = null;
    this.connectedAt = null;
    this.lastSeenAt = null;
    this.lastSeq = 0;
    this.buttons = [];
    this.mask = 0;
    this.ax = 0;
    this.ay = 0;
    this.totalPackets = 0;
    this.ppsRing = new Float64Array(PPS_RING_SIZE);
    this.ppsHead = 0;
    this.ppsCount = 0;
    this.eventLog = [];
    this.lastResetReason = null;
    this.latencyMs = null;
    this.lastLatencyAt = null;
    this.lastInputLogAt = 0;
  }

  setConnected({ deviceName, clientIp }) {
    const now = Date.now();
    this.connected = true;
    this.deviceName = deviceName;
    this.clientIp = clientIp;
    this.connectedAt = now;
    this.lastSeenAt = now;
    this.lastSeq = 0;
    this.lastResetReason = null;
    this.pushEvent('paired', `${deviceName} connected from ${clientIp}`);
  }

  applyInput(packet) {
    const now = Date.now();
    const prevMask = this.mask;
    this.lastSeenAt = now;
    this.lastSeq = packet.seq;
    this.buttons = packet.buttons;
    this.mask = packet.mask;
    this.ax = packet.ax;
    this.ay = packet.ay;
    this.totalPackets += 1;

    this.ppsRing[this.ppsHead] = now;
    this.ppsHead = (this.ppsHead + 1) % PPS_RING_SIZE;
    if (this.ppsCount < PPS_RING_SIZE) this.ppsCount += 1;

    // Log button transitions immediately; throttle analog-only logs to save CPU/memory
    const buttonsChanged = prevMask !== packet.mask;
    if (buttonsChanged || now - this.lastInputLogAt >= 120) {
      this.lastInputLogAt = now;
      const summary =
        packet.buttons.length > 0
          ? `BTN [${packet.buttons.join(' + ')}]  AX ${packet.ax.toFixed(2)}  AY ${packet.ay.toFixed(2)}`
          : `IDLE  AX ${packet.ax.toFixed(2)}  AY ${packet.ay.toFixed(2)}`;
      this.pushEvent('input', `#${packet.seq} ${summary}`);
    }
  }

  markHeartbeat(rttMs = null) {
    const now = Date.now();
    this.lastSeenAt = now;
    if (typeof rttMs === 'number' && Number.isFinite(rttMs) && rttMs >= 0) {
      this.latencyMs = Math.round(rttMs);
      this.lastLatencyAt = now;
    }
  }

  releaseAll(reason) {
    const hadInput =
      this.buttons.length > 0 || this.ax !== 0 || this.ay !== 0;
    this.buttons = [];
    this.mask = 0;
    this.ax = 0;
    this.ay = 0;
    this.lastResetReason = reason;
    if (hadInput) {
      this.pushEvent('reset', `Released all held inputs (${reason})`);
    }
  }

  setDisconnected(reason) {
    const label = this.deviceName || 'Controller';
    this.releaseAll(reason);
    this.connected = false;
    this.deviceName = null;
    this.clientIp = null;
    this.connectedAt = null;
    this.lastSeq = 0;
    this.ppsHead = 0;
    this.ppsCount = 0;
    this.latencyMs = null;
    this.lastLatencyAt = null;
    this.pushEvent('disconnect', `${label} disconnected (${reason})`);
  }

  getPacketsPerSecond() {
    if (this.ppsCount === 0) return 0;
    const cutoff = Date.now() - 1000;
    let count = 0;
    for (let i = 0; i < this.ppsCount; i++) {
      const idx = (this.ppsHead - 1 - i + PPS_RING_SIZE) % PPS_RING_SIZE;
      if (this.ppsRing[idx] >= cutoff) {
        count += 1;
      } else {
        break;
      }
    }
    return count;
  }

  pushEvent(kind, message) {
    this.eventLog.unshift({
      ts: new Date().toISOString().slice(11, 23),
      kind,
      message,
    });
    if (this.eventLog.length > MAX_EVENT_LOG) {
      this.eventLog.length = MAX_EVENT_LOG;
    }
  }

  toSnapshot(bridgeStatus, bridgeSnapshot = null, perfSnapshot = null) {
    return {
      connected: this.connected,
      deviceName: this.deviceName,
      clientIp: this.clientIp,
      connectedAt: this.connectedAt,
      lastSeenAt: this.lastSeenAt,
      lastSeq: this.lastSeq,
      buttons: this.buttons,
      mask: this.mask,
      ax: this.ax,
      ay: this.ay,
      totalPackets: this.totalPackets,
      packetsPerSecond: this.getPacketsPerSecond(),
      latencyMs: this.latencyMs,
      lastLatencyAt: this.lastLatencyAt,
      lastResetReason: this.lastResetReason,
      bridgeStatus,
      bridge: bridgeSnapshot,
      perf: perfSnapshot,
      eventLog: this.eventLog.slice(0, 24),
    };
  }
}

