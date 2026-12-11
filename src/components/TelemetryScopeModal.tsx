import React, { useMemo, useState } from 'react';
import {
  Activity,
  Download,
  RefreshCw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  BleLogEntry,
  SensorKey,
  TelemetryData,
  TelemetryRow,
  UnitPreferences,
} from '../types/controller';
import { HapticPattern } from '../utils/haptics';

interface TelemetryScopeModalProps {
  open: boolean;
  isConnected: boolean;
  telemetry: TelemetryData;
  telemetryRows: TelemetryRow[];
  units: UnitPreferences;
  logs: BleLogEntry[];
  onClose: () => void;
  onPing: () => void;
  onSendRawText: (text: string) => Promise<void>;
  onClearLogs: () => void;
  onResetTelemetry: () => void;
  onHaptic: (kind: HapticPattern) => void;
}

const CHANNELS: Array<{
  key: SensorKey;
  label: string;
  color: string;
  min: number;
  max: number;
  unit: string;
}> = [
  { key: 'distance', label: 'Distance', color: '#38BDF8', min: 0, max: 140, unit: 'cm' },
  { key: 'motors', label: 'Motors', color: '#FF5A1F', min: 0, max: 100, unit: '%' },
  { key: 'light', label: 'Light', color: '#FBBF24', min: 0, max: 100, unit: '%' },
  { key: 'temperature', label: 'Temp', color: '#FB7185', min: 0, max: 50, unit: '°C' },
  { key: 'humidity', label: 'Humidity', color: '#2CE6C8', min: 0, max: 100, unit: '%RH' },
  { key: 'battery', label: 'Battery', color: '#34D399', min: 0, max: 100, unit: '%' },
];

export const TelemetryScopeModal: React.FC<TelemetryScopeModalProps> = ({
  open,
  isConnected,
  telemetry,
  telemetryRows,
  units,
  logs,
  onClose,
  onPing,
  onSendRawText,
  onClearLogs,
  onResetTelemetry,
  onHaptic,
}) => {
  const [enabledChannels, setEnabledChannels] = useState<Record<SensorKey, boolean>>({
    distance: true,
    motors: true,
    light: true,
    temperature: false,
    humidity: false,
    battery: true,
    speed: false,
  });
  const [cmdInput, setCmdInput] = useState('');

  const paths = useMemo(() => {
    const w = 640;
    const h = 180;
    return CHANNELS.map((ch) => {
      const series = telemetry.history[ch.key] ?? [];
      if (series.length < 2) return { ch, d: '', latest: series[series.length - 1] ?? null };
      const stepX = w / Math.max(1, series.length - 1);
      const d = series
        .map((val, idx) => {
          const norm = Math.max(0, Math.min(1, (val - ch.min) / (ch.max - ch.min)));
          const x = (idx * stepX).toFixed(1);
          const y = (h - 10 - norm * (h - 20)).toFixed(1);
          return `${idx === 0 ? 'M' : 'L'}${x},${y}`;
        })
        .join(' ');
      return { ch, d, latest: series[series.length - 1] ?? null };
    });
  }, [telemetry.history]);

  if (!open) return null;

  const toggleChannel = (key: SensorKey) => {
    onHaptic('tick');
    setEnabledChannels((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSendCommand = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = cmdInput.trim();
    if (!clean) return;
    onHaptic('tap');
    await onSendRawText(`${clean}\n`);
    setCmdInput('');
  };

  const handleDownloadCsv = () => {
    onHaptic('detent');
    const headers = [
      'timestamp',
      'distance_cm',
      'temperature_c',
      'humidity_pct',
      'light_pct',
      'motor_l',
      'motor_r',
      'auto_mode',
      'speed',
      'battery_pct',
      'voltage_v',
    ];
    const rows = telemetryRows.map((r) =>
      [
        r.timestamp,
        r.distanceCm ?? '',
        r.temperatureC ?? '',
        r.humidityPct ?? '',
        r.lightPct ?? '',
        r.motorL ?? '',
        r.motorR ?? '',
        r.autoMode ?? '',
        r.speed ?? '',
        r.batteryPct ?? '',
        r.voltageV ?? '',
      ].join(','),
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mosaico-telemetry-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const formatLatest = (key: SensorKey, val: number | null) => {
    if (val === null || !Number.isFinite(val)) return '--';
    if (key === 'distance') {
      return units.distance === 'm' ? `${(val / 100).toFixed(2)} m` : `${Math.round(val)} cm`;
    }
    if (key === 'temperature') {
      return units.temp === 'F'
        ? `${((val * 9) / 5 + 32).toFixed(1)} °F`
        : `${val.toFixed(1)} °C`;
    }
    if (key === 'battery' && telemetry.voltage !== null) {
      return `${Math.round(val)}% (${telemetry.voltage.toFixed(2)}V)`;
    }
    return `${Math.round(val)}%`;
  };

  return (
    <div
      className="modal-backdrop-in fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-5"
      onClick={() => {
        onHaptic('tick');
        onClose();
      }}
    >
      <div
        role="dialog"
        aria-label="Live telemetry oscilloscope and command console"
        className="modal-panel-in w-full max-w-3xl max-h-[90dvh] flex flex-col rounded-t-2xl sm:rounded-md bg-[var(--bg-panel)] border-t sm:border border-[var(--border-strong)] shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-header)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Activity className="w-4 h-4 text-[var(--accent)] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[var(--ink-primary)] truncate">
                Live Telemetry Scope & Console
              </h2>
              <p className="font-mono text-[10px] text-[var(--ink-muted)] tabular-nums truncate">
                {isConnected ? '● LINK ACTIVE' : '○ DISCONNECTED'} · {telemetry.packetCount} pkts ·{' '}
                {telemetry.rxBytes} B · {telemetryRows.length} rows buffered
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={!isConnected}
              onClick={() => {
                onHaptic('tick');
                onPing();
              }}
              className="min-h-[34px] px-2.5 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-primary)] disabled:opacity-40 whitespace-nowrap tabular-nums"
            >
              {telemetry.pingMs !== null ? `Ping ${telemetry.pingMs}ms` : 'Ping'}
            </button>
            <button
              type="button"
              onClick={() => {
                onHaptic('tap');
                onClose();
              }}
              aria-label="Close telemetry scope"
              className="min-h-[34px] min-w-[34px] rounded flex items-center justify-center bg-[var(--bg-control)] border border-[var(--border-subtle)] text-[var(--ink-primary)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
          {/* Channel Filter Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {CHANNELS.map((ch) => {
                const active = enabledChannels[ch.key];
                const rawVal = telemetry[ch.key];
                return (
                  <button
                    key={ch.key}
                    type="button"
                    onClick={() => toggleChannel(ch.key)}
                    className={[
                      'min-h-[32px] px-2.5 rounded border font-mono text-[11px] flex items-center gap-1.5 whitespace-nowrap tabular-nums',
                      active
                        ? 'bg-[var(--bg-control)] border-[var(--border-strong)] text-[var(--ink-primary)]'
                        : 'bg-[var(--bg-inset)] border-[var(--border-subtle)] text-[var(--ink-muted)] opacity-65',
                    ].join(' ')}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: ch.color }}
                    />
                    <span>{ch.label}:</span>
                    <span className="font-semibold">{formatLatest(ch.key, rawVal)}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                onHaptic('tap');
                onResetTelemetry();
              }}
              className="min-h-[32px] px-2.5 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] font-mono text-[10px] text-[var(--ink-secondary)] flex items-center gap-1 whitespace-nowrap"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Clear Trace</span>
            </button>
          </div>

          {/* Multi-Channel SVG Waveform Plot */}
          <div className="rounded-md bg-[var(--bg-inset)] border border-[var(--border-subtle)] p-2.5">
            <svg
              viewBox="0 0 640 180"
              className="w-full h-44 block overflow-visible"
              role="img"
              aria-label="Normalized multi-channel sensor waveform trace"
            >
              {/* Reference horizontal grid lines */}
              {[0.2, 0.4, 0.6, 0.8].map((ratio) => {
                const y = 10 + ratio * 160;
                return (
                  <line
                    key={ratio}
                    x1={0}
                    y1={y}
                    x2={640}
                    y2={y}
                    stroke="var(--border-subtle)"
                    strokeWidth="1"
                    strokeDasharray="3 4"
                  />
                );
              })}
              {/* Traces */}
              {paths.map(({ ch, d }) =>
                enabledChannels[ch.key] && d ? (
                  <path
                    key={ch.key}
                    d={d}
                    fill="none"
                    stroke={ch.color}
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ) : null,
              )}
            </svg>
            {telemetry.packetCount === 0 && (
              <div className="text-center font-mono text-[11px] text-[var(--ink-muted)] -mt-6 pb-2">
                Connect via BLE or USB Serial to stream live sensor waveforms.
              </div>
            )}
          </div>

          {/* Command Terminal & Live Frame Feed */}
          <div className="rounded-md bg-[var(--bg-inset)] border border-[var(--border-subtle)] p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                Raw Serial / GATT Frame Stream ({logs.length})
              </span>
              <div className="flex items-center gap-1.5">
                {(['Q', 'B', 'X'] as const).map((cmd) => (
                  <button
                    key={cmd}
                    type="button"
                    disabled={!isConnected}
                    onClick={() => {
                      onHaptic('tap');
                      void onSendRawText(`${cmd}\n`);
                    }}
                    className="min-h-[26px] px-2 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] font-mono text-[10px] text-[var(--ink-primary)] disabled:opacity-40"
                  >
                    {cmd === 'Q' ? 'Q (Ping)' : cmd === 'B' ? 'B (Beep)' : 'X (Stop)'}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    onHaptic('tap');
                    onClearLogs();
                  }}
                  aria-label="Clear frame logs"
                  className="min-h-[26px] px-2 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] text-[var(--ink-secondary)]"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>

            <div className="h-32 overflow-y-auto rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-2 font-mono text-[11px] space-y-0.5 select-text">
              {logs.length === 0 ? (
                <div className="text-[var(--ink-muted)]">No TX/RX frames logged yet.</div>
              ) : (
                logs.slice(-50).map((entry) => (
                  <div key={entry.id} className="flex items-start gap-2 leading-snug">
                    <span className="text-[var(--ink-muted)] shrink-0 tabular-nums">
                      {new Date(entry.timestamp).toLocaleTimeString([], {
                        hour12: false,
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </span>
                    <span
                      className={
                        entry.direction === 'tx'
                          ? 'text-[var(--accent)] shrink-0 uppercase'
                          : entry.direction === 'rx'
                            ? 'text-emerald-400 shrink-0 uppercase'
                            : 'text-amber-400 shrink-0 uppercase'
                      }
                    >
                      {entry.direction}
                    </span>
                    <span className="text-[var(--ink-primary)] break-all">{entry.text}</span>
                  </div>
                ))
              )}
            </div>

            <form onSubmit={handleSendCommand} className="flex items-center gap-2">
              <input
                type="text"
                value={cmdInput}
                onChange={(e) => setCmdInput(e.target.value)}
                placeholder="Send raw command (e.g. D 120 120, M 1, Q)..."
                className="flex-1 min-h-[34px] px-2.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:border-[var(--accent)]"
              />
              <button
                type="submit"
                disabled={!isConnected || !cmdInput.trim()}
                className="min-h-[34px] px-3 rounded bg-[var(--accent)] text-[var(--accent-ink)] font-mono text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send</span>
              </button>
            </form>
          </div>
        </div>

        {/* Footer */}
        <div className="shrink-0 px-4 py-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-header)] flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={telemetryRows.length === 0}
            onClick={handleDownloadCsv}
            className="min-h-[34px] px-3 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] font-mono text-xs text-[var(--ink-primary)] flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV ({telemetryRows.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onHaptic('tap');
              onClose();
            }}
            className="min-h-[34px] px-4 rounded bg-[var(--accent)] text-[var(--accent-ink)] font-mono text-xs font-semibold whitespace-nowrap"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
