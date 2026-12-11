import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bell,
  Bot,
  OctagonX,
  ShieldAlert,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { JoyConDriveStyle } from '../types/controller';
import { HapticPattern } from '../utils/haptics';

interface AnalogStickProps {
  label: string;
  x: number; // -100..100
  y: number; // -100..100
  accentVar: string;
  lockAxis?: 'x' | 'y' | 'both';
  compact?: boolean;
  onChange: (x: number, y: number) => void;
  onHaptic: (kind: HapticPattern) => void;
}

export const AnalogThumbstick: React.FC<AnalogStickProps> = ({
  label,
  x,
  y,
  accentVar,
  lockAxis = 'both',
  compact = false,
  onChange,
  onHaptic,
}) => {
  const padRef = useRef<HTMLDivElement>(null);
  const pointerIdRef = useRef<number | null>(null);
  const lastZoneRef = useRef<string>('0,0');
  const [isDragging, setIsDragging] = useState(false);

  const updateFromPointer = useCallback(
    (clientX: number, clientY: number) => {
      const el = padRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const maxR = Math.max(20, Math.min(rect.width, rect.height) / 2 - 14);

      let dx = (clientX - cx) / maxR;
      let dy = (cy - clientY) / maxR; // up is +1

      const mag = Math.hypot(dx, dy);
      if (mag > 1) {
        dx /= mag;
        dy /= mag;
      }

      const deadzone = 0.08;
      const nx = lockAxis === 'y' || Math.abs(dx) < deadzone ? 0 : Math.round(dx * 100);
      const ny = lockAxis === 'x' || Math.abs(dy) < deadzone ? 0 : Math.round(dy * 100);

      const zoneKey = `${Math.round(nx / 25)},${Math.round(ny / 25)}`;
      if (zoneKey !== lastZoneRef.current) {
        lastZoneRef.current = zoneKey;
        onHaptic(nx === 0 && ny === 0 ? 'detent' : 'tick');
      }
      onChange(nx, ny);
    },
    [lockAxis, onChange, onHaptic],
  );

  // Strict 1:1 circular travel inside the circular stick well
  const maxTravelPx = compact ? 18 : 22;
  const offsetX = lockAxis === 'y' ? 0 : (x / 100) * maxTravelPx;
  const offsetY = lockAxis === 'x' ? 0 : -(y / 100) * maxTravelPx;
  const isActive =
    (lockAxis === 'y' && y !== 0) ||
    (lockAxis === 'x' && x !== 0) ||
    (lockAxis === 'both' && (x !== 0 || y !== 0));

  const readout =
    lockAxis === 'y'
      ? y === 0
        ? 'CTR'
        : y > 0
          ? `+${y}%`
          : `${y}%`
      : lockAxis === 'x'
        ? x === 0
          ? 'CTR'
          : x < 0
            ? `L ${Math.abs(x)}`
            : `R ${x}`
        : x === 0 && y === 0
          ? 'CTR'
          : `${x},${y}`;

  return (
    <div className="flex flex-col items-center gap-1 shrink-0">
      <div
        ref={padRef}
        onPointerDown={(e) => {
          e.preventDefault();
          pointerIdRef.current = e.pointerId;
          setIsDragging(true);
          e.currentTarget.setPointerCapture(e.pointerId);
          onHaptic('tap');
          updateFromPointer(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (pointerIdRef.current !== e.pointerId) return;
          updateFromPointer(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (pointerIdRef.current !== e.pointerId) return;
          pointerIdRef.current = null;
          setIsDragging(false);
          lastZoneRef.current = '0,0';
          onHaptic('detent');
          onChange(0, 0);
        }}
        onPointerCancel={(e) => {
          if (pointerIdRef.current !== e.pointerId) return;
          pointerIdRef.current = null;
          setIsDragging(false);
          onChange(0, 0);
        }}
        aria-label={label}
        className={[
          'relative shrink-0 aspect-square rounded-full bg-[var(--bg-inset)] border border-[var(--border-strong)] shadow-inner touch-control-surface flex items-center justify-center',
          lockAxis === 'y'
            ? 'cursor-ns-resize'
            : lockAxis === 'x'
              ? 'cursor-ew-resize'
              : 'cursor-grab active:cursor-grabbing',
          compact ? 'w-[84px] h-[84px] sm:w-24 sm:h-24' : 'w-24 h-24 lg:w-28 lg:h-28',
        ].join(' ')}
      >
        {/* Outer circular gate ring */}
        <div className="absolute inset-2 rounded-full border border-dashed border-[var(--border-subtle)] pointer-events-none" />

        {/* Axis guide lines */}
        <div
          className={[
            'absolute inset-x-3 h-px pointer-events-none',
            lockAxis === 'x'
              ? 'bg-[var(--border-strong)]'
              : lockAxis === 'y'
                ? 'bg-[var(--border-subtle)]/35'
                : 'bg-[var(--border-subtle)]',
          ].join(' ')}
        />
        <div
          className={[
            'absolute inset-y-3 w-px pointer-events-none',
            lockAxis === 'y'
              ? 'bg-[var(--border-strong)]'
              : lockAxis === 'x'
                ? 'bg-[var(--border-subtle)]/35'
                : 'bg-[var(--border-subtle)]',
          ].join(' ')}
        />

        {/* End ticks for single-axis circular sticks */}
        {lockAxis === 'y' && (
          <>
            <span
              aria-hidden="true"
              className="absolute top-2 w-2.5 h-px bg-[var(--ink-muted)] pointer-events-none"
            />
            <span
              aria-hidden="true"
              className="absolute bottom-2 w-2.5 h-px bg-[var(--ink-muted)] pointer-events-none"
            />
          </>
        )}
        {lockAxis === 'x' && (
          <>
            <span
              aria-hidden="true"
              className="absolute left-2 h-2.5 w-px bg-[var(--ink-muted)] pointer-events-none"
            />
            <span
              aria-hidden="true"
              className="absolute right-2 h-2.5 w-px bg-[var(--ink-muted)] pointer-events-none"
            />
          </>
        )}

        {/* Circular Joy-Con Thumb Cap */}
        <div
          style={{
            transform: `translate3d(${offsetX}px, ${offsetY}px, 0)`,
            borderColor: isActive ? accentVar : 'var(--border-strong)',
          }}
          className={[
            'relative shrink-0 aspect-square rounded-full bg-[var(--bg-control)] border-2 shadow-lg flex items-center justify-center pointer-events-none',
            isDragging
              ? 'transition-none'
              : 'transition-[transform,border-color] duration-200 ease-out',
            compact ? 'w-11 h-11 sm:w-12 sm:h-12' : 'w-11 h-11 lg:w-13 lg:h-13',
          ].join(' ')}
        >
          <div
            className={[
              'aspect-square rounded-full border border-[var(--border-subtle)] bg-[var(--bg-panel)] flex items-center justify-center',
              compact ? 'w-5 h-5 sm:w-6 sm:h-6' : 'w-6 h-6 lg:w-7 lg:h-7',
            ].join(' ')}
          >
            <span
              style={{ backgroundColor: isActive ? accentVar : 'var(--ink-muted)' }}
              className="w-1.5 h-1.5 rounded-full"
            />
          </div>
        </div>
      </div>

      <span className="font-mono text-[10px] text-[var(--ink-muted)] tabular-nums whitespace-nowrap shrink-0">
        {label} · {readout}
      </span>
    </div>
  );
};

interface LeftJoyConProps {
  styleMode: JoyConDriveStyle;
  stickX: number;
  stickY: number;
  autoMode: boolean;
  muted: boolean;
  orientation: 'portrait' | 'landscape';
  onStickChange: (x: number, y: number) => void;
  onDButtonChange: (dir: 'up' | 'down' | 'left' | 'right', active: boolean) => void;
  onToggleAuto: () => void;
  onToggleMute: () => void;
  onHaptic: (kind: HapticPattern) => void;
}

export const LeftJoyCon: React.FC<LeftJoyConProps> = ({
  styleMode,
  stickX,
  stickY,
  autoMode,
  muted,
  orientation,
  onStickChange,
  onDButtonChange,
  onToggleAuto,
  onToggleMute,
  onHaptic,
}) => {
  const isPortrait = orientation === 'portrait';

  return (
    <div
      style={{
        backgroundColor: 'var(--joy-left-surface)',
        borderColor: 'var(--joy-left-border)',
      }}
      className={[
        'relative flex flex-col justify-between gap-1 border overflow-hidden',
        isPortrait
          ? 'h-full w-full rounded-l-[18px] sm:rounded-l-[20px] rounded-r-[8px] p-1.5 pl-3 sm:p-2 sm:pl-3.5'
          : 'h-full w-full rounded-l-[24px] rounded-r-[6px] p-2.5 pl-4',
      ].join(' ')}
    >
      <div
        style={{ backgroundColor: 'var(--joy-left)' }}
        className="absolute left-0 top-0 bottom-0 w-1.5"
        aria-hidden="true"
      />

      {/* L Shoulder Bumper + Mute */}
      <div className="flex items-center justify-between gap-1 sm:gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => {
            onHaptic('detent');
            onToggleAuto();
          }}
          style={
            autoMode
              ? {
                  backgroundColor: 'var(--joy-left)',
                  color: 'var(--joy-left-ink)',
                  borderColor: 'var(--joy-left)',
                }
              : undefined
          }
          className={[
            'flex-1 min-h-[36px] px-1.5 sm:px-2 rounded-tl-xl rounded-tr rounded-b font-mono text-[10px] sm:text-[11px] font-semibold flex items-center justify-center gap-1 border transition-colors whitespace-nowrap',
            autoMode
              ? ''
              : 'keycap-surface text-[var(--ink-primary)] border-[var(--border-subtle)]',
          ].join(' ')}
        >
          <Bot className="w-3.5 h-3.5 shrink-0" />
          <span>{autoMode ? 'L · AUTO' : 'L · MAN'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onHaptic('tap');
            onToggleMute();
          }}
          aria-label={muted ? 'Unmute buzzer' : 'Mute buzzer'}
          className={[
            'min-h-[36px] min-w-[36px] rounded flex items-center justify-center border font-mono text-xs shrink-0',
            muted
              ? 'bg-[var(--alert-bg)] border-[var(--alert)] text-[var(--alert)]'
              : 'bg-[var(--bg-control)] border-[var(--border-subtle)] text-[var(--ink-secondary)]',
          ].join(' ')}
        >
          {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Left Joy-Con Circular Stick: Up to Down */}
      <div className="flex-1 min-h-0 flex items-center justify-center">
        <AnalogThumbstick
          label={styleMode === 'tank' ? 'L-M1' : 'L-THROT'}
          x={stickX}
          y={stickY}
          accentVar="var(--joy-left)"
          lockAxis="y"
          compact={isPortrait}
          onChange={onStickChange}
          onHaptic={onHaptic}
        />
      </div>

      {/* 4-Way Joy-Con Circular D-Buttons */}
      <div className="shrink-0 flex items-center justify-center">
        <div
          className={[
            'grid grid-cols-3 grid-rows-3 gap-1',
            isPortrait ? 'w-[112px] h-[90px] sm:w-[116px] sm:h-[94px]' : 'w-[106px] h-[84px]',
          ].join(' ')}
        >
          <div />
          <CirclePadBtn
            icon={<ArrowUp className="w-3.5 h-3.5" />}
            label="Up"
            accentVar="var(--joy-left)"
            accentInkVar="var(--joy-left-ink)"
            onHold={(a) => onDButtonChange('up', a)}
            onHaptic={onHaptic}
          />
          <div />
          <CirclePadBtn
            icon={<ArrowLeft className="w-3.5 h-3.5" />}
            label="Left"
            accentVar="var(--joy-left)"
            accentInkVar="var(--joy-left-ink)"
            onHold={(a) => onDButtonChange('left', a)}
            onHaptic={onHaptic}
          />
          <div className="flex items-center justify-center">
            <span className="font-mono text-[9px] text-[var(--ink-muted)]">−</span>
          </div>
          <CirclePadBtn
            icon={<ArrowRight className="w-3.5 h-3.5" />}
            label="Right"
            accentVar="var(--joy-left)"
            accentInkVar="var(--joy-left-ink)"
            onHold={(a) => onDButtonChange('right', a)}
            onHaptic={onHaptic}
          />
          <div />
          <CirclePadBtn
            icon={<ArrowDown className="w-3.5 h-3.5" />}
            label="Down"
            accentVar="var(--joy-left)"
            accentInkVar="var(--joy-left-ink)"
            onHold={(a) => onDButtonChange('down', a)}
            onHaptic={onHaptic}
          />
          <div />
        </div>
      </div>
    </div>
  );
};

interface RightJoyConProps {
  styleMode: JoyConDriveStyle;
  stickX: number;
  stickY: number;
  speedLimitPct: 25 | 60 | 100;
  blockForward: boolean;
  autoMode: boolean;
  orientation: 'portrait' | 'landscape';
  onStickChange: (x: number, y: number) => void;
  onBeep: () => void;
  onStop: () => void;
  onToggleBlockFwd: () => void;
  onToggleAuto: () => void;
  onCyclePowerCap: () => void;
  onHaptic: (kind: HapticPattern) => void;
}

export const RightJoyCon: React.FC<RightJoyConProps> = ({
  styleMode,
  stickX,
  stickY,
  speedLimitPct,
  blockForward,
  autoMode,
  orientation,
  onStickChange,
  onBeep,
  onStop,
  onToggleBlockFwd,
  onToggleAuto,
  onCyclePowerCap,
  onHaptic,
}) => {
  const isPortrait = orientation === 'portrait';

  return (
    <div
      style={{
        backgroundColor: 'var(--joy-right-surface)',
        borderColor: 'var(--joy-right-border)',
      }}
      className={[
        'relative flex flex-col justify-between gap-1 border overflow-hidden',
        isPortrait
          ? 'h-full w-full rounded-r-[18px] sm:rounded-r-[20px] rounded-l-[8px] p-1.5 pr-3 sm:p-2 sm:pr-3.5'
          : 'h-full w-full rounded-r-[24px] rounded-l-[6px] p-2.5 pr-4',
      ].join(' ')}
    >
      <div
        style={{ backgroundColor: 'var(--joy-right)' }}
        className="absolute right-0 top-0 bottom-0 w-1.5"
        aria-hidden="true"
      />

      {/* Power Cap + R Bumper E-STOP */}
      <div className="flex items-center justify-between gap-1 sm:gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => {
            onHaptic('detent');
            onCyclePowerCap();
          }}
          className="min-h-[36px] px-1.5 sm:px-2 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] font-mono text-[10px] sm:text-[11px] font-semibold text-[var(--ink-primary)] tabular-nums whitespace-nowrap shrink-0"
        >
          +{speedLimitPct}%
        </button>

        <button
          type="button"
          onClick={() => {
            onHaptic('estop');
            onStop();
          }}
          className="flex-1 min-h-[36px] px-1.5 sm:px-2 rounded-tr-xl rounded-tl rounded-b bg-[var(--alert-bg)] border border-[var(--alert)]/60 text-[var(--alert)] font-mono text-[10px] sm:text-[11px] font-semibold flex items-center justify-center gap-1 whitespace-nowrap active:scale-[0.98]"
        >
          <OctagonX className="w-3.5 h-3.5 shrink-0" />
          <span>R · STOP</span>
        </button>
      </div>

      {/* ABXY Diamond Face Buttons */}
      <div className="shrink-0 flex items-center justify-center">
        <div
          className={[
            'grid grid-cols-3 grid-rows-3 gap-1',
            isPortrait ? 'w-[114px] h-[90px] sm:w-[118px] sm:h-[94px]' : 'w-[110px] h-[84px]',
          ].join(' ')}
        >
          <div />
          <button
            type="button"
            onClick={() => {
              onHaptic('tap');
              onToggleAuto();
            }}
            title="X: Toggle Autonomous Mode"
            style={
              autoMode
                ? {
                    backgroundColor: 'var(--joy-right)',
                    color: 'var(--joy-right-ink)',
                    borderColor: 'var(--joy-right)',
                  }
                : undefined
            }
            className={[
              'rounded-full border flex flex-col items-center justify-center font-mono text-[10px] font-bold leading-none',
              autoMode
                ? ''
                : 'keycap-surface text-[var(--ink-primary)] border-[var(--border-subtle)]',
            ].join(' ')}
          >
            <span>X</span>
            <span className="text-[7px] opacity-75">AUTO</span>
          </button>
          <div />

          <button
            type="button"
            onClick={() => {
              onHaptic('tap');
              onToggleBlockFwd();
            }}
            title="Y: Toggle Obstacle Guard"
            style={
              blockForward
                ? {
                    backgroundColor: 'var(--joy-right)',
                    color: 'var(--joy-right-ink)',
                    borderColor: 'var(--joy-right)',
                  }
                : undefined
            }
            className={[
              'rounded-full border flex flex-col items-center justify-center font-mono text-[10px] font-bold leading-none',
              blockForward
                ? ''
                : 'keycap-surface text-[var(--ink-secondary)] border-[var(--border-subtle)]',
            ].join(' ')}
          >
            <span>Y</span>
            <span className="text-[7px] opacity-75">GRD</span>
          </button>
          <div className="flex items-center justify-center">
            <ShieldAlert
              style={{
                color: blockForward ? 'var(--joy-right)' : 'var(--ink-muted)',
              }}
              className="w-3.5 h-3.5"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              onHaptic('heavy');
              onBeep();
            }}
            title="A: Beep & Flash"
            className="rounded-full border keycap-surface text-[var(--ink-primary)] border-[var(--border-subtle)] flex flex-col items-center justify-center font-mono text-[10px] font-bold leading-none"
          >
            <Bell className="w-3 h-3" />
            <span className="text-[7px] opacity-75">BEEP</span>
          </button>

          <div />
          <button
            type="button"
            onClick={() => {
              onHaptic('estop');
              onStop();
            }}
            title="B: Stop Motors"
            className="rounded-full border bg-[var(--alert-bg)] border-[var(--alert)]/60 text-[var(--alert)] flex flex-col items-center justify-center font-mono text-[10px] font-bold leading-none active:scale-95"
          >
            <span>B</span>
            <span className="text-[7px] opacity-85">HALT</span>
          </button>
          <div />
        </div>
      </div>

      {/* Right Joy-Con Circular Stick: Left to Right in Arcade, Up to Down in Tank */}
      <div className="flex-1 min-h-0 flex items-center justify-center">
        <AnalogThumbstick
          label={styleMode === 'tank' ? 'R-M2' : 'R-STEER'}
          x={stickX}
          y={stickY}
          accentVar="var(--joy-right)"
          lockAxis={styleMode === 'tank' ? 'y' : 'x'}
          compact={isPortrait}
          onChange={onStickChange}
          onHaptic={onHaptic}
        />
      </div>
    </div>
  );
};

function CirclePadBtn({
  icon,
  label,
  accentVar,
  accentInkVar,
  onHold,
  onHaptic,
}: {
  icon: React.ReactNode;
  label: string;
  accentVar: string;
  accentInkVar: string;
  onHold: (active: boolean) => void;
  onHaptic: (kind: HapticPattern) => void;
}) {
  const [down, setDown] = useState(false);
  const onHoldRef = useRef(onHold);
  onHoldRef.current = onHold;

  useEffect(() => {
    return () => onHoldRef.current(false);
  }, []);

  return (
    <button
      type="button"
      aria-label={label}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        setDown(true);
        onHaptic('tap');
        onHold(true);
      }}
      onPointerUp={(e) => {
        e.preventDefault();
        setDown(false);
        onHaptic('tick');
        onHold(false);
      }}
      onPointerCancel={() => {
        setDown(false);
        onHold(false);
      }}
      style={
        down
          ? {
              backgroundColor: accentVar,
              color: accentInkVar,
              borderColor: accentVar,
            }
          : undefined
      }
      className={[
        'rounded-full border flex items-center justify-center touch-control-surface transition-[background-color,border-color,color,transform] duration-150 ease-out',
        down
          ? 'scale-95'
          : 'keycap-surface text-[var(--ink-primary)] border-[var(--border-subtle)]',
      ].join(' ')}
    >
      {icon}
    </button>
  );
}
