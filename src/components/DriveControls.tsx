import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Lightbulb,
  OctagonX,
  Volume2,
} from 'lucide-react';
import { ControlMode } from '../types/controller';
import { HapticPattern } from '../utils/haptics';

interface UseDriveStateOptions {
  mode: ControlMode;
  speedLimitPct: 25 | 60 | 100;
  springReturnThrottle: boolean;
  springReturnSteering: boolean;
  onDriveChange: (throttle: number, steer: number) => void;
  onEmergencyStop: () => void;
  onHaptic: (kind: HapticPattern) => void;
}

export function useDriveState({
  mode,
  speedLimitPct,
  springReturnThrottle,
  springReturnSteering,
  onDriveChange,
  onEmergencyStop,
  onHaptic,
}: UseDriveStateOptions) {
  const [throttle, setThrottle] = useState(0);
  const [steer, setSteer] = useState(0);
  const [hornActive, setHornActive] = useState(false);
  const [pressedKeys, setPressedKeys] = useState({
    fwd: false,
    rev: false,
    left: false,
    right: false,
  });

  const throttleRef = useRef(0);
  const steerRef = useRef(0);
  const lastThrottleDetentRef = useRef(0);
  const lastSteerDetentRef = useRef(0);

  const emitDrive = useCallback(
    (rawT: number, rawS: number) => {
      const scaledT = Math.round((rawT * speedLimitPct) / 100);
      const scaledS = Math.round(rawS);
      throttleRef.current = rawT;
      steerRef.current = rawS;
      onDriveChange(scaledT, scaledS);
    },
    [onDriveChange, speedLimitPct],
  );

  useEffect(() => {
    emitDrive(throttleRef.current, steerRef.current);
  }, [speedLimitPct, emitDrive]);

  useEffect(() => {
    if (mode !== 'dpad') return;
    const t = (pressedKeys.fwd ? 100 : 0) + (pressedKeys.rev ? -100 : 0);
    const s = (pressedKeys.right ? 100 : 0) + (pressedKeys.left ? -100 : 0);
    setThrottle(t);
    setSteer(s);
    emitDrive(t, s);
  }, [mode, pressedKeys, emitDrive]);

  const handleEmergencyStop = useCallback(() => {
    setThrottle(0);
    setSteer(0);
    setPressedKeys({ fwd: false, rev: false, left: false, right: false });
    onHaptic('estop');
    onEmergencyStop();
  }, [onEmergencyStop, onHaptic]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      const key = e.key.toLowerCase();
      if (key === ' ') {
        e.preventDefault();
        handleEmergencyStop();
        return;
      }
      if (key === 'w' || key === 'arrowup') {
        setPressedKeys((p) => (p.fwd ? p : { ...p, fwd: true }));
        if (mode !== 'dpad') {
          setThrottle(100);
          emitDrive(100, steerRef.current);
        }
      } else if (key === 's' || key === 'arrowdown') {
        setPressedKeys((p) => (p.rev ? p : { ...p, rev: true }));
        if (mode !== 'dpad') {
          setThrottle(-100);
          emitDrive(-100, steerRef.current);
        }
      } else if (key === 'a' || key === 'arrowleft') {
        setPressedKeys((p) => (p.left ? p : { ...p, left: true }));
        if (mode !== 'dpad') {
          setSteer(-100);
          emitDrive(throttleRef.current, -100);
        }
      } else if (key === 'd' || key === 'arrowright') {
        setPressedKeys((p) => (p.right ? p : { ...p, right: true }));
        if (mode !== 'dpad') {
          setSteer(100);
          emitDrive(throttleRef.current, 100);
        }
      }
    };

    const up = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (key === 'w' || key === 'arrowup') {
        setPressedKeys((p) => ({ ...p, fwd: false }));
        if (mode !== 'dpad' && springReturnThrottle) {
          setThrottle(0);
          emitDrive(0, steerRef.current);
        }
      } else if (key === 's' || key === 'arrowdown') {
        setPressedKeys((p) => ({ ...p, rev: false }));
        if (mode !== 'dpad' && springReturnThrottle) {
          setThrottle(0);
          emitDrive(0, steerRef.current);
        }
      } else if (key === 'a' || key === 'arrowleft') {
        setPressedKeys((p) => ({ ...p, left: false }));
        if (mode !== 'dpad' && springReturnSteering) {
          setSteer(0);
          emitDrive(throttleRef.current, 0);
        }
      } else if (key === 'd' || key === 'arrowright') {
        setPressedKeys((p) => ({ ...p, right: false }));
        if (mode !== 'dpad' && springReturnSteering) {
          setSteer(0);
          emitDrive(throttleRef.current, 0);
        }
      }
    };

    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [emitDrive, handleEmergencyStop, mode, springReturnSteering, springReturnThrottle]);

  const handleThrottleSlider = useCallback(
    (val: number) => {
      const rounded = Math.abs(val) < 6 ? 0 : Math.round(val);
      const detent = Math.round(rounded / 25);
      if (detent !== lastThrottleDetentRef.current) {
        lastThrottleDetentRef.current = detent;
        onHaptic(rounded === 0 ? 'detent' : 'tick');
      }
      setThrottle(rounded);
      emitDrive(rounded, steerRef.current);
    },
    [emitDrive, onHaptic],
  );

  const handleSteerSlider = useCallback(
    (val: number) => {
      const rounded = Math.abs(val) < 6 ? 0 : Math.round(val);
      const detent = Math.round(rounded / 25);
      if (detent !== lastSteerDetentRef.current) {
        lastSteerDetentRef.current = detent;
        onHaptic(rounded === 0 ? 'detent' : 'tick');
      }
      setSteer(rounded);
      emitDrive(throttleRef.current, rounded);
    },
    [emitDrive, onHaptic],
  );

  return {
    throttle,
    steer,
    hornActive,
    setHornActive,
    pressedKeys,
    setPressedKeys,
    handleThrottleSlider,
    handleSteerSlider,
    handleEmergencyStop,
  };
}

interface ThrottleControlProps {
  mode: ControlMode;
  throttle: number;
  speedLimitPct: 25 | 60 | 100;
  springReturnThrottle: boolean;
  pressedFwd: boolean;
  pressedRev: boolean;
  onSliderChange: (val: number) => void;
  onHoldFwd: (active: boolean) => void;
  onHoldRev: (active: boolean) => void;
  onHaptic: (kind: HapticPattern) => void;
}

export const ThrottleControl: React.FC<ThrottleControlProps> = ({
  mode,
  throttle,
  speedLimitPct,
  springReturnThrottle,
  pressedFwd,
  pressedRev,
  onSliderChange,
  onHoldFwd,
  onHoldRev,
  onHaptic,
}) => {
  if (mode === 'sticks') {
    return (
      <VerticalAxisSlider
        label="Throttle"
        value={throttle}
        scaledPct={Math.round((throttle * speedLimitPct) / 100)}
        springReturn={springReturnThrottle}
        onChange={onSliderChange}
        onPressStart={() => onHaptic('tap')}
        onRelease={() => onHaptic('detent')}
      />
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-1.5 w-full">
      <div className="flex items-center justify-between px-0.5 shrink-0">
        <span className="text-[11px] font-medium text-[var(--ink-secondary)]">Drive</span>
        <span className="font-mono text-[11px] text-[var(--ink-primary)] tabular-nums">
          {Math.round((throttle * speedLimitPct) / 100)}%
        </span>
      </div>
      <div className="flex-1 min-h-0 grid grid-rows-2 gap-2">
        <HoldKeycap
          active={pressedFwd}
          label="FWD"
          icon={<ArrowUp className="w-6 h-6" />}
          onHoldChange={(active) => {
            onHaptic(active ? 'tap' : 'tick');
            onHoldFwd(active);
          }}
        />
        <HoldKeycap
          active={pressedRev}
          label="REV"
          icon={<ArrowDown className="w-6 h-6" />}
          onHoldChange={(active) => {
            onHaptic(active ? 'tap' : 'tick');
            onHoldRev(active);
          }}
        />
      </div>
    </div>
  );
};

interface SteeringControlProps {
  mode: ControlMode;
  steer: number;
  springReturnSteering: boolean;
  pressedLeft: boolean;
  pressedRight: boolean;
  onSliderChange: (val: number) => void;
  onHoldLeft: (active: boolean) => void;
  onHoldRight: (active: boolean) => void;
  onHaptic: (kind: HapticPattern) => void;
}

export const SteeringControl: React.FC<SteeringControlProps> = ({
  mode,
  steer,
  springReturnSteering,
  pressedLeft,
  pressedRight,
  onSliderChange,
  onHoldLeft,
  onHoldRight,
  onHaptic,
}) => {
  if (mode === 'sticks') {
    return (
      <HorizontalAxisSlider
        label="Steering"
        value={steer}
        springReturn={springReturnSteering}
        onChange={onSliderChange}
        onPressStart={() => onHaptic('tap')}
        onRelease={() => onHaptic('detent')}
      />
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-1.5 w-full">
      <div className="flex items-center justify-between px-0.5 shrink-0">
        <span className="text-[11px] font-medium text-[var(--ink-secondary)]">Steer</span>
        <span className="font-mono text-[11px] text-[var(--ink-primary)] tabular-nums">
          {steer === 0 ? '0°' : steer < 0 ? `L ${Math.abs(steer)}` : `R ${steer}`}
        </span>
      </div>
      <div className="flex-1 min-h-0 grid grid-cols-2 gap-2">
        <HoldKeycap
          active={pressedLeft}
          label="LEFT"
          icon={<ArrowLeft className="w-6 h-6" />}
          onHoldChange={(active) => {
            onHaptic(active ? 'tap' : 'tick');
            onHoldLeft(active);
          }}
        />
        <HoldKeycap
          active={pressedRight}
          label="RIGHT"
          icon={<ArrowRight className="w-6 h-6" />}
          onHoldChange={(active) => {
            onHaptic(active ? 'tap' : 'tick');
            onHoldRight(active);
          }}
        />
      </div>
    </div>
  );
};

interface AuxControlDeckProps {
  speedLimitPct: 25 | 60 | 100;
  lightsOn: boolean;
  hornActive: boolean;
  isConnected: boolean;
  layout?: 'stacked' | 'compact-row';
  onSpeedLimitChange: (limit: 25 | 60 | 100) => void;
  onToggleLights: () => void;
  onHornPress: (active: boolean) => void;
  onEmergencyStop: () => void;
  onHaptic: (kind: HapticPattern) => void;
}

export const AuxControlDeck: React.FC<AuxControlDeckProps> = ({
  speedLimitPct,
  lightsOn,
  hornActive,
  isConnected,
  layout = 'stacked',
  onSpeedLimitChange,
  onToggleLights,
  onHornPress,
  onEmergencyStop,
  onHaptic,
}) => {
  if (layout === 'compact-row') {
    return (
      <div className="flex flex-col gap-1.5 shrink-0 w-full">
        <div className="flex items-center gap-1.5">
          <div className="grid grid-cols-3 gap-1 bg-[var(--bg-inset)] border border-[var(--border-subtle)] rounded-md p-0.5 shrink-0">
            {([25, 60, 100] as const).map((pct) => {
              const active = speedLimitPct === pct;
              return (
                <button
                  key={pct}
                  type="button"
                  onClick={() => {
                    onHaptic('detent');
                    onSpeedLimitChange(pct);
                  }}
                  className={[
                    'min-h-[38px] px-2 rounded-[4px] font-mono text-[11px] font-medium tabular-nums transition-colors whitespace-nowrap',
                    active
                      ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                      : 'text-[var(--ink-secondary)]',
                  ].join(' ')}
                >
                  {pct}%
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => {
              onHaptic('tap');
              onToggleLights();
            }}
            aria-label="Toggle lights"
            className={[
              'min-h-[42px] px-2.5 rounded-md border flex items-center justify-center gap-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0',
              lightsOn
                ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                : 'keycap-surface text-[var(--ink-primary)] border-[var(--border-subtle)]',
            ].join(' ')}
          >
            <Lightbulb className="w-4 h-4 shrink-0" />
            <span className="hidden min-[390px]:inline">LED</span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              onHaptic('heavy');
              onHornPress(true);
            }}
            onPointerUp={() => onHornPress(false)}
            onPointerCancel={() => onHornPress(false)}
            aria-label="Beep buzzer"
            className={[
              'min-h-[42px] px-2.5 rounded-md border flex items-center justify-center gap-1 text-xs font-medium transition-colors touch-control-surface whitespace-nowrap shrink-0',
              hornActive
                ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                : 'keycap-surface text-[var(--ink-primary)] border-[var(--border-subtle)]',
            ].join(' ')}
          >
            <Volume2 className="w-4 h-4 shrink-0" />
            <span className="hidden min-[390px]:inline">Beep</span>
          </button>

          <button
            type="button"
            onClick={onEmergencyStop}
            className={[
              'flex-1 min-h-[42px] px-2.5 rounded-md border font-mono text-xs font-semibold tracking-wider flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap active:scale-[0.98]',
              isConnected
                ? 'bg-[var(--alert-bg)] border-[var(--alert)]/70 text-[var(--alert)]'
                : 'bg-[var(--bg-control)] border-[var(--border-strong)] text-[var(--ink-primary)]',
            ].join(' ')}
          >
            <OctagonX className="w-4 h-4 shrink-0" />
            <span>STOP</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2 shrink-0 w-full">
      <div className="bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-md p-1.5">
        <div className="flex items-center justify-between px-1 mb-1">
          <span className="text-[10px] font-medium text-[var(--ink-muted)]">Power Cap</span>
          <span className="font-mono text-[10px] text-[var(--ink-primary)] tabular-nums">
            {speedLimitPct}%
          </span>
        </div>
        <div className="grid grid-cols-3 gap-1">
          {([25, 60, 100] as const).map((pct) => {
            const active = speedLimitPct === pct;
            return (
              <button
                key={pct}
                type="button"
                onClick={() => {
                  onHaptic('detent');
                  onSpeedLimitChange(pct);
                }}
                className={[
                  'min-h-[36px] rounded-[4px] font-mono text-xs font-medium tabular-nums transition-colors whitespace-nowrap',
                  active
                    ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                    : 'bg-[var(--bg-control)] text-[var(--ink-secondary)] border border-[var(--border-subtle)]',
                ].join(' ')}
              >
                {pct}%
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => {
            onHaptic('tap');
            onToggleLights();
          }}
          className={[
            'min-h-[42px] rounded-md border px-2 flex items-center justify-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap',
            lightsOn
              ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
              : 'keycap-surface text-[var(--ink-primary)] border-[var(--border-subtle)]',
          ].join(' ')}
        >
          <Lightbulb className="w-4 h-4 shrink-0" />
          <span>Lights</span>
        </button>

        <button
          type="button"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            onHaptic('heavy');
            onHornPress(true);
          }}
          onPointerUp={() => onHornPress(false)}
          onPointerCancel={() => onHornPress(false)}
          className={[
            'min-h-[42px] rounded-md border px-2 flex items-center justify-center gap-1.5 text-xs font-medium transition-colors touch-control-surface whitespace-nowrap',
            hornActive
              ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
              : 'keycap-surface text-[var(--ink-primary)] border-[var(--border-subtle)]',
          ].join(' ')}
        >
          <Volume2 className="w-4 h-4 shrink-0" />
          <span>Beep</span>
        </button>
      </div>

      <button
        type="button"
        onClick={onEmergencyStop}
        className={[
          'min-h-[46px] w-full rounded-md border font-mono text-xs font-semibold tracking-wider flex items-center justify-center gap-2 transition-colors whitespace-nowrap active:scale-[0.99]',
          isConnected
            ? 'bg-[var(--alert-bg)] border-[var(--alert)]/70 text-[var(--alert)]'
            : 'bg-[var(--bg-control)] border-[var(--border-strong)] text-[var(--ink-primary)]',
        ].join(' ')}
      >
        <OctagonX className="w-4 h-4 shrink-0" />
        <span>E-STOP</span>
      </button>
    </div>
  );
};

interface VerticalSliderProps {
  label: string;
  value: number;
  scaledPct: number;
  springReturn: boolean;
  onChange: (val: number) => void;
  onPressStart: () => void;
  onRelease: () => void;
}

const VerticalAxisSlider: React.FC<VerticalSliderProps> = ({
  label,
  value,
  scaledPct,
  springReturn,
  onChange,
  onPressStart,
  onRelease,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const activePointerRef = useRef<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const computeFromClientY = (clientY: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 26;
    const usable = Math.max(20, rect.height - pad * 2);
    const rel = (clientY - (rect.top + pad)) / usable;
    const clamped = Math.max(0, Math.min(1, rel));
    onChange((0.5 - clamped) * 200);
  };

  const pctFromTop = 50 - (value / 100) * 40;

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-1.5 w-full">
      <div className="flex items-center justify-between px-0.5 shrink-0">
        <span className="text-[11px] font-medium text-[var(--ink-secondary)]">{label}</span>
        <span className="font-mono text-[11px] text-[var(--ink-primary)] tabular-nums">
          {scaledPct > 0 ? `+${scaledPct}` : scaledPct}%
        </span>
      </div>

      <div
        ref={trackRef}
        onPointerDown={(e) => {
          e.preventDefault();
          activePointerRef.current = e.pointerId;
          setIsDragging(true);
          e.currentTarget.setPointerCapture(e.pointerId);
          onPressStart();
          computeFromClientY(e.clientY);
        }}
        onPointerMove={(e) => {
          if (activePointerRef.current !== e.pointerId) return;
          computeFromClientY(e.clientY);
        }}
        onPointerUp={(e) => {
          if (activePointerRef.current !== e.pointerId) return;
          activePointerRef.current = null;
          setIsDragging(false);
          if (springReturn) onChange(0);
          onRelease();
        }}
        onPointerCancel={(e) => {
          if (activePointerRef.current !== e.pointerId) return;
          activePointerRef.current = null;
          setIsDragging(false);
          if (springReturn) onChange(0);
        }}
        className="relative flex-1 min-h-[120px] rounded-md bg-[var(--bg-inset)] border border-[var(--border-subtle)] touch-control-surface cursor-ns-resize overflow-hidden flex items-center justify-center"
      >
        <div className="absolute inset-y-4 w-px bg-[var(--border-subtle)]" />
        <div className="absolute inset-x-3 top-1/2 h-px bg-[var(--border-strong)]" />
        {[-75, -50, -25, 25, 50, 75].map((tick) => (
          <div
            key={tick}
            style={{ top: `${50 - (tick / 100) * 40}%` }}
            className="absolute left-2.5 right-2.5 flex justify-between pointer-events-none"
          >
            <span className="w-2 h-px bg-[var(--border-subtle)]" />
            <span className="w-2 h-px bg-[var(--border-subtle)]" />
          </div>
        ))}

        <div
          style={{
            top: value >= 0 ? `${pctFromTop}%` : '50%',
            height: `${Math.abs(value) * 0.4}%`,
            backgroundColor: 'var(--accent)',
          }}
          className={[
            'absolute w-2 rounded-xs opacity-80 pointer-events-none',
            isDragging ? '' : 'transition-[top,height] duration-200 ease-out',
          ].join(' ')}
        />

        <div
          style={{ top: `${pctFromTop}%` }}
          className={[
            'absolute left-2 right-2 -translate-y-1/2 h-11 rounded-[4px] bg-[var(--bg-control)] border border-[var(--border-strong)] shadow-md flex items-center justify-between px-2 pointer-events-none',
            isDragging ? '' : 'transition-[top] duration-200 ease-out',
          ].join(' ')}
        >
          <span className="w-1.5 h-4 rounded-xs bg-[var(--border-strong)]" />
          <span className="font-mono text-[10px] font-semibold text-[var(--ink-primary)] tabular-nums">
            {value === 0 ? 'IDLE' : value > 0 ? 'FWD' : 'REV'}
          </span>
          <span className="w-1.5 h-4 rounded-xs bg-[var(--border-strong)]" />
        </div>
      </div>
    </div>
  );
};

interface HorizontalSliderProps {
  label: string;
  value: number;
  springReturn: boolean;
  onChange: (val: number) => void;
  onPressStart: () => void;
  onRelease: () => void;
}

const HorizontalAxisSlider: React.FC<HorizontalSliderProps> = ({
  label,
  value,
  springReturn,
  onChange,
  onPressStart,
  onRelease,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const activePointerRef = useRef<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const computeFromClientX = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 26;
    const usable = Math.max(20, rect.width - pad * 2);
    const rel = (clientX - (rect.left + pad)) / usable;
    const clamped = Math.max(0, Math.min(1, rel));
    onChange((clamped - 0.5) * 200);
  };

  const pctFromLeft = 50 + (value / 100) * 40;

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-1.5 w-full">
      <div className="flex items-center justify-between px-0.5 shrink-0">
        <span className="text-[11px] font-medium text-[var(--ink-secondary)]">{label}</span>
        <span className="font-mono text-[11px] text-[var(--ink-primary)] tabular-nums">
          {value === 0 ? '0°' : value < 0 ? `L ${Math.abs(value)}` : `R ${value}`}
        </span>
      </div>

      <div
        ref={trackRef}
        onPointerDown={(e) => {
          e.preventDefault();
          activePointerRef.current = e.pointerId;
          setIsDragging(true);
          e.currentTarget.setPointerCapture(e.pointerId);
          onPressStart();
          computeFromClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (activePointerRef.current !== e.pointerId) return;
          computeFromClientX(e.clientX);
        }}
        onPointerUp={(e) => {
          if (activePointerRef.current !== e.pointerId) return;
          activePointerRef.current = null;
          setIsDragging(false);
          if (springReturn) onChange(0);
          onRelease();
        }}
        onPointerCancel={(e) => {
          if (activePointerRef.current !== e.pointerId) return;
          activePointerRef.current = null;
          setIsDragging(false);
          if (springReturn) onChange(0);
        }}
        className="relative flex-1 min-h-[100px] rounded-md bg-[var(--bg-inset)] border border-[var(--border-subtle)] touch-control-surface cursor-ew-resize overflow-hidden flex items-center justify-center"
      >
        <div className="absolute inset-x-4 h-px bg-[var(--border-subtle)]" />
        <div className="absolute inset-y-3 left-1/2 w-px bg-[var(--border-strong)]" />
        {[-75, -50, -25, 25, 50, 75].map((tick) => (
          <div
            key={tick}
            style={{ left: `${50 + (tick / 100) * 40}%` }}
            className="absolute top-2.5 bottom-2.5 flex flex-col justify-between pointer-events-none"
          >
            <span className="h-2 w-px bg-[var(--border-subtle)]" />
            <span className="h-2 w-px bg-[var(--border-subtle)]" />
          </div>
        ))}

        <div
          style={{
            left: value >= 0 ? '50%' : `${pctFromLeft}%`,
            width: `${Math.abs(value) * 0.4}%`,
            backgroundColor: 'var(--accent)',
          }}
          className={[
            'absolute h-2 rounded-xs opacity-80 pointer-events-none',
            isDragging ? '' : 'transition-[left,width] duration-200 ease-out',
          ].join(' ')}
        />

        <div
          style={{ left: `${pctFromLeft}%` }}
          className={[
            'absolute top-3 bottom-3 -translate-x-1/2 w-11 rounded-[4px] bg-[var(--bg-control)] border border-[var(--border-strong)] shadow-md flex flex-col items-center justify-between py-2 pointer-events-none',
            isDragging ? '' : 'transition-[left] duration-200 ease-out',
          ].join(' ')}
        >
          <span className="w-4 h-1 rounded-xs bg-[var(--border-strong)]" />
          <span className="font-mono text-[10px] font-semibold text-[var(--ink-primary)] tabular-nums">
            {value === 0 ? 'CTR' : value < 0 ? 'L' : 'R'}
          </span>
          <span className="w-4 h-1 rounded-xs bg-[var(--border-strong)]" />
        </div>
      </div>
    </div>
  );
};

interface HoldKeycapProps {
  active: boolean;
  label: string;
  icon: React.ReactNode;
  onHoldChange: (active: boolean) => void;
}

const HoldKeycap: React.FC<HoldKeycapProps> = ({
  active,
  label,
  icon,
  onHoldChange,
}) => {
  return (
    <button
      type="button"
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        onHoldChange(true);
      }}
      onPointerUp={(e) => {
        e.preventDefault();
        onHoldChange(false);
      }}
      onPointerCancel={() => onHoldChange(false)}
      className={[
        'w-full h-full min-h-[50px] rounded-md border flex flex-col items-center justify-center gap-1 transition-[transform,background-color,border-color,color,box-shadow] duration-150 ease-out touch-control-surface',
        active
          ? 'keycap-pressed border-[var(--accent)] text-[var(--accent-ink)]'
          : 'keycap-surface border-[var(--border-subtle)] text-[var(--ink-primary)]',
      ].join(' ')}
    >
      {icon}
      <span className="font-mono text-[11px] font-semibold tracking-wider">{label}</span>
    </button>
  );
};
