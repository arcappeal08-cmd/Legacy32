import React from 'react';
import { Eye, RotateCcw } from 'lucide-react';
import {
  ControlMode,
  GaugeConfig,
  LayoutPreset,
  SensorKey,
} from '../types/controller';

interface LayoutEditorBarProps {
  gauges: GaugeConfig[];
  controlMode: ControlMode;
  swapSource: SensorKey | null;
  onApplyPreset: (preset: LayoutPreset) => void;
  onRestoreGauge: (id: SensorKey) => void;
  onSetControlMode: (mode: ControlMode) => void;
  onResetLayout: () => void;
  onDone: () => void;
}

export const LayoutEditorBar: React.FC<LayoutEditorBarProps> = ({
  gauges,
  controlMode,
  swapSource,
  onApplyPreset,
  onRestoreGauge,
  onSetControlMode,
  onResetLayout,
  onDone,
}) => {
  const hiddenGauges = gauges.filter((g) => !g.visible);

  return (
    <div className="shrink-0 bg-[var(--bg-header)] border-b border-[var(--border-subtle)] px-3 py-1.5 flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="font-mono text-[11px] font-semibold text-[var(--ink-primary)] whitespace-nowrap">
          {swapSource
            ? `Tap target tile to swap with ${gauges.find((g) => g.id === swapSource)?.shortLabel}`
            : 'Layout Customizer · Tap two tiles to swap'}
        </span>

        {hiddenGauges.length > 0 && (
          <div className="flex items-center gap-1 flex-wrap">
            {hiddenGauges.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => onRestoreGauge(g.id)}
                className="min-h-[30px] px-2 rounded bg-[var(--bg-control)] border border-[var(--border-strong)] font-mono text-[10px] text-[var(--ink-primary)] flex items-center gap-1 whitespace-nowrap"
              >
                <Eye className="w-3 h-3" />
                <span>{g.shortLabel}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center gap-1.5 flex-wrap">
        <div className="flex items-center bg-[var(--bg-inset)] border border-[var(--border-subtle)] rounded p-0.5 gap-0.5">
          {(
            [
              { id: 'mcore', label: 'mCore' },
              { id: 'telemetry', label: 'Wave' },
              { id: 'drive', label: 'Compact' },
            ] as const
          ).map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onApplyPreset(preset.id)}
              className="min-h-[28px] px-2 rounded-[3px] text-[11px] font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-control)] hover:text-[var(--ink-primary)] whitespace-nowrap"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="flex items-center bg-[var(--bg-inset)] border border-[var(--border-subtle)] rounded p-0.5 gap-0.5">
          {(
            [
              { id: 'joycon', label: 'Joy-Con' },
              { id: 'sticks', label: 'Sliders' },
              { id: 'dpad', label: 'Keycaps' },
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => onSetControlMode(mode.id)}
              className={[
                'min-h-[28px] px-2 rounded-[3px] text-[11px] font-medium whitespace-nowrap',
                controlMode === mode.id
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]',
              ].join(' ')}
            >
              {mode.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onResetLayout}
          className="min-h-[30px] px-2 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] text-[11px] font-medium text-[var(--ink-secondary)] flex items-center gap-1 hover:text-[var(--ink-primary)] whitespace-nowrap"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Reset</span>
        </button>

        <button
          type="button"
          onClick={onDone}
          className="min-h-[30px] px-2.5 rounded bg-[var(--accent)] text-[var(--accent-ink)] text-[11px] font-semibold whitespace-nowrap"
        >
          Done
        </button>
      </div>
    </div>
  );
};
