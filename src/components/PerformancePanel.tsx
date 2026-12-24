import { Download } from 'lucide-react';
import { downloadDiagnosticJson, readBrowserMemory } from '../engine/logger';
import type { ControllerSettings, TransportTelemetry } from '../engine/types';

interface PerformancePanelProps {
  settings: ControllerSettings;
  telemetry: TransportTelemetry;
}

function MetricCard({
  label,
  value,
  badge,
}: {
  label: string;
  value: string;
  badge: 'Measured' | 'Estimate' | 'Unavailable';
}) {
  const badgeColor =
    badge === 'Measured'
      ? 'text-[#2fd4a2]'
      : badge === 'Estimate'
      ? 'text-[#f0cf8b]'
      : 'text-[#7c879b]';

  return (
    <div className="rounded-xl border border-[#222936] bg-[#0e1116] p-3">
      <div className="flex items-center justify-between gap-1 text-[10px] text-[#838fa4]">
        <span className="truncate">{label}</span>
        <span className={`font-medium shrink-0 ${badgeColor}`}>[{badge}]</span>
      </div>
      <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#e8ecf2]">
        {value}
      </div>
    </div>
  );
}

export function PerformancePanel({ settings, telemetry }: PerformancePanelProps) {
  const mem = readBrowserMemory();
  const isWs = telemetry.mode === 'websocket';

  const handleExport = () => {
    // Strictly exclude pairing PINs, session tokens, or secrets
    downloadDiagnosticJson('psp-pad-client-diagnostics.json', {
      exportedAt: new Date().toISOString(),
      app: 'PSP Wireless Pad Client',
      stage: 6,
      note: 'Pairing PINs and session tokens are never stored or exported.',
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight,
        devicePixelRatio: window.devicePixelRatio,
      },
      transport: {
        mode: telemetry.mode,
        status: telemetry.status,
        hostName: telemetry.hostName,
        packetsSent: telemetry.packetsSent,
        droppedPackets: telemetry.droppedPackets,
        rejectedPackets: telemetry.rejectedPackets,
        reconnectTotal: telemetry.reconnectTotal,
        connectionStabilityPct: telemetry.connectionStabilityPct,
        stabilitySource: telemetry.stabilitySource,
        latencyMs: telemetry.latencyMs,
        avgLatencyMs: telemetry.avgLatencyMs,
        minLatencyMs: telemetry.minLatencyMs,
        peakLatencyMs: telemetry.peakLatencyMs,
        inputProcessingMs: telemetry.inputProcessingMs,
        avgInputProcessingMs: telemetry.avgInputProcessingMs,
        peakInputProcessingMs: telemetry.peakInputProcessingMs,
      },
      settings: {
        updateRateHz: settings.updateRateHz,
        analogDeadzone: settings.analogDeadzone,
        analogSensitivity: settings.analogSensitivity,
        analogCurve: settings.analogCurve,
        analogSmoothing: settings.analogSmoothing,
        useCustomLayout: settings.useCustomLayout,
      },
      browserMemory: mem ?? 'unavailable',
      userAgent: navigator.userAgent,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[#8d97ab]">
          Live client telemetry distinguishes <strong>[Measured]</strong> timings
          from initial <strong>[Estimate]</strong> defaults.
        </p>
        <button
          type="button"
          onClick={handleExport}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#2e6fd6] px-3 py-2 text-xs font-medium text-white hover:bg-[#3b7be0] transition cursor-pointer shrink-0"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Export Report</span>
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        <MetricCard
          label="Network RTT"
          value={isWs && telemetry.latencyMs !== null ? `${telemetry.latencyMs} ms` : 'N/A'}
          badge={isWs && telemetry.latencyMs !== null ? 'Measured' : 'Unavailable'}
        />
        <MetricCard
          label="Avg / Peak RTT"
          value={
            isWs && telemetry.avgLatencyMs !== null
              ? `${telemetry.avgLatencyMs} / ${telemetry.peakLatencyMs ?? telemetry.avgLatencyMs} ms`
              : 'N/A'
          }
          badge={isWs && telemetry.avgLatencyMs !== null ? 'Measured' : 'Unavailable'}
        />
        <MetricCard
          label="Input Processing"
          value={`${telemetry.avgInputProcessingMs.toFixed(3)} / ${telemetry.peakInputProcessingMs.toFixed(3)} ms`}
          badge={telemetry.packetsSent > 0 ? 'Measured' : 'Estimate'}
        />
        <MetricCard
          label="Connection Stability"
          value={`${telemetry.connectionStabilityPct}%`}
          badge={telemetry.stabilitySource === 'measured' ? 'Measured' : 'Estimate'}
        />
        <MetricCard
          label="Dropped / Rejected"
          value={`${telemetry.droppedPackets} / ${telemetry.rejectedPackets}`}
          badge="Measured"
        />
        <MetricCard
          label="Reconnects / Rate"
          value={`${telemetry.reconnectTotal} · ${settings.updateRateHz}Hz`}
          badge="Measured"
        />
        <MetricCard
          label="JS Heap Memory"
          value={mem ? `${mem.usedHeapMb} / ${mem.totalHeapMb} MB` : 'Unsupported'}
          badge={mem ? 'Measured' : 'Unavailable'}
        />
        <MetricCard
          label="Packets Sent"
          value={String(telemetry.packetsSent)}
          badge="Measured"
        />
        <MetricCard
          label="Analog Smoothing"
          value={`${Math.round(settings.analogSmoothing * 100)}%`}
          badge="Measured"
        />
      </div>

      <div className="rounded-xl border border-[#222936] bg-[#0e1116] p-3 text-xs leading-relaxed text-[#8d97ab]">
        Desktop host CPU%, RSS memory, input dispatch timings, and stale-frame
        counts are measured live inside the Windows Host Dashboard under{' '}
        <strong className="text-[#dce3ef]">Performance &amp; Profiles</strong>.
        No pairing PINs or session tokens are included in exported reports.
      </div>
    </div>
  );
}
