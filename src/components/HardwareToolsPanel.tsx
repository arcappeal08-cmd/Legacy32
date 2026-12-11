import React from 'react';
import {
  Bell,
  Circle,
  Compass,
  CornerUpLeft,
  CornerUpRight,
  Lightbulb,
  Play,
  Repeat,
  RotateCcw,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import { CommandFormat, MCoreConfig } from '../types/controller';
import { HapticPattern } from '../utils/haptics';

export type MCoreToolTab = 'none' | 'trim' | 'leds' | 'macros';

export type LedEffectMode = 'off' | 'solid' | 'hazard' | 'beacon';

export interface DriveSegment {
  a: number;
  b: number;
  isTank: boolean;
  durationMs: number;
}

export interface BuiltinMacro {
  id: string;
  label: string;
  segments: DriveSegment[];
}

export const BUILTIN_MACROS: BuiltinMacro[] = [
  {
    id: 'nudge_fwd',
    label: 'Nudge Fwd',
    segments: [{ a: 42, b: 0, isTank: false, durationMs: 750 }],
  },
  {
    id: 'spin_l90',
    label: '90° Left',
    segments: [{ a: 0, b: -48, isTank: false, durationMs: 720 }],
  },
  {
    id: 'spin_r90',
    label: '90° Right',
    segments: [{ a: 0, b: 48, isTank: false, durationMs: 720 }],
  },
  {
    id: 'uturn_180',
    label: '180° Spin',
    segments: [{ a: 0, b: 50, isTank: false, durationMs: 1200 }],
  },
  {
    id: 'square_patrol',
    label: 'Square',
    segments: [
      { a: 42, b: 0, isTank: false, durationMs: 1050 },
      { a: 0, b: 48, isTank: false, durationMs: 720 },
      { a: 42, b: 0, isTank: false, durationMs: 1050 },
      { a: 0, b: 48, isTank: false, durationMs: 720 },
      { a: 42, b: 0, isTank: false, durationMs: 1050 },
      { a: 0, b: 48, isTank: false, durationMs: 720 },
      { a: 42, b: 0, isTank: false, durationMs: 1050 },
      { a: 0, b: 48, isTank: false, durationMs: 720 },
    ],
  },
];

interface HardwareToolsPanelProps {
  activeTool: MCoreToolTab;
  mcore: MCoreConfig;
  commandFormat: CommandFormat;
  isConnected: boolean;
  // LEDs & Tones
  ledMode: LedEffectMode;
  ledColor: string;
  onSetLedEffect: (mode: LedEffectMode, hex?: string) => void;
  onPlayTonePattern: (pattern: 'beep' | 'chime' | 'alert' | 'low') => void;
  // Motor Trim
  onUpdateMCore: (patch: Partial<MCoreConfig>) => void;
  // Macros & Recorder
  isRecording: boolean;
  recordedSegments: DriveSegment[];
  playingMacroLabel: string | null;
  macroProgressPct: number;
  loopMacro: boolean;
  onToggleRecord: () => void;
  onPlayRecorded: () => void;
  onPlayBuiltinMacro: (macro: BuiltinMacro) => void;
  onStopMacro: () => void;
  onToggleLoopMacro: () => void;
  onClearRecorded: () => void;
  onHaptic: (kind: HapticPattern) => void;
}

const LED_PRESETS: Array<{ label: string; mode: LedEffectMode; hex: string; swatch: string }> = [
  { label: 'Off', mode: 'off', hex: '#000000', swatch: '#27272a' },
  { label: 'Headlight', mode: 'solid', hex: '#ffffff', swatch: '#ffffff' },
  { label: 'Cyan', mode: 'solid', hex: '#00b4ff', swatch: '#00b4ff' },
  { label: 'Emerald', mode: 'solid', hex: '#10b981', swatch: '#10b981' },
  { label: 'Amber', mode: 'solid', hex: '#f59e0b', swatch: '#f59e0b' },
  { label: 'Hazard', mode: 'hazard', hex: '#f59e0b', swatch: '#fbbf24' },
  { label: 'Beacon', mode: 'beacon', hex: '#ef4444', swatch: '#ef4444' },
];

export const HardwareToolsPanel: React.FC<HardwareToolsPanelProps> = ({
  activeTool,
  mcore,
  commandFormat,
  isConnected,
  ledMode,
  ledColor,
  onSetLedEffect,
  onPlayTonePattern,
  onUpdateMCore,
  isRecording,
  recordedSegments,
  playingMacroLabel,
  macroProgressPct,
  loopMacro,
  onToggleRecord,
  onPlayRecorded,
  onPlayBuiltinMacro,
  onStopMacro,
  onToggleLoopMacro,
  onClearRecorded,
  onHaptic,
}) => {
  if (activeTool === 'none') return null;

  if (activeTool === 'trim') {
    return (
      <div className="panel-reveal-in pt-1.5 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
        <label className="flex items-center gap-1.5 min-w-[140px] flex-1">
          <span className="text-[var(--ink-secondary)] whitespace-nowrap">
            L (M1) {mcore.leftMotorPct}%
          </span>
          <input
            type="range"
            min={40}
            max={150}
            step={2}
            value={mcore.leftMotorPct}
            onChange={(e) => onUpdateMCore({ leftMotorPct: Number(e.target.value) })}
            className="flex-1 min-w-[60px] accent-[var(--accent)]"
          />
        </label>

        <label className="flex items-center gap-1.5 min-w-[140px] flex-1">
          <span className="text-[var(--ink-secondary)] whitespace-nowrap">
            R (M2) {mcore.rightMotorPct}%
          </span>
          <input
            type="range"
            min={40}
            max={150}
            step={2}
            value={mcore.rightMotorPct}
            onChange={(e) => onUpdateMCore({ rightMotorPct: Number(e.target.value) })}
            className="flex-1 min-w-[60px] accent-[var(--accent)]"
          />
        </label>

        <label className="flex items-center gap-1.5 min-w-[120px]">
          <span className="text-[var(--ink-muted)] whitespace-nowrap">
            MinPWM {mcore.minMotorPwm}
          </span>
          <input
            type="range"
            min={0}
            max={80}
            step={5}
            value={mcore.minMotorPwm}
            onChange={(e) => onUpdateMCore({ minMotorPwm: Number(e.target.value) })}
            className="w-16 accent-[var(--accent)]"
          />
        </label>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              onHaptic('tap');
              onUpdateMCore({ swapMotors: !mcore.swapMotors });
            }}
            className={[
              'min-h-[28px] px-2 rounded border text-[10px] whitespace-nowrap',
              mcore.swapMotors
                ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)] font-semibold'
                : 'bg-[var(--bg-control)] text-[var(--ink-secondary)] border-[var(--border-subtle)]',
            ].join(' ')}
          >
            Swap L↔R
          </button>
          <button
            type="button"
            onClick={() => {
              onHaptic('detent');
              onUpdateMCore({
                leftMotorPct: 100,
                rightMotorPct: 100,
                minMotorPwm: 0,
                swapMotors: false,
              });
            }}
            className="min-h-[28px] px-2 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] text-[var(--ink-secondary)] text-[10px] whitespace-nowrap"
          >
            Reset
          </button>
        </div>
      </div>
    );
  }

  if (activeTool === 'leds') {
    const isV15 = commandFormat === 'mcore_v15';
    return (
      <div className="panel-reveal-in pt-1.5 border-t border-[var(--border-subtle)] flex flex-col gap-1.5 text-[11px] font-mono">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[10px] uppercase tracking-wider text-[var(--ink-muted)] mr-1 flex items-center gap-1">
              <Lightbulb className="w-3 h-3 text-[var(--accent)]" />
              RGB:
            </span>
            {LED_PRESETS.map((preset) => {
              const active =
                preset.mode === ledMode &&
                (preset.mode !== 'solid' ||
                  ledColor.toLowerCase() === preset.hex.toLowerCase());
              return (
                <button
                  key={preset.label}
                  type="button"
                  disabled={!isConnected && isV15 ? false : false}
                  onClick={() => {
                    onHaptic('tap');
                    onSetLedEffect(preset.mode, preset.hex);
                  }}
                  className={[
                    'min-h-[28px] px-2 rounded border text-[10px] flex items-center gap-1.5 whitespace-nowrap',
                    active
                      ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)] font-semibold'
                      : 'bg-[var(--bg-control)] text-[var(--ink-primary)] border-[var(--border-subtle)]',
                  ].join(' ')}
                >
                  {preset.mode === 'beacon' ? (
                    <span className="w-2.5 h-2.5 rounded-full overflow-hidden grid grid-cols-2 shrink-0 border border-black/30">
                      <span className="bg-[#ef4444]" />
                      <span className="bg-[#3b82f6]" />
                    </span>
                  ) : (
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/30"
                      style={{ backgroundColor: preset.swatch }}
                    />
                  )}
                  <span>{preset.label}</span>
                </button>
              );
            })}

            <label
              title="Custom onboard RGB LED color"
              className="min-h-[28px] px-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-control)] flex items-center gap-1 cursor-pointer text-[10px] text-[var(--ink-secondary)]"
            >
              <input
                type="color"
                value={ledColor === '#000000' ? '#38bdf8' : ledColor}
                onChange={(e) => onSetLedEffect('solid', e.target.value)}
                className="w-4 h-4 rounded border-0 bg-transparent p-0 cursor-pointer"
              />
              <span>RGB</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[10px] uppercase tracking-wider text-[var(--ink-muted)] mr-0.5 flex items-center gap-1">
              <Volume2 className="w-3 h-3 text-[var(--accent)]" />
              Tone:
            </span>
            {(
              [
                { id: 'beep', label: 'Beep' },
                { id: 'chime', label: 'Chime' },
                { id: 'alert', label: 'Siren' },
                { id: 'low', label: 'Low' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                disabled={!isConnected || mcore.muted}
                onClick={() => {
                  onHaptic('heavy');
                  onPlayTonePattern(t.id);
                }}
                className="min-h-[28px] px-2 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] text-[10px] text-[var(--ink-primary)] disabled:opacity-40 flex items-center gap-1 whitespace-nowrap active:bg-[var(--accent)] active:text-[var(--accent-ink)]"
              >
                <Bell className="w-2.5 h-2.5 shrink-0" />
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        </div>

        {!isV15 && (
          <div className="text-[10px] text-[var(--ink-muted)]">
            Note: Direct NeoPixel RGB color bytes require <span className="text-[var(--ink-primary)]">v1.5 Stock</span> mode; custom Sketch mode triggers LED/tone fallback commands.
          </div>
        )}
      </div>
    );
  }

  // Macros & Path Recorder
  const totalRecMs = recordedSegments.reduce((acc, s) => acc + s.durationMs, 0);
  const canPlayRec = recordedSegments.length > 0 && !isRecording && isConnected;

  return (
    <div className="panel-reveal-in pt-1.5 border-t border-[var(--border-subtle)] flex flex-col gap-1.5 text-[11px] font-mono">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        {/* Path Recorder Controls */}
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            disabled={Boolean(playingMacroLabel)}
            onClick={() => {
              onHaptic('detent');
              onToggleRecord();
            }}
            className={[
              'min-h-[28px] px-2 rounded border text-[10px] font-semibold flex items-center gap-1 whitespace-nowrap disabled:opacity-40',
              isRecording
                ? 'bg-[var(--alert)] text-white border-[var(--alert)]'
                : 'bg-[var(--bg-control)] text-[var(--ink-primary)] border-[var(--border-subtle)]',
            ].join(' ')}
          >
            <Circle className="w-2.5 h-2.5 fill-current shrink-0" />
            <span>
              {isRecording
                ? `Rec (${recordedSegments.length})`
                : recordedSegments.length > 0
                  ? `Re-Rec`
                  : 'Record Path'}
            </span>
          </button>

          {playingMacroLabel ? (
            <button
              type="button"
              onClick={() => {
                onHaptic('heavy');
                onStopMacro();
              }}
              className="min-h-[28px] px-2.5 rounded bg-[var(--alert)] text-white border border-[var(--alert)] text-[10px] font-semibold flex items-center gap-1 whitespace-nowrap"
            >
              <Square className="w-2.5 h-2.5 fill-current shrink-0" />
              <span>Stop {playingMacroLabel} ({macroProgressPct}%)</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={!canPlayRec}
              onClick={() => {
                onHaptic('detent');
                onPlayRecorded();
              }}
              className="min-h-[28px] px-2 rounded bg-[var(--accent)] text-[var(--accent-ink)] border border-[var(--accent)] text-[10px] font-semibold flex items-center gap-1 whitespace-nowrap disabled:opacity-40 tabular-nums"
            >
              <Play className="w-2.5 h-2.5 fill-current shrink-0" />
              <span>
                Replay{' '}
                {recordedSegments.length > 0
                  ? `(${(totalRecMs / 1000).toFixed(1)}s)`
                  : ''}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              onHaptic('tick');
              onToggleLoopMacro();
            }}
            title="Loop recorded path or macro"
            className={[
              'min-h-[28px] px-2 rounded border text-[10px] flex items-center gap-1 whitespace-nowrap',
              loopMacro
                ? 'bg-[var(--bg-control)] text-[var(--accent)] border-[var(--accent)] font-semibold'
                : 'bg-[var(--bg-inset)] text-[var(--ink-muted)] border-[var(--border-subtle)]',
            ].join(' ')}
          >
            <Repeat className="w-3 h-3 shrink-0" />
            <span>Loop</span>
          </button>

          {recordedSegments.length > 0 && !isRecording && (
            <button
              type="button"
              onClick={() => {
                onHaptic('tap');
                onClearRecorded();
              }}
              aria-label="Clear recorded path"
              className="min-h-[28px] px-2 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:text-[var(--alert)] text-[10px] flex items-center gap-1"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* Calibrated Quick Maneuver Macros */}
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[10px] uppercase tracking-wider text-[var(--ink-muted)] mr-0.5 flex items-center gap-1">
            <Compass className="w-3 h-3 text-[var(--accent)]" />
            Moves:
          </span>
          {BUILTIN_MACROS.map((m) => (
            <button
              key={m.id}
              type="button"
              disabled={!isConnected || isRecording || Boolean(playingMacroLabel)}
              onClick={() => {
                onHaptic('detent');
                onPlayBuiltinMacro(m);
              }}
              className="min-h-[28px] px-2 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] text-[10px] text-[var(--ink-primary)] disabled:opacity-40 flex items-center gap-1 whitespace-nowrap hover:border-[var(--border-strong)]"
            >
              {m.id === 'spin_l90' ? (
                <CornerUpLeft className="w-2.5 h-2.5 shrink-0" />
              ) : m.id === 'spin_r90' ? (
                <CornerUpRight className="w-2.5 h-2.5 shrink-0" />
              ) : m.id === 'uturn_180' ? (
                <RotateCcw className="w-2.5 h-2.5 shrink-0" />
              ) : null}
              <span>{m.label}</span>
            </button>
          ))}
        </div>
      </div>

      {playingMacroLabel && (
        <div className="h-1 w-full rounded-full bg-[var(--bg-inset)] overflow-hidden">
          <div
            style={{ width: `${Math.max(4, macroProgressPct)}%` }}
            className="h-full bg-[var(--accent)] transition-[width] duration-100"
          />
        </div>
      )}
    </div>
  );
};
