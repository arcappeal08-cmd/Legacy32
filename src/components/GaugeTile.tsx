import React from 'react';
import { ArrowLeft, ArrowRight, EyeOff, Maximize2, Minimize2 } from 'lucide-react';
import { voltageToCapacityPct } from '../services/bleParser';
import {
  BATTERY_PACK_META,
  BatteryPackId,
  GaugeConfig,
  GaugeStyle,
  SensorKey,
  UnitPreferences,
} from '../types/controller';

interface GaugeTileProps {
  config: GaugeConfig;
  index: number;
  rawValue: number | null;
  voltage: number | null;
  batteryPack?: BatteryPackId;
  motorL: number | null;
  motorR: number | null;
  hasPackets: boolean;
  history: number[];
  units: UnitPreferences;
  isConnected: boolean;
  editMode: boolean;
  isSwapSelected: boolean;
  canMovePrev: boolean;
  canMoveNext: boolean;
  onSelectSwap: (id: SensorKey) => void;
  onMove: (id: SensorKey, dir: -1 | 1) => void;
  onToggleSpan: (id: SensorKey) => void;
  onCycleStyle: (id: SensorKey) => void;
  onToggleVisible: (id: SensorKey) => void;
}

const STYLE_LABELS: Record<GaugeStyle, string> = {
  arc: 'Arc',
  bar: 'Bar',
  matrix: 'Num',
  spark: 'Wave',
  battery: 'Cell',
};

function convertValue(
  id: SensorKey,
  raw: number | null,
  units: UnitPreferences,
): { value: number | null; unit: string; min: number; max: number; warnText: string | null } {
  if (id === 'temperature') {
    if (units.temp === 'F') {
      const val = raw !== null ? (raw * 9) / 5 + 32 : null;
      return {
        value: val,
        unit: '°F',
        min: 32,
        max: 122,
        warnText: val !== null && val >= 113 ? '▲ High Temp' : null,
      };
    }
    return {
      value: raw,
      unit: '°C',
      min: 0,
      max: 50,
      warnText: raw !== null && raw >= 45 ? '▲ High Temp' : null,
    };
  }

  if (id === 'humidity') {
    return {
      value: raw,
      unit: '%RH',
      min: 0,
      max: 100,
      warnText: raw !== null && raw >= 85 ? '▲ High RH' : null,
    };
  }

  if (id === 'distance') {
    if (units.distance === 'm') {
      const val = raw !== null ? raw / 100 : null;
      return {
        value: val,
        unit: 'm',
        min: 0,
        max: 1.4,
        warnText: val !== null && val <= 0.15 ? '▲ Obstacle' : null,
      };
    }
    return {
      value: raw,
      unit: 'cm',
      min: 0,
      max: 140,
      warnText: raw !== null && raw <= 15 ? '▲ Obstacle' : null,
    };
  }

  if (id === 'light') {
    return {
      value: raw,
      unit: '%',
      min: 0,
      max: 100,
      warnText: null,
    };
  }

  if (id === 'motors') {
    return {
      value: raw,
      unit: '%',
      min: 0,
      max: 100,
      warnText: null,
    };
  }

  if (id === 'speed') {
    if (units.speed === 'ms') {
      const val = raw !== null ? raw / 3.6 : null;
      return {
        value: val,
        unit: 'm/s',
        min: 0,
        max: 8.5,
        warnText: null,
      };
    }
    return {
      value: raw,
      unit: 'km/h',
      min: 0,
      max: 30,
      warnText: null,
    };
  }

  return {
    value: raw,
    unit: '%',
    min: 0,
    max: 100,
    warnText: raw !== null && raw <= 20 ? '▲ Low Batt' : null,
  };
}

function formatNumber(id: SensorKey, val: number | null, units: UnitPreferences): string {
  if (val === null) return '--';
  if (id === 'distance' && units.distance === 'm') return val.toFixed(2);
  if (id === 'speed' || id === 'temperature') return val.toFixed(1);
  return Math.round(val).toString();
}

export const GaugeTile: React.FC<GaugeTileProps> = ({
  config,
  index,
  rawValue,
  voltage,
  batteryPack = '4aa_alkaline',
  motorL,
  motorR,
  hasPackets,
  history,
  units,
  isConnected,
  editMode,
  isSwapSelected,
  canMovePrev,
  canMoveNext,
  onSelectSwap,
  onMove,
  onToggleSpan,
  onCycleStyle,
  onToggleVisible,
}) => {
  const packMeta = BATTERY_PACK_META[batteryPack] ?? BATTERY_PACK_META['4aa_alkaline'];
  const effectiveRaw =
    config.id === 'battery' && rawValue === null && voltage !== null
      ? voltageToCapacityPct(voltage, batteryPack)
      : rawValue;
  const converted = convertValue(config.id, effectiveRaw, units);
  const lowVoltWarn =
    config.id === 'battery' && voltage !== null && voltage <= packMeta.warnV
      ? `▲ Low ≤${packMeta.warnV}V`
      : null;
  const { value, unit, min, max } = converted;
  const warnText = lowVoltWarn ?? converted.warnText;
  const ratio =
    value !== null ? Math.max(0, Math.min(1, (value - min) / Math.max(0.0001, max - min))) : 0;
  const formatted = formatNumber(config.id, value, units);

  const convertedHistory = history.map((h) => convertValue(config.id, h, units).value ?? 0);
  const histMin = convertedHistory.length > 0 ? Math.min(...convertedHistory) : null;
  const histMax = convertedHistory.length > 0 ? Math.max(...convertedHistory) : null;

  const isAlert = Boolean(warnText);

  const noDataLabel = !isConnected
    ? 'Offline'
    : hasPackets
      ? config.id === 'distance'
        ? 'NO ECHO'
        : config.id === 'battery'
          ? 'No V-Sense'
          : 'NO DATA'
      : 'Awaiting packet';

  return (
    <div
      onClick={() => {
        if (editMode) onSelectSwap(config.id);
      }}
      className={[
        'relative flex flex-col justify-between rounded-md border p-1.5 sm:p-2.5 transition-[background-color,border-color] duration-200 ease-out min-h-0 overflow-hidden',
        config.span === 2 ? 'col-span-2' : 'col-span-1',
        editMode ? 'cursor-pointer' : '',
        isSwapSelected
          ? 'bg-[var(--bg-control)] border-[var(--accent)]'
          : isAlert
            ? 'bg-[var(--alert-bg)] border-[var(--alert)]/70'
            : 'bg-[var(--bg-panel)] border-[var(--border-subtle)]',
      ].join(' ')}
    >
      {/* Milled hardware corner fiducials */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-1 left-1 w-1.5 h-1.5 border-t border-l border-[var(--border-strong)]"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-1 right-1 w-1.5 h-1.5 border-t border-r border-[var(--border-strong)]"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-1 left-1 w-1.5 h-1.5 border-b border-l border-[var(--border-strong)]"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-1 right-1 w-1.5 h-1.5 border-b border-r border-[var(--border-strong)]"
      />

      {/* Top Metadata Row */}
      <div className="flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="font-mono text-[10px] text-[var(--ink-muted)] tabular-nums shrink-0">
            0{index + 1}
          </span>
          <span className="text-xs font-medium tracking-tight text-[var(--ink-secondary)] truncate">
            {config.label}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {warnText ? (
            <span className="font-mono text-[10px] font-semibold text-[var(--alert)] whitespace-nowrap">
              {warnText}
            </span>
          ) : (
            <span className="font-mono text-[10px] text-[var(--ink-muted)] whitespace-nowrap">
              {config.id === 'battery' && voltage !== null
                ? `${voltage.toFixed(2)}V`
                : config.id === 'motors' && motorL !== null && motorR !== null
                  ? `L${motorL} R${motorR}`
                  : config.shortLabel}
            </span>
          )}
        </div>
      </div>

      {/* Main Gauge Visualization Body */}
      <div className="flex-1 min-h-0 flex items-center justify-center py-0.5">
        {config.id === 'motors' && config.style === 'bar' ? (
          <div className="w-full flex flex-col justify-center gap-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono text-xl sm:text-2xl font-semibold tracking-tight text-[var(--ink-primary)] tabular-nums leading-none">
                  {formatted}
                </span>
                <span className="font-mono text-[11px] text-[var(--ink-muted)]">{unit}</span>
              </div>
              <span className="font-mono text-[10px] text-[var(--ink-muted)] tabular-nums">
                {motorL !== null && motorR !== null
                  ? `M1 ${motorL} · M2 ${motorR}`
                  : noDataLabel}
              </span>
            </div>
            {/* Bidirectional L/R PWM bars */}
            <div className="space-y-1">
              <MotorBar label="M1" pwm={motorL} />
              <MotorBar label="M2" pwm={motorR} />
            </div>
          </div>
        ) : config.style === 'battery' ? (
          <div className="w-full flex flex-col justify-center gap-2">
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-1">
                <span className="font-mono text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--ink-primary)] tabular-nums leading-none">
                  {formatted}
                </span>
                <span className="font-mono text-xs text-[var(--ink-secondary)]">{unit}</span>
              </div>
              <span className="font-mono text-[10px] text-[var(--ink-muted)] tabular-nums text-right">
                {voltage !== null
                  ? `${voltage.toFixed(2)}V · ${(voltage / packMeta.cells).toFixed(2)}V/c`
                  : noDataLabel}
              </span>
            </div>

            {/* Hardware Battery Pack Visual Remaining Capacity Indicator */}
            <div className="flex items-center gap-1" aria-label="Remaining battery capacity">
              <div className="relative flex-1 h-5 rounded-sm bg-[var(--bg-inset)] border border-[var(--border-strong)] p-0.5 grid grid-cols-10 gap-0.5 items-stretch">
                {Array.from({ length: 10 }).map((_, cellIdx) => {
                  const threshold = (cellIdx + 1) * 10;
                  const pct = Math.round(ratio * 100);
                  const active = value !== null && pct >= threshold - 4;
                  return (
                    <div
                      key={cellIdx}
                      style={{
                        backgroundColor: active
                          ? isAlert
                            ? 'var(--alert)'
                            : 'var(--accent)'
                          : 'var(--bg-control)',
                      }}
                      className="rounded-[1px] transition-colors duration-200 ease-out"
                    />
                  );
                })}
              </div>
              {/* Positive battery terminal nub */}
              <div
                className="w-1 h-2.5 rounded-r-[1px] bg-[var(--border-strong)] shrink-0"
                aria-hidden="true"
              />
            </div>
          </div>
        ) : config.style === 'arc' ? (
          <div className="w-full h-full flex items-center justify-between gap-1.5 sm:gap-2.5">
            <div className="relative h-full max-h-[54px] sm:max-h-[84px] aspect-square shrink-0 flex items-center justify-center">
              <svg viewBox="0 0 100 100" className="w-full h-full">
                <path
                  d={describeArc(50, 50, 40, 150, 390)}
                  fill="none"
                  stroke="var(--bg-control)"
                  strokeWidth="7"
                  strokeLinecap="butt"
                />
                {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                  const angle = ((150 + t * 240) * Math.PI) / 180;
                  const x1 = 50 + 31 * Math.cos(angle);
                  const y1 = 50 + 31 * Math.sin(angle);
                  const x2 = 50 + 35 * Math.cos(angle);
                  const y2 = 50 + 35 * Math.sin(angle);
                  return (
                    <line
                      key={t}
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke="var(--border-strong)"
                      strokeWidth="1.2"
                    />
                  );
                })}
                <path
                  d={describeArc(50, 50, 40, 150, 390)}
                  fill="none"
                  stroke={isAlert ? 'var(--alert)' : 'var(--accent)'}
                  strokeWidth="7"
                  strokeLinecap="butt"
                  strokeDasharray={ARC_240_LEN}
                  strokeDashoffset={
                    value !== null ? ARC_240_LEN * (1 - ratio) : ARC_240_LEN
                  }
                  style={{
                    opacity: value !== null && ratio > 0.005 ? 1 : 0,
                    transition:
                      'stroke-dashoffset 280ms cubic-bezier(0.22, 1, 0.36, 1), stroke 220ms ease, opacity 200ms ease',
                  }}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center pt-1">
                <span className="font-mono text-[9px] text-[var(--ink-muted)] tabular-nums">
                  {value !== null ? `${Math.round(ratio * 100)}%` : 'OFF'}
                </span>
              </div>
            </div>

            <div className="flex-1 min-w-0 flex flex-col items-end justify-center">
              <div className="flex items-baseline justify-end gap-1 sm:gap-1.5">
                <span className="font-mono text-xl sm:text-2xl lg:text-3xl font-semibold tracking-tight text-[var(--ink-primary)] tabular-nums leading-none">
                  {formatted}
                </span>
                <span className="font-mono text-[10px] sm:text-xs text-[var(--ink-secondary)] shrink-0">
                  {unit}
                </span>
              </div>
              <span className="mt-0.5 sm:mt-1 font-mono text-[9px] sm:text-[10px] text-[var(--ink-muted)] tabular-nums truncate max-w-full">
                {value === null ? noDataLabel : `${min}–${max} ${unit}`}
              </span>
            </div>
          </div>
        ) : config.style === 'bar' ? (
          <div className="w-full flex flex-col justify-center gap-1.5 sm:gap-2">
            <div className="flex items-baseline justify-between gap-1.5 sm:gap-2">
              <div className="flex items-baseline gap-1 sm:gap-1.5">
                <span className="font-mono text-xl sm:text-2xl lg:text-3xl font-semibold tracking-tight text-[var(--ink-primary)] tabular-nums leading-none">
                  {formatted}
                </span>
                <span className="font-mono text-[10px] sm:text-xs text-[var(--ink-secondary)]">{unit}</span>
              </div>
              <span className="font-mono text-[9px] sm:text-[10px] text-[var(--ink-muted)] tabular-nums truncate">
                {value !== null ? `${Math.round(ratio * 100)}%` : noDataLabel}
              </span>
            </div>

            <div className="grid grid-cols-16 gap-0.5 sm:gap-1 h-3 sm:h-3.5 items-stretch" aria-hidden="true">
              {Array.from({ length: 16 }).map((_, segIdx) => {
                const threshold = (segIdx + 1) / 16;
                const active = value !== null && ratio >= threshold - 0.02;
                return (
                  <div
                    key={segIdx}
                    style={{
                      backgroundColor: active
                        ? isAlert
                          ? 'var(--alert)'
                          : 'var(--accent)'
                        : 'var(--bg-control)',
                    }}
                    className="rounded-[1px] transition-colors duration-200 ease-out"
                  />
                );
              })}
            </div>
          </div>
        ) : config.style === 'matrix' ? (
          <div className="w-full flex flex-col justify-center gap-1 sm:gap-1.5">
            <div className="flex items-baseline justify-between gap-1.5">
              <div className="flex items-baseline gap-1 sm:gap-1.5">
                <span className="font-mono text-xl sm:text-2xl lg:text-3xl font-semibold tracking-tight text-[var(--ink-primary)] tabular-nums leading-none">
                  {formatted}
                </span>
                <span className="font-mono text-[10px] sm:text-xs text-[var(--ink-secondary)]">{unit}</span>
              </div>
              {value === null && (
                <span className="font-mono text-[9px] sm:text-[10px] text-[var(--ink-muted)] truncate">{noDataLabel}</span>
              )}
            </div>
            <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-1 font-mono text-[9px] sm:text-[10px] text-[var(--ink-muted)] tabular-nums">
              <span>
                Min {histMin !== null ? formatNumber(config.id, histMin, units) : '--'}
              </span>
              <span>
                Max {histMax !== null ? formatNumber(config.id, histMax, units) : '--'}
              </span>
            </div>
          </div>
        ) : (
          <div className="w-full h-full flex flex-col justify-between gap-1">
            <div className="flex items-baseline justify-between gap-1.5 sm:gap-2">
              <div className="flex items-baseline gap-1 sm:gap-1.5">
                <span className="font-mono text-xl sm:text-2xl lg:text-3xl font-semibold tracking-tight text-[var(--ink-primary)] tabular-nums leading-none">
                  {formatted}
                </span>
                <span className="font-mono text-[10px] sm:text-xs text-[var(--ink-secondary)]">{unit}</span>
              </div>
              <span className="font-mono text-[9px] sm:text-[10px] text-[var(--ink-muted)] tabular-nums truncate">
                {convertedHistory.length > 0 ? `${convertedHistory.length} pts` : noDataLabel}
              </span>
            </div>

            <div className="w-full flex-1 min-h-[26px] max-h-[46px] bg-[var(--bg-inset)] border border-[var(--border-subtle)] rounded-sm px-1 py-0.5 flex items-center">
              {convertedHistory.length >= 2 ? (
                <SparklineSvg data={convertedHistory} alert={isAlert} />
              ) : (
                <div className="w-full flex items-center justify-center">
                  <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                    {noDataLabel}
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Footer / Edit Controls */}
      {editMode ? (
        <div
          className="mt-1 pt-1 border-t border-[var(--border-subtle)] flex items-center justify-between gap-1 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={!canMovePrev}
              onClick={() => onMove(config.id, -1)}
              aria-label={`Move ${config.label} earlier`}
              className="h-7 w-7 flex items-center justify-center rounded bg-[var(--bg-control)] border border-[var(--border-strong)] text-[var(--ink-primary)] disabled:opacity-30"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={!canMoveNext}
              onClick={() => onMove(config.id, 1)}
              aria-label={`Move ${config.label} later`}
              className="h-7 w-7 flex items-center justify-center rounded bg-[var(--bg-control)] border border-[var(--border-strong)] text-[var(--ink-primary)] disabled:opacity-30"
            >
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onCycleStyle(config.id)}
              className="h-7 px-2 flex items-center justify-center rounded bg-[var(--bg-control)] border border-[var(--border-strong)] font-mono text-[10px] text-[var(--ink-primary)] whitespace-nowrap shrink-0"
            >
              {STYLE_LABELS[config.style]}
            </button>
            <button
              type="button"
              onClick={() => onToggleSpan(config.id)}
              aria-label={`Toggle ${config.label} width`}
              className="h-7 px-1.5 flex items-center gap-1 rounded bg-[var(--bg-control)] border border-[var(--border-strong)] font-mono text-[10px] text-[var(--ink-primary)] whitespace-nowrap shrink-0"
            >
              {config.span === 2 ? (
                <>
                  <Minimize2 className="w-3 h-3" />
                  <span>2×</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3 h-3" />
                  <span>1×</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => onToggleVisible(config.id)}
              aria-label={`Hide ${config.label}`}
              className="h-7 w-7 flex items-center justify-center rounded bg-[var(--bg-control)] border border-[var(--border-strong)] text-[var(--ink-secondary)]"
            >
              <EyeOff className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between text-[10px] font-mono text-[var(--ink-muted)] shrink-0">
          <span>
            {config.id === 'battery'
              ? packMeta.shortLabel
              : isConnected
                ? hasPackets
                  ? 'Live'
                  : 'Linked'
                : 'Standby'}
          </span>
          <span className="tabular-nums">
            {config.id === 'battery'
              ? `${packMeta.minV.toFixed(1)}–${packMeta.maxV.toFixed(1)} V`
              : `${min}–${max} ${unit}`}
          </span>
        </div>
      )}
    </div>
  );
};

function MotorBar({ label, pwm }: { label: string; pwm: number | null }) {
  const pct = pwm !== null ? Math.min(100, Math.abs(pwm / 255) * 50) : 0;
  const isFwd = (pwm ?? 0) >= 0;
  return (
    <div className="flex items-center gap-1.5">
      <span className="font-mono text-[9px] text-[var(--ink-muted)] w-4">{label}</span>
      <div className="relative flex-1 h-2 rounded-xs bg-[var(--bg-inset)] border border-[var(--border-subtle)] overflow-hidden">
        <div className="absolute inset-y-0 left-1/2 w-px bg-[var(--border-strong)]" />
        <div
          style={{
            left: isFwd ? '50%' : `${50 - pct}%`,
            width: `${pct}%`,
            opacity: pwm !== null && pct > 0.5 ? 1 : 0,
            backgroundColor: isFwd ? 'var(--accent)' : 'var(--alert)',
          }}
          className="absolute inset-y-0 transition-[left,width,opacity,background-color] duration-200 ease-out"
        />
      </div>
    </div>
  );
}

function SparklineSvg({ data, alert }: { data: number[]; alert: boolean }) {
  const min = Math.min(...data);
  const max = Math.max(...data);
  const span = max - min || 1;
  const width = 120;
  const height = 32;

  const points = data
    .map((v, i) => {
      const x = (i / Math.max(1, data.length - 1)) * width;
      const y = height - 3 - ((v - min) / span) * (height - 6);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="w-full h-full">
      <line
        x1="0"
        y1={height / 2}
        x2={width}
        y2={height / 2}
        stroke="var(--border-subtle)"
        strokeDasharray="2 2"
      />
      <polyline
        fill="none"
        stroke={alert ? 'var(--alert)' : 'var(--accent)'}
        strokeWidth="1.6"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
}

const ARC_240_LEN = (2 * Math.PI * 40 * 240) / 360;

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number,
) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';
  return ['M', start.x, start.y, 'A', r, r, 0, largeArcFlag, 0, end.x, end.y].join(' ');
}
