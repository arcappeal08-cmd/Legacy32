import React, { useState } from 'react';
import { AlertTriangle, Check, Cpu, Send, Sparkles, WifiOff, X, Zap } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOfflineState';
import {
  BATTERY_PACK_META,
  ControllerSettings,
  LinkConnectionState,
  TelemetryData,
  TelemetryRow,
} from '../types/controller';
import { HapticPattern } from '../utils/haptics';

export interface AiSuggestedAction {
  label: string;
  type:
    | 'set_auto_mode'
    | 'set_guard'
    | 'set_mute'
    | 'set_speed_limit'
    | 'set_auto_params'
    | 'beep'
    | 'stop';
  value: number;
  secondaryValue?: number;
}

interface AiAssistResponse {
  summary: string;
  batteryAssessment: string;
  suggestedActions: AiSuggestedAction[];
  offlineMode?: boolean;
}

function buildOfflineDiagnostics(
  query: string,
  connectionState: LinkConnectionState,
  telemetry: TelemetryData,
  telemetryRows: TelemetryRow[],
  settings: ControllerSettings,
): AiAssistResponse {
  const q = query.toLowerCase();
  const pack =
    BATTERY_PACK_META[settings.mcore.batteryPack] ?? BATTERY_PACK_META['4aa_alkaline'];
  const actions: AiSuggestedAction[] = [];

  let batteryAssessment = '';
  if (telemetry.voltage !== null) {
    const pctText = telemetry.battery !== null ? ` (${telemetry.battery}%)` : '';
    const health =
      telemetry.voltage <= pack.warnV
        ? 'LOW VOLTAGE WARNING — replace or recharge cells soon.'
        : telemetry.voltage >= pack.nominalV
          ? 'Healthy voltage within operating range.'
          : 'Moderate charge remaining.';
    batteryAssessment = `${pack.name}: ${telemetry.voltage.toFixed(2)} V${pctText}. ${health}`;
  } else {
    batteryAssessment = `${pack.name} (${pack.minV.toFixed(1)}–${pack.maxV.toFixed(1)} V range): No live voltage reading yet. ${
      settings.ble.commandFormat === 'mcore_v15'
        ? 'Wire a 2:1 divider to an analog pin (A0–A3) or flash Custom Sketch.'
        : 'Set VBAT_PIN to A0/A1 with a 10k+10k divider if hardware voltage sensing is wired.'
    }`;
  }

  const lines: string[] = [];

  if (q.includes('wiring') || q.includes('pin') || q.includes('command') || q.includes('serial')) {
    lines.push(
      'mCore Offline Reference (115200 baud):',
      '• Motors: M1 (PWM D6, DIR D7) & M2 (PWM D5, DIR D4) · Buzzer: D8 · RGB LEDs: D13',
      '• Sensors: DHT11 -> Port 2 (D9) · Ultrasonic -> Port 1 (D12) · Light -> A6 · 7-Seg -> Port 3 (A3/A2)',
      '• Serial Commands: D <L> <R> | M <0|1> (auto) | A <spd> <cm> | F <0|1> (guard) | B (beep) | S <0|1> (mute) | X (stop) | Q (ping)',
    );
  } else {
    if (connectionState === 'connected') {
      const readings: string[] = [];
      if (telemetry.distance !== null) readings.push(`Distance ${telemetry.distance} cm`);
      if (telemetry.temperature !== null) readings.push(`Temp ${telemetry.temperature.toFixed(1)}°C`);
      if (telemetry.humidity !== null) readings.push(`Humidity ${telemetry.humidity}%`);
      if (telemetry.light !== null) readings.push(`Light ${telemetry.light}%`);
      if (telemetry.motorL !== null || telemetry.motorR !== null) {
        readings.push(`Motors L=${telemetry.motorL ?? 0} / R=${telemetry.motorR ?? 0}`);
      }
      lines.push(
        `Link Active (${settings.transport.toUpperCase()} · ${telemetry.packetCount} pkts${
          telemetry.pingMs !== null ? ` · ${telemetry.pingMs} ms ping` : ''
        }).`,
        readings.length > 0
          ? `Live readings: ${readings.join(' · ')}.`
          : 'Connected, awaiting sensor packets from robot.',
      );
      if (telemetry.distance !== null && telemetry.distance > 0 && telemetry.distance < 15) {
        lines.push('Obstacle Alert: Object detected under 15 cm ahead.');
        actions.push({ label: 'Emergency Stop', type: 'stop', value: 1 });
      }
    } else {
      lines.push(
        `Rover is currently ${connectionState}. ${
          telemetryRows.length > 0
            ? `${telemetryRows.length} cached telemetry samples are stored locally for CSV export.`
            : 'Connect via BLE or USB Serial to stream live telemetry.'
        }`,
      );
    }

    if (
      settings.mcore.leftMotorPct !== settings.mcore.rightMotorPct ||
      settings.mcore.minMotorPwm > 0
    ) {
      lines.push(
        `Motor trim active: L=${settings.mcore.leftMotorPct}% / R=${settings.mcore.rightMotorPct}% (MinPWM ${settings.mcore.minMotorPwm}).`,
      );
    }
  }

  if (q.includes('indoor') || q.includes('patrol') || q.includes('auto')) {
    if (settings.ble.commandFormat !== 'mcore_v15') {
      actions.push({
        label: 'Set Auto Patrol (120 PWM, 25 cm)',
        type: 'set_auto_params',
        value: 120,
        secondaryValue: 25,
      });
      actions.push({ label: 'Enable Auto Mode', type: 'set_auto_mode', value: 1 });
    }
    actions.push({ label: 'Enable Obstacle Guard', type: 'set_guard', value: 1 });
  }

  if (q.includes('cap') || q.includes('25%') || q.includes('safe') || q.includes('guard')) {
    actions.push({ label: 'Cap Power at 25%', type: 'set_speed_limit', value: 25 });
    actions.push({ label: 'Enable Obstacle Guard', type: 'set_guard', value: 1 });
  }

  if (q.includes('stop')) {
    actions.push({ label: 'Emergency Stop', type: 'stop', value: 1 });
  }
  if (q.includes('beep') || q.includes('horn')) {
    actions.push({ label: 'Sound Buzzer', type: 'beep', value: 1 });
  }

  return {
    summary: lines.join('\n'),
    batteryAssessment,
    suggestedActions: actions.slice(0, 6),
    offlineMode: true,
  };
}

interface AiCopilotModalProps {
  open: boolean;
  connectionState: LinkConnectionState;
  telemetry: TelemetryData;
  telemetryRows: TelemetryRow[];
  settings: ControllerSettings;
  onClose: () => void;
  onExecuteAction: (action: AiSuggestedAction) => void;
  onHaptic: (kind: HapticPattern) => void;
}

const QUICK_PROMPTS = [
  'Analyze live sensors & 4×AA battery health',
  'Configure safe indoor auto patrol (25 cm turn, 120 PWM)',
  'Cap drive power at 25% and enable obstacle guard',
  'Summarize mCore wiring pins & serial commands',
];

export const AiCopilotModal: React.FC<AiCopilotModalProps> = ({
  open,
  connectionState,
  telemetry,
  telemetryRows,
  settings,
  onClose,
  onExecuteAction,
  onHaptic,
}) => {
  const isOnline = useOnlineStatus();
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AiAssistResponse | null>(null);
  const [appliedIdx, setAppliedIdx] = useState<number | null>(null);

  if (!open) return null;

  const runAssist = async (query: string) => {
    const clean = query.trim();
    if (!clean || loading) return;

    onHaptic('tap');
    setError(null);
    setAppliedIdx(null);

    if (!isOnline) {
      setResult(buildOfflineDiagnostics(clean, connectionState, telemetry, telemetryRows, settings));
      onHaptic('detent');
      return;
    }

    setLoading(true);

    try {
      const response = await fetch('/api/ai/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: clean,
          connectionState,
          telemetry: {
            distanceCm: telemetry.distance,
            temperatureC: telemetry.temperature,
            humidityPct: telemetry.humidity,
            lightPct: telemetry.light,
            voltageV: telemetry.voltage,
            batteryPct: telemetry.battery,
            motorL: telemetry.motorL,
            motorR: telemetry.motorR,
            autoMode: telemetry.autoMode,
            handshake: telemetry.handshake,
            pingMs: telemetry.pingMs,
            packetCount: telemetry.packetCount,
          },
          recentRows: telemetryRows.slice(-12),
          controllerState: (() => {
            const pack =
              BATTERY_PACK_META[settings.mcore.batteryPack] ??
              BATTERY_PACK_META['4aa_alkaline'];
            return {
              transport: settings.transport,
              controlMode: settings.controlMode,
              speedLimitPct: settings.speedLimitPct,
              blockForward: settings.mcore.blockForward,
              muted: settings.mcore.muted,
              autoSpeed: settings.mcore.autoSpeed,
              autoThresholdCm: settings.mcore.autoThresholdCm,
              batteryPack: pack.name,
              batteryRangeV: `${pack.minV.toFixed(1)}-${pack.maxV.toFixed(1)}V`,
              batteryNominalV: pack.nominalV,
              batteryWarnV: pack.warnV,
              batteryAnalogPin: settings.mcore.batteryAnalogPin,
              batteryDividerRatio: settings.mcore.batteryDividerRatio,
            };
          })(),
        }),
      });

      const data = (await response.json()) as Partial<AiAssistResponse> & {
        error?: string;
      };

      if (!response.ok) {
        throw new Error(data.error || `AI service returned HTTP ${response.status}`);
      }

      setResult({
        summary: data.summary ?? '',
        batteryAssessment: data.batteryAssessment ?? '',
        suggestedActions: Array.isArray(data.suggestedActions)
          ? data.suggestedActions
          : [],
        offlineMode: false,
      });
      onHaptic('detent');
    } catch (err) {
      if (!navigator.onLine || (err instanceof TypeError && err.message.toLowerCase().includes('fetch'))) {
        setResult(buildOfflineDiagnostics(clean, connectionState, telemetry, telemetryRows, settings));
        onHaptic('detent');
      } else {
        onHaptic('error');
        setError(err instanceof Error ? err.message : 'Unable to reach AI service.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="modal-backdrop-in fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-6"
      onClick={() => {
        onHaptic('tick');
        onClose();
      }}
    >
      <div
        className="modal-panel-in w-full max-w-xl max-h-[90dvh] flex flex-col rounded-t-2xl sm:rounded-md bg-[var(--bg-panel)] border-t sm:border border-[var(--border-strong)] shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--accent)]">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
                AI Telemetry & Rover Co-Pilot
              </h2>
              <p className="font-mono text-[11px] text-[var(--ink-muted)]">
                Live Sensor Diagnostics · Battery Analysis · Command Translation
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onHaptic('tap');
              onClose();
            }}
            aria-label="Close AI Co-Pilot"
            className="min-h-[38px] min-w-[38px] rounded flex items-center justify-center bg-[var(--bg-control)] border border-[var(--border-subtle)] text-[var(--ink-primary)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {/* Quick Hardware Prompts */}
          <div className="flex flex-wrap gap-1.5">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={loading}
                onClick={() => {
                  setPrompt(q);
                  void runAssist(q);
                }}
                className="min-h-[30px] px-2.5 py-1 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] font-mono text-[10px] text-[var(--ink-secondary)] text-left transition-colors disabled:opacity-45"
              >
                {q}
              </button>
            ))}
          </div>

          {/* Prompt Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runAssist(prompt);
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Ask about sensor health, battery voltage, or command the rover..."
              className="flex-1 h-10 px-3 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] font-mono text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
            />
            <button
              type="submit"
              disabled={loading || !prompt.trim()}
              className="h-10 px-3.5 rounded bg-[var(--accent)] text-[var(--accent-ink)] font-mono text-xs font-semibold flex items-center gap-1.5 shrink-0 disabled:opacity-40"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{loading ? 'Thinking' : 'Ask'}</span>
            </button>
          </form>

          {error && (
            <div className="p-3 rounded bg-[var(--alert-bg)] border border-[var(--alert)]/50 flex items-start gap-2 text-xs text-[var(--alert)]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="font-mono text-[11px]">{error}</span>
            </div>
          )}

          {!isOnline && (
            <div className="px-3 py-2 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] flex items-center gap-2 font-mono text-[10px] text-[var(--ink-secondary)]">
              <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>
                Offline Mode — using local rule-based telemetry, battery &amp; pinout diagnostics.
              </span>
            </div>
          )}

          {result ? (
            <div className="space-y-2.5">
              <div className="p-3 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] space-y-2">
                <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-wider text-[var(--accent)]">
                  <span className="flex items-center gap-1.5">
                    <Cpu className="w-3.5 h-3.5" />
                    <span>{result.offlineMode ? 'Offline Hardware Inspector' : 'Analysis'}</span>
                  </span>
                  {result.offlineMode && (
                    <span className="px-1.5 py-0.5 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] text-[var(--ink-muted)] normal-case">
                      Local
                    </span>
                  )}
                </div>
                <p className="text-xs leading-relaxed text-[var(--ink-primary)] whitespace-pre-wrap">
                  {result.summary}
                </p>
              </div>

              {result.batteryAssessment && (
                <div className="p-2.5 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] flex items-start gap-2">
                  <Zap className="w-3.5 h-3.5 text-[var(--accent)] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                      Battery & Voltage Check
                    </div>
                    <div className="font-mono text-[11px] text-[var(--ink-secondary)] mt-0.5">
                      {result.batteryAssessment}
                    </div>
                  </div>
                </div>
              )}

              {result.suggestedActions.length > 0 && (
                <div className="p-3 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] space-y-2">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                    Executable Rover Actions
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {result.suggestedActions.map((act, idx) => (
                      <button
                        key={`${act.type}-${idx}`}
                        type="button"
                        onClick={() => {
                          onHaptic('heavy');
                          onExecuteAction(act);
                          setAppliedIdx(idx);
                        }}
                        className="min-h-[34px] px-3 rounded bg-[var(--bg-control)] border border-[var(--border-strong)] hover:border-[var(--accent)] font-mono text-[11px] text-[var(--ink-primary)] flex items-center gap-1.5"
                      >
                        {appliedIdx === idx && (
                          <Check className="w-3.5 h-3.5 text-[var(--accent)]" />
                        )}
                        <span>{act.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="p-4 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-muted)] text-center">
              {connectionState === 'connected'
                ? 'Connected to hardware — pick a quick diagnostic or type a command.'
                : 'Standby mode — ask about mCore wiring/commands or connect your rover for live diagnostics.'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
