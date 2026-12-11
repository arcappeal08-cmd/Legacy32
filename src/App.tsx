import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  Bluetooth,
  Bot,
  Compass,
  Gauge,
  Grid2x2,
  Lightbulb,
  ShieldAlert,
  Usb,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import {
  AuxControlDeck,
  SteeringControl,
  ThrottleControl,
  useDriveState,
} from './components/DriveControls';
import { LeftJoyCon, RightJoyCon } from './components/JoyConDeck';
import { GaugeTile } from './components/GaugeTile';
import { AiCopilotModal, AiSuggestedAction } from './components/AiCopilotModal';
import { ArduinoIdeModal } from './components/ArduinoIdeModal';
import { BleConfigModal } from './components/BleConfigModal';
import { DownloadModal } from './components/DownloadModal';
import { ElectronDevicePicker } from './components/ElectronDevicePicker';
import { FeaturesModal } from './components/FeaturesModal';
import {
  GoBagItem,
  GoBagModal,
  loadGoBagItems,
  saveGoBagItems,
} from './components/GoBagModal';
import {
  BuiltinMacro,
  DriveSegment,
  HardwareToolsPanel,
  LedEffectMode,
  MCoreToolTab,
} from './components/HardwareToolsPanel';
import { LayoutEditorBar } from './components/LayoutEditorBar';
import { TelemetryScopeModal } from './components/TelemetryScopeModal';
import { useOfflineState } from './hooks/useOfflineState';
import { usePWAInstall } from './hooks/usePWAInstall';
import { useRobotLink } from './hooks/useRobotLink';
import {
  encodeMCoreV15RgbLed,
  encodeMCoreV15Stop,
  encodeMCoreV15Tone,
} from './services/makeblockV15';
import {
  BLE_PROFILES,
  ColorMode,
  ControllerSettings,
  DEFAULT_GAUGES,
  DEFAULT_SETTINGS,
  GaugeStyle,
  LayoutPreset,
  SensorKey,
  ThemeId,
} from './types/controller';
import { HapticPattern, triggerHaptic } from './utils/haptics';

const STORAGE_KEY = 'mosaico_ble_controller_v5';
const PREV_STORAGE_KEY = 'mosaico_ble_controller_v4';
const RECORDED_PATH_STORAGE_KEY = 'mosaico_recorded_path_v1';
const STYLE_CYCLE: GaugeStyle[] = ['arc', 'bar', 'matrix', 'spark', 'battery'];

function loadSavedRecordedPath(): DriveSegment[] {
  try {
    const raw = localStorage.getItem(RECORDED_PATH_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as DriveSegment[]).slice(0, 80) : [];
  } catch {
    return [];
  }
}

function loadSavedSettings(): ControllerSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ControllerSettings>;
      const mergedGauges = DEFAULT_GAUGES.map((def) => {
        const saved = parsed.gauges?.find((g) => g.id === def.id);
        return saved ? { ...def, ...saved, label: def.label } : def;
      });
      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        colorMode: parsed.colorMode === 'light' ? 'light' : 'dark',
        units: { ...DEFAULT_SETTINGS.units, ...(parsed.units ?? {}) },
        ble: { ...DEFAULT_SETTINGS.ble, ...(parsed.ble ?? {}) },
        mcore: { ...DEFAULT_SETTINGS.mcore, ...(parsed.mcore ?? {}) },
        gauges: mergedGauges,
      };
    }

    const prevRaw = localStorage.getItem(PREV_STORAGE_KEY);
    if (!prevRaw) return DEFAULT_SETTINGS;
    const prevParsed = JSON.parse(prevRaw) as Partial<ControllerSettings>;
    const mergedGauges = DEFAULT_GAUGES.map((def) => {
      if (def.id === 'battery') {
        return def;
      }
      const saved = prevParsed.gauges?.find((g) => g.id === def.id);
      return saved
        ? { ...def, ...saved, label: def.label, span: def.id === 'distance' ? 1 : saved.span }
        : def;
    });
    return {
      ...DEFAULT_SETTINGS,
      ...prevParsed,
      colorMode: 'dark',
      units: { ...DEFAULT_SETTINGS.units, ...(prevParsed.units ?? {}) },
      ble: { ...DEFAULT_SETTINGS.ble, ...(prevParsed.ble ?? {}) },
      mcore: { ...DEFAULT_SETTINGS.mcore, ...(prevParsed.mcore ?? {}) },
      gauges: mergedGauges,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export default function App() {
  const [settings, setSettings] = useState<ControllerSettings>(loadSavedSettings);
  const [editMode, setEditMode] = useState(false);
  const [swapSource, setSwapSource] = useState<SensorKey | null>(null);
  const [configOpen, setConfigOpen] = useState(false);
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [ideOpen, setIdeOpen] = useState(false);
  const [scopeOpen, setScopeOpen] = useState(false);
  const [featuresOpen, setFeaturesOpen] = useState(false);
  const [goBagOpen, setGoBagOpen] = useState(false);
  const [goBagItems, setGoBagItems] = useState<GoBagItem[]>(loadGoBagItems);
  const [activeMCoreTool, setActiveMCoreTool] = useState<MCoreToolTab>('none');
  const [lightsOn, setLightsOn] = useState(false);
  const [ledMode, setLedMode] = useState<LedEffectMode>('off');
  const [ledColor, setLedColor] = useState<string>('#00b4ff');
  const [cruiseVector, setCruiseVector] = useState<{
    a: number;
    b: number;
    isTank: boolean;
  } | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordedSegments, setRecordedSegments] = useState<DriveSegment[]>(loadSavedRecordedPath);
  const [playingMacroLabel, setPlayingMacroLabel] = useState<string | null>(null);
  const [macroProgressPct, setMacroProgressPct] = useState(0);
  const [loopMacro, setLoopMacro] = useState(false);
  const pwa = usePWAInstall();
  const offline = useOfflineState();
  const [dismissedBanner, setDismissedBanner] = useState(false);
  const [dismissedOfflineBanner, setDismissedOfflineBanner] = useState(false);
  const [gamepadName, setGamepadName] = useState<string | null>(null);
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>(() => {
    if (typeof window === 'undefined') return 'landscape';
    return window.innerWidth >= window.innerHeight && window.innerWidth >= 560
      ? 'landscape'
      : 'portrait';
  });
  const [isCompactHeight, setIsCompactHeight] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerHeight < 500 : false,
  );

  // Joy-Con dual stick & D-button state
  const [leftStick, setLeftStick] = useState({ x: 0, y: 0 });
  const [rightStick, setRightStick] = useState({ x: 0, y: 0 });
  const [joyDpad, setJoyDpad] = useState({ up: false, down: false, left: false, right: false });

  // Color-mode & theme background cross-fade state (pre-paint via useLayoutEffect for Chrome)
  const prevVisualRef = useRef<{ theme: ThemeId; colorMode: ColorMode }>({
    theme: settings.theme,
    colorMode: settings.colorMode,
  });
  const crossfadeSeqRef = useRef(0);
  const crossfadeTimerRef = useRef<number | null>(null);
  const [bgCrossfade, setBgCrossfade] = useState<{
    id: number;
    theme: ThemeId;
    colorMode: ColorMode;
  } | null>(null);

  useLayoutEffect(() => {
    const prev = prevVisualRef.current;
    if (prev.theme !== settings.theme || prev.colorMode !== settings.colorMode) {
      const nextId = ++crossfadeSeqRef.current;
      const root = document.documentElement;
      root.dataset.themeTransition = 'active';
      setBgCrossfade({
        id: nextId,
        theme: prev.theme,
        colorMode: prev.colorMode,
      });
      prevVisualRef.current = {
        theme: settings.theme,
        colorMode: settings.colorMode,
      };
      if (crossfadeTimerRef.current !== null) {
        window.clearTimeout(crossfadeTimerRef.current);
      }
      crossfadeTimerRef.current = window.setTimeout(() => {
        setBgCrossfade((cur) => (cur?.id === nextId ? null : cur));
        delete root.dataset.themeTransition;
        crossfadeTimerRef.current = null;
      }, 540);
    }
  }, [settings.colorMode, settings.theme]);

  useEffect(() => {
    return () => {
      if (crossfadeTimerRef.current !== null) {
        window.clearTimeout(crossfadeTimerRef.current);
      }
      delete document.documentElement.dataset.themeTransition;
    };
  }, []);

  // Apply active theme + forced dark/light colorMode to <html> and persist settings
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = settings.theme;
    root.dataset.colorMode = settings.colorMode;
    root.classList.toggle('dark', settings.colorMode === 'dark');
    root.style.colorScheme = settings.colorMode;

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', settings.colorMode === 'dark' ? '#09090a' : '#ecebe6');
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors
    }
  }, [settings]);

  useEffect(() => {
    try {
      if (recordedSegments.length > 0) {
        localStorage.setItem(RECORDED_PATH_STORAGE_KEY, JSON.stringify(recordedSegments));
      } else {
        localStorage.removeItem(RECORDED_PATH_STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [recordedSegments]);

  useEffect(() => {
    saveGoBagItems(goBagItems);
  }, [goBagItems]);

  // Orientation tracking for phones & tablets
  useEffect(() => {
    const updateOrientation = () => {
      const isLandscape = window.innerWidth >= window.innerHeight && window.innerWidth >= 560;
      setOrientation(isLandscape ? 'landscape' : 'portrait');
      setIsCompactHeight(window.innerHeight < 500);
    };
    window.addEventListener('resize', updateOrientation);
    window.addEventListener('orientationchange', updateOrientation);
    return () => {
      window.removeEventListener('resize', updateOrientation);
      window.removeEventListener('orientationchange', updateOrientation);
    };
  }, []);

  const fireHaptic = useCallback(
    (kind: HapticPattern) => {
      triggerHaptic(kind, settings.hapticsEnabled, settings.audioClickEnabled);
    },
    [settings.audioClickEnabled, settings.hapticsEnabled],
  );

  const link = useRobotLink(
    settings.ble,
    settings.mcore,
    useCallback(
      (ok: boolean) => {
        triggerHaptic(
          ok ? 'connect' : 'error',
          settings.hapticsEnabled,
          settings.audioClickEnabled,
        );
      },
      [settings.audioClickEnabled, settings.hapticsEnabled],
    ),
  );

  const isConnected = link.connectionState === 'connected';
  const isBusy =
    link.connectionState === 'scanning' || link.connectionState === 'connecting';

  // Effective autoMode uses real robot telemetry when available, otherwise local toggle state
  const [localAutoMode, setLocalAutoMode] = useState(false);
  const effectiveAutoMode =
    link.telemetry.autoMode !== null ? link.telemetry.autoMode : localAutoMode;

  const latestManualVectorRef = useRef<{ a: number; b: number; isTank: boolean }>({
    a: 0,
    b: 0,
    isTank: false,
  });
  const recSampleRef = useRef<{
    a: number;
    b: number;
    isTank: boolean;
    startedAt: number;
  } | null>(null);
  const macroTimerRef = useRef<number | null>(null);

  const emitDriveRaw = useCallback(
    (a: number, b: number, isTank = false) => {
      const effA = settings.invertThrottle ? -a : a;
      const effB = isTank ? (settings.invertThrottle ? -b : b) : -b;
      link.sendDrive(effA, effB, lightsOn, isTank);
    },
    [lightsOn, link, settings.invertThrottle],
  );

  const stopMacroRunner = useCallback(
    (sendStop = true) => {
      if (macroTimerRef.current !== null) {
        window.clearInterval(macroTimerRef.current);
        macroTimerRef.current = null;
      }
      setPlayingMacroLabel(null);
      setMacroProgressPct(0);
      if (sendStop) {
        emitDriveRaw(0, 0, false);
      }
    },
    [emitDriveRaw],
  );

  const handleDriveVector = useCallback(
    (a: number, b: number, isTank = false) => {
      latestManualVectorRef.current = { a, b, isTank };

      // Manual non-zero movement smoothly takes over from Cruise or active macro
      if (a !== 0 || b !== 0) {
        setCruiseVector((prev) => (prev ? null : prev));
        if (macroTimerRef.current !== null) {
          stopMacroRunner(false);
        }
      }

      if (isRecording) {
        const now = performance.now();
        const prev = recSampleRef.current;
        if (prev && (prev.a !== a || prev.b !== b || prev.isTank !== isTank)) {
          const dt = Math.round(now - prev.startedAt);
          if (dt >= 40) {
            setRecordedSegments((list) =>
              list.length >= 80
                ? list
                : [...list, { a: prev.a, b: prev.b, isTank: prev.isTank, durationMs: dt }],
            );
          }
          recSampleRef.current = { a, b, isTank, startedAt: now };
        } else if (!prev) {
          recSampleRef.current = { a, b, isTank, startedAt: now };
        }
      }

      emitDriveRaw(a, b, isTank);
    },
    [emitDriveRaw, isRecording, stopMacroRunner],
  );

  const handleEmergencyStop = useCallback(() => {
    setCruiseVector(null);
    stopMacroRunner(false);
    if (isRecording) {
      setIsRecording(false);
      recSampleRef.current = null;
    }
    setLeftStick({ x: 0, y: 0 });
    setRightStick({ x: 0, y: 0 });
    setJoyDpad({ up: false, down: false, left: false, right: false });
    setLocalAutoMode(false);
    emitDriveRaw(0, 0, false);
    if (settings.ble.commandFormat === 'mcore_v15') {
      void link.sendRawBytes(encodeMCoreV15Stop(), 'FF55 STOP');
    } else if (settings.ble.commandFormat === 'mcore') {
      void link.sendRawText('X\n');
    } else if (settings.ble.commandFormat === 'char') {
      void link.sendRawText('S');
    } else if (settings.ble.commandFormat === 'json') {
      void link.sendRawText('{"t":0,"s":0,"estop":1}\n');
    } else {
      void link.sendRawText('M:0,0\n');
    }
  }, [emitDriveRaw, isRecording, link, settings.ble.commandFormat, stopMacroRunner]);

  const parseHexRgb = (hex: string): [number, number, number] => {
    const clean = hex.replace('#', '');
    if (clean.length !== 6) return [0, 180, 255];
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  };

  const handleSetLedEffect = useCallback(
    (mode: LedEffectMode, hex?: string) => {
      const targetHex = hex ?? ledColor;
      setLedMode(mode);
      if (hex) setLedColor(hex);
      const active = mode !== 'off';
      setLightsOn(active);

      if (!isConnected) return;
      if (settings.ble.commandFormat === 'mcore_v15') {
        if (mode === 'off') {
          void link.sendRawBytes(encodeMCoreV15RgbLed(0, 0, 0, 0), 'FF55 RGB OFF');
        } else if (mode === 'solid') {
          const [r, g, b] = parseHexRgb(targetHex);
          void link.sendRawBytes(encodeMCoreV15RgbLed(0, r, g, b), `FF55 RGB ${targetHex}`);
        } else if (mode === 'hazard') {
          void link.sendRawBytes(encodeMCoreV15RgbLed(0, 255, 140, 0), 'FF55 HAZARD');
        } else if (mode === 'beacon') {
          void link.sendRawBytes(encodeMCoreV15RgbLed(1, 255, 0, 30));
          void link.sendRawBytes(encodeMCoreV15RgbLed(2, 0, 90, 255), 'FF55 BEACON');
        }
      } else if (settings.ble.commandFormat === 'char') {
        void link.sendRawText(active ? 'W' : 'w');
      } else if (settings.ble.commandFormat === 'json') {
        void link.sendRawText(`${JSON.stringify({ l: active ? 1 : 0 })}\n`);
      } else if (settings.ble.commandFormat === 'vector_kv') {
        void link.sendRawText(`L:${active ? 1 : 0}\n`);
      } else {
        void link.sendRawText('B\n');
      }
    },
    [isConnected, ledColor, link, settings.ble.commandFormat],
  );

  // LED Hazard & Beacon animation loop for mCore v1.5 (slow, deliberate cadence)
  useEffect(() => {
    if (!isConnected || settings.ble.commandFormat !== 'mcore_v15') return;
    if (ledMode !== 'hazard' && ledMode !== 'beacon') return;
    let phase = false;
    const ms = ledMode === 'beacon' ? 650 : 900;
    const id = window.setInterval(() => {
      phase = !phase;
      if (ledMode === 'hazard') {
        void link.sendRawBytes(
          phase ? encodeMCoreV15RgbLed(0, 255, 140, 0) : encodeMCoreV15RgbLed(0, 0, 0, 0),
        );
      } else {
        void link.sendRawBytes(
          phase ? encodeMCoreV15RgbLed(1, 255, 0, 30) : encodeMCoreV15RgbLed(1, 0, 90, 255),
        );
        void link.sendRawBytes(
          phase ? encodeMCoreV15RgbLed(2, 0, 90, 255) : encodeMCoreV15RgbLed(2, 255, 0, 30),
        );
      }
    }, ms);
    return () => window.clearInterval(id);
  }, [isConnected, ledMode, link, settings.ble.commandFormat]);

  const handlePlayTonePattern = useCallback(
    (pattern: 'beep' | 'chime' | 'alert' | 'low') => {
      if (!isConnected || settings.mcore.muted) return;
      if (settings.ble.commandFormat !== 'mcore_v15') {
        void link.sendRawText('B\n');
        return;
      }
      if (pattern === 'beep') {
        void link.sendRawBytes(encodeMCoreV15Tone(587, 260), 'FF55 BEEP 587Hz');
      } else if (pattern === 'low') {
        void link.sendRawBytes(encodeMCoreV15Tone(330, 360), 'FF55 TONE 330Hz');
      } else if (pattern === 'chime') {
        const notes: Array<[number, number, number]> = [
          [523, 220, 0],
          [659, 220, 280],
          [784, 280, 560],
        ];
        notes.forEach(([hz, dur, delay]) => {
          window.setTimeout(() => {
            void link.sendRawBytes(encodeMCoreV15Tone(hz, dur));
          }, delay);
        });
      } else {
        const notes: Array<[number, number, number]> = [
          [784, 240, 0],
          [587, 240, 320],
          [784, 280, 640],
        ];
        notes.forEach(([hz, dur, delay]) => {
          window.setTimeout(() => {
            void link.sendRawBytes(encodeMCoreV15Tone(hz, dur));
          }, delay);
        });
      }
    },
    [isConnected, link, settings.ble.commandFormat, settings.mcore.muted],
  );

  // Cruise Hold keepalive + Obstacle Guard safety disengage
  useEffect(() => {
    if (!cruiseVector) return;
    if (!isConnected) {
      setCruiseVector(null);
      return;
    }
    if (
      settings.mcore.blockForward &&
      cruiseVector.a > 0 &&
      link.telemetry.distance !== null &&
      link.telemetry.distance > 0 &&
      link.telemetry.distance < 15
    ) {
      fireHaptic('error');
      handleEmergencyStop();
      return;
    }
    emitDriveRaw(cruiseVector.a, cruiseVector.b, cruiseVector.isTank);
    const id = window.setInterval(() => {
      emitDriveRaw(cruiseVector.a, cruiseVector.b, cruiseVector.isTank);
    }, 260);
    return () => window.clearInterval(id);
  }, [
    cruiseVector,
    emitDriveRaw,
    fireHaptic,
    handleEmergencyStop,
    isConnected,
    link.telemetry.distance,
    settings.mcore.blockForward,
  ]);

  const handleToggleCruise = useCallback(() => {
    fireHaptic('detent');
    if (cruiseVector) {
      setCruiseVector(null);
      emitDriveRaw(0, 0, false);
      return;
    }
    stopMacroRunner(false);
    const cur = latestManualVectorRef.current;
    if (cur.a !== 0 || cur.b !== 0) {
      setCruiseVector(cur);
    } else {
      const defaultSpeed = Math.max(25, Math.round(settings.speedLimitPct * 0.65));
      setCruiseVector({ a: defaultSpeed, b: 0, isTank: false });
    }
  }, [cruiseVector, emitDriveRaw, fireHaptic, settings.speedLimitPct, stopMacroRunner]);

  const handleToggleRecord = useCallback(() => {
    if (isRecording) {
      const now = performance.now();
      const prev = recSampleRef.current;
      if (prev) {
        const dt = Math.round(now - prev.startedAt);
        if (dt >= 40 && (prev.a !== 0 || prev.b !== 0)) {
          setRecordedSegments((list) =>
            list.length >= 80
              ? list
              : [...list, { a: prev.a, b: prev.b, isTank: prev.isTank, durationMs: dt }],
          );
        }
      }
      recSampleRef.current = null;
      setIsRecording(false);
    } else {
      setRecordedSegments([]);
      recSampleRef.current = { a: 0, b: 0, isTank: false, startedAt: performance.now() };
      setIsRecording(true);
    }
  }, [isRecording]);

  const runMacroSequence = useCallback(
    (label: string, rawSegments: DriveSegment[]) => {
      if (!isConnected || rawSegments.length === 0) return;
      const segments = rawSegments.filter((s) => s.durationMs >= 40);
      if (segments.length === 0) return;

      setCruiseVector(null);
      stopMacroRunner(false);

      const totalMs = segments.reduce((sum, s) => sum + s.durationMs, 0);
      let startAt = performance.now();
      setPlayingMacroLabel(label);
      setMacroProgressPct(0);

      const stepFrame = () => {
        if (!isConnected) {
          stopMacroRunner(true);
          return;
        }
        let elapsed = performance.now() - startAt;
        if (elapsed >= totalMs) {
          if (loopMacro) {
            startAt = performance.now();
            elapsed = 0;
          } else {
            stopMacroRunner(true);
            fireHaptic('detent');
            return;
          }
        }
        setMacroProgressPct(Math.min(100, Math.round((elapsed / totalMs) * 100)));

        let acc = 0;
        let currentSeg = segments[segments.length - 1];
        for (const s of segments) {
          acc += s.durationMs;
          if (elapsed < acc) {
            currentSeg = s;
            break;
          }
        }
        emitDriveRaw(currentSeg.a, currentSeg.b, currentSeg.isTank);
      };

      stepFrame();
      macroTimerRef.current = window.setInterval(stepFrame, 150);
    },
    [emitDriveRaw, fireHaptic, isConnected, loopMacro, stopMacroRunner],
  );

  // Stop active macro automatically if obstacle guard trips
  useEffect(() => {
    if (!playingMacroLabel) return;
    if (
      settings.mcore.blockForward &&
      link.telemetry.distance !== null &&
      link.telemetry.distance > 0 &&
      link.telemetry.distance < 15
    ) {
      fireHaptic('error');
      handleEmergencyStop();
    }
  }, [
    fireHaptic,
    handleEmergencyStop,
    link.telemetry.distance,
    playingMacroLabel,
    settings.mcore.blockForward,
  ]);

  useEffect(() => {
    return () => {
      if (macroTimerRef.current !== null) {
        window.clearInterval(macroTimerRef.current);
      }
    };
  }, []);

  // Keyboard shortcuts: 'C' for Cruise Hold, 'F' for Features Hub
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      const key = e.key.toLowerCase();
      if (key === 'c' && isConnected) {
        e.preventDefault();
        handleToggleCruise();
      } else if (key === 'f') {
        e.preventDefault();
        fireHaptic('tap');
        setFeaturesOpen((v) => !v);
      } else if (key === 'g') {
        e.preventDefault();
        fireHaptic('tap');
        setGoBagOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fireHaptic, handleToggleCruise, isConnected]);

  const drive = useDriveState({
    mode: settings.controlMode,
    speedLimitPct: settings.speedLimitPct,
    springReturnThrottle: settings.springReturnThrottle,
    springReturnSteering: settings.springReturnSteering,
    onDriveChange: (t, s) => {
      if (settings.controlMode !== 'joycon') {
        handleDriveVector(t, s, false);
      }
    },
    onEmergencyStop: handleEmergencyStop,
    onHaptic: fireHaptic,
  });

  // Joy-Con drive emission (combines sticks + D-buttons + keyboard in joycon mode)
  useEffect(() => {
    if (settings.controlMode !== 'joycon') return;

    const dpadY = (joyDpad.up || drive.pressedKeys.fwd ? 100 : 0) +
      (joyDpad.down || drive.pressedKeys.rev ? -100 : 0);
    const dpadX = (joyDpad.right || drive.pressedKeys.right ? 100 : 0) +
      (joyDpad.left || drive.pressedKeys.left ? -100 : 0);

    if (settings.joyConStyle === 'tank') {
      const rawL = leftStick.y !== 0 ? leftStick.y : dpadY - dpadX;
      const rawR = rightStick.y !== 0 ? rightStick.y : dpadY + dpadX;
      const scaledL = Math.max(-100, Math.min(100, Math.round((rawL * settings.speedLimitPct) / 100)));
      const scaledR = Math.max(-100, Math.min(100, Math.round((rawR * settings.speedLimitPct) / 100)));
      handleDriveVector(scaledL, scaledR, true);
    } else {
      const combinedY = Math.max(-100, Math.min(100, leftStick.y + rightStick.y));
      const combinedX = Math.max(-100, Math.min(100, leftStick.x + rightStick.x));
      const rawT = combinedY !== 0 ? combinedY : dpadY;
      const rawS = combinedX !== 0 ? combinedX : dpadX;
      const scaledT = Math.round((rawT * settings.speedLimitPct) / 100);
      handleDriveVector(scaledT, rawS, false);
    }
  }, [
    drive.pressedKeys.fwd,
    drive.pressedKeys.left,
    drive.pressedKeys.rev,
    drive.pressedKeys.right,
    handleDriveVector,
    joyDpad.down,
    joyDpad.left,
    joyDpad.right,
    joyDpad.up,
    leftStick.x,
    leftStick.y,
    rightStick.x,
    rightStick.y,
    settings.controlMode,
    settings.joyConStyle,
    settings.speedLimitPct,
  ]);

  // mCore hardware commands
  const handleToggleAuto = useCallback(() => {
    if (settings.ble.commandFormat === 'mcore_v15') {
      return;
    }
    const next = !effectiveAutoMode;
    setLocalAutoMode(next);
    if (isConnected && settings.ble.commandFormat === 'mcore') {
      void link.sendRawText(`M ${next ? 1 : 0}\n`);
    }
  }, [effectiveAutoMode, isConnected, link, settings.ble.commandFormat]);

  const handleToggleBlockFwd = useCallback(() => {
    const next = !settings.mcore.blockForward;
    setSettings((p) => ({ ...p, mcore: { ...p.mcore, blockForward: next } }));
    if (isConnected && settings.ble.commandFormat === 'mcore') {
      void link.sendRawText(`F ${next ? 1 : 0}\n`);
    }
  }, [isConnected, link, settings.ble.commandFormat, settings.mcore.blockForward]);

  const handleToggleMute = useCallback(() => {
    const next = !settings.mcore.muted;
    setSettings((p) => ({ ...p, mcore: { ...p.mcore, muted: next } }));
    if (isConnected) {
      if (settings.ble.commandFormat === 'mcore_v15' && next) {
        void link.sendRawBytes(encodeMCoreV15Tone(0, 0), 'FF55 MUTE');
      } else if (settings.ble.commandFormat === 'mcore') {
        void link.sendRawText(`S ${next ? 1 : 0}\n`);
      }
    }
  }, [isConnected, link, settings.ble.commandFormat, settings.mcore.muted]);

  const handleBeep = useCallback(() => {
    if (!isConnected) return;
    if (settings.ble.commandFormat === 'mcore_v15') {
      if (!settings.mcore.muted) {
        void link.sendRawBytes(encodeMCoreV15Tone(587, 260), 'FF55 BEEP 587Hz');
      }
      return;
    }
    void link.sendRawText('B\n');
  }, [isConnected, link, settings.ble.commandFormat, settings.mcore.muted]);

  const handleSendAutoParams = useCallback(
    (speed: number, thresholdCm: number) => {
      if (isConnected && settings.ble.commandFormat === 'mcore') {
        void link.sendRawText(`A ${speed} ${thresholdCm}\n`);
      }
    },
    [isConnected, link, settings.ble.commandFormat],
  );

  const handleCyclePowerCap = useCallback(() => {
    setSettings((prev) => {
      const next =
        prev.speedLimitPct === 25 ? 60 : prev.speedLimitPct === 60 ? 100 : 25;
      return { ...prev, speedLimitPct: next };
    });
  }, []);

  const handleExecuteAiAction = useCallback(
    (action: AiSuggestedAction) => {
      if (action.type === 'set_auto_mode') {
        if (settings.ble.commandFormat === 'mcore_v15') return;
        const enable = action.value !== 0;
        setLocalAutoMode(enable);
        if (isConnected && settings.ble.commandFormat === 'mcore') {
          void link.sendRawText(`M ${enable ? 1 : 0}\n`);
        }
      } else if (action.type === 'set_guard') {
        const enable = action.value !== 0;
        setSettings((p) => ({ ...p, mcore: { ...p.mcore, blockForward: enable } }));
        if (isConnected && settings.ble.commandFormat === 'mcore') {
          void link.sendRawText(`F ${enable ? 1 : 0}\n`);
        }
      } else if (action.type === 'set_mute') {
        const enable = action.value !== 0;
        setSettings((p) => ({ ...p, mcore: { ...p.mcore, muted: enable } }));
        if (isConnected) {
          if (settings.ble.commandFormat === 'mcore_v15' && enable) {
            void link.sendRawBytes(encodeMCoreV15Tone(0, 0), 'FF55 MUTE');
          } else if (settings.ble.commandFormat === 'mcore') {
            void link.sendRawText(`S ${enable ? 1 : 0}\n`);
          }
        }
      } else if (action.type === 'set_speed_limit') {
        const cap: 25 | 60 | 100 =
          action.value <= 35 ? 25 : action.value <= 75 ? 60 : 100;
        setSettings((p) => ({ ...p, speedLimitPct: cap }));
      } else if (action.type === 'set_auto_params') {
        const spd = Math.max(60, Math.min(255, Math.round(action.value)));
        const thr = Math.max(
          8,
          Math.min(100, Math.round(action.secondaryValue ?? settings.mcore.autoThresholdCm)),
        );
        setSettings((p) => ({
          ...p,
          mcore: { ...p.mcore, autoSpeed: spd, autoThresholdCm: thr },
        }));
        if (isConnected && settings.ble.commandFormat === 'mcore') {
          void link.sendRawText(`A ${spd} ${thr}\n`);
        }
      } else if (action.type === 'beep') {
        handleBeep();
      } else if (action.type === 'stop') {
        handleEmergencyStop();
      }
    },
    [
      handleBeep,
      handleEmergencyStop,
      isConnected,
      link,
      settings.ble.commandFormat,
      settings.mcore.autoThresholdCm,
    ],
  );

  // Physical Gamepad API support (real paired Nintendo Switch Joy-Cons / BT gamepads)
  const prevButtonsRef = useRef<boolean[]>([]);
  useEffect(() => {
    let rafId = 0;
    const pollGamepad = () => {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const gp = pads.find((p) => p && p.connected);
      if (gp) {
        setGamepadName((prev) => (prev === gp.id ? prev : gp.id));
        const ax0 = Math.abs(gp.axes[0] ?? 0) > 0.12 ? (gp.axes[0] ?? 0) * 100 : 0;
        const ax1 = Math.abs(gp.axes[1] ?? 0) > 0.12 ? -(gp.axes[1] ?? 0) * 100 : 0;
        const ax2 = Math.abs(gp.axes[2] ?? 0) > 0.12 ? (gp.axes[2] ?? 0) * 100 : 0;
        const ax3 = Math.abs(gp.axes[3] ?? 0) > 0.12 ? -(gp.axes[3] ?? 0) * 100 : 0;

        setLeftStick((prev) =>
          Math.abs(prev.x - Math.round(ax0)) > 2 || Math.abs(prev.y - Math.round(ax1)) > 2
            ? { x: Math.round(ax0), y: Math.round(ax1) }
            : prev,
        );
        setRightStick((prev) =>
          Math.abs(prev.x - Math.round(ax2)) > 2 || Math.abs(prev.y - Math.round(ax3)) > 2
            ? { x: Math.round(ax2), y: Math.round(ax3) }
            : prev,
        );

        // Edge-triggered face buttons (0:B/A, 1:A/B, 2:Y/X, 3:X/Y)
        const btns = gp.buttons.map((b) => b.pressed);
        const prev = prevButtonsRef.current;
        if (btns[0] && !prev[0]) handleBeep();
        if (btns[1] && !prev[1]) handleEmergencyStop();
        if (btns[2] && !prev[2]) handleToggleBlockFwd();
        if (btns[3] && !prev[3]) handleToggleAuto();
        prevButtonsRef.current = btns;
      } else {
        setGamepadName((prev) => (prev === null ? null : null));
      }
      rafId = window.requestAnimationFrame(pollGamepad);
    };

    const onConnect = () => {
      rafId = window.requestAnimationFrame(pollGamepad);
    };
    window.addEventListener('gamepadconnected', onConnect);
    if (navigator.getGamepads && navigator.getGamepads().some((p) => p?.connected)) {
      rafId = window.requestAnimationFrame(pollGamepad);
    }
    return () => {
      window.removeEventListener('gamepadconnected', onConnect);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [handleBeep, handleEmergencyStop, handleToggleAuto, handleToggleBlockFwd]);

  const handleToggleLights = () => {
    const next = !lightsOn;
    handleSetLedEffect(next ? 'solid' : 'off', ledColor === '#000000' ? '#00b4ff' : ledColor);
  };

  const handleHornPress = (active: boolean) => {
    drive.setHornActive(active);
    if (!isConnected || !active) return;
    if (settings.ble.commandFormat === 'mcore_v15') {
      if (!settings.mcore.muted) {
        void link.sendRawBytes(encodeMCoreV15Tone(587, 260), 'FF55 BEEP 587Hz');
      }
    } else if (settings.ble.commandFormat === 'mcore') {
      void link.sendRawText('B\n');
    } else if (settings.ble.commandFormat === 'char') {
      void link.sendRawText('V');
    } else if (settings.ble.commandFormat === 'json') {
      void link.sendRawText('{"horn":1}\n');
    } else {
      void link.sendRawText('H:1\n');
    }
  };

  const visibleGauges = useMemo(
    () =>
      [...settings.gauges]
        .filter((g) => g.visible)
        .sort((a, b) => a.order - b.order),
    [settings.gauges],
  );

  const handleSelectSwap = (id: SensorKey) => {
    fireHaptic('tap');
    if (!swapSource) {
      setSwapSource(id);
      return;
    }
    if (swapSource === id) {
      setSwapSource(null);
      return;
    }
    setSettings((prev) => {
      const a = prev.gauges.find((g) => g.id === swapSource);
      const b = prev.gauges.find((g) => g.id === id);
      if (!a || !b) return prev;
      const orderA = a.order;
      const orderB = b.order;
      return {
        ...prev,
        gauges: prev.gauges.map((g) =>
          g.id === a.id
            ? { ...g, order: orderB }
            : g.id === b.id
              ? { ...g, order: orderA }
              : g,
        ),
      };
    });
    setSwapSource(null);
    fireHaptic('detent');
  };

  const handleMoveGauge = (id: SensorKey, dir: -1 | 1) => {
    fireHaptic('tick');
    setSettings((prev) => {
      const sorted = [...prev.gauges].filter((g) => g.visible).sort((a, b) => a.order - b.order);
      const idx = sorted.findIndex((g) => g.id === id);
      const targetIdx = idx + dir;
      if (idx < 0 || targetIdx < 0 || targetIdx >= sorted.length) return prev;
      const current = sorted[idx];
      const target = sorted[targetIdx];
      return {
        ...prev,
        gauges: prev.gauges.map((g) =>
          g.id === current.id
            ? { ...g, order: target.order }
            : g.id === target.id
              ? { ...g, order: current.order }
              : g,
        ),
      };
    });
  };

  const handleToggleSpan = (id: SensorKey) => {
    fireHaptic('tap');
    setSettings((prev) => ({
      ...prev,
      gauges: prev.gauges.map((g) =>
        g.id === id ? { ...g, span: g.span === 2 ? 1 : 2 } : g,
      ),
    }));
  };

  const handleCycleStyle = (id: SensorKey) => {
    fireHaptic('tick');
    setSettings((prev) => ({
      ...prev,
      gauges: prev.gauges.map((g) => {
        if (g.id !== id) return g;
        const nextStyle = STYLE_CYCLE[(STYLE_CYCLE.indexOf(g.style) + 1) % STYLE_CYCLE.length];
        return { ...g, style: nextStyle };
      }),
    }));
  };

  const handleToggleVisible = (id: SensorKey) => {
    fireHaptic('tap');
    setSettings((prev) => {
      const visibleCount = prev.gauges.filter((g) => g.visible).length;
      const target = prev.gauges.find((g) => g.id === id);
      if (target?.visible && visibleCount <= 1) return prev;
      return {
        ...prev,
        gauges: prev.gauges.map((g) => (g.id === id ? { ...g, visible: !g.visible } : g)),
      };
    });
  };

  const handleApplyPreset = (preset: LayoutPreset) => {
    fireHaptic('detent');
    setSettings((prev) => {
      if (preset === 'mcore' || preset === 'balanced') {
        return { ...prev, gauges: DEFAULT_GAUGES };
      }
      if (preset === 'telemetry') {
        return {
          ...prev,
          gauges: prev.gauges.map((g, idx) => ({
            ...g,
            visible: ['distance', 'temperature', 'humidity', 'light', 'motors', 'battery'].includes(g.id),
            order: idx,
            span: 1,
            style: g.id === 'motors' ? 'bar' : g.id === 'battery' ? 'battery' : 'spark',
          })),
        };
      }
      return {
        ...prev,
        gauges: prev.gauges.map((g, idx) => ({
          ...g,
          visible: ['distance', 'temperature', 'humidity', 'light', 'motors', 'battery'].includes(g.id),
          order: idx,
          span: 1,
          style:
            g.id === 'distance'
              ? 'arc'
              : g.id === 'motors'
                ? 'bar'
                : g.id === 'battery'
                  ? 'battery'
                  : 'matrix',
        })),
      };
    });
  };

  const sensorGrid = (
    <div
      className={[
        'flex-1 min-h-0 grid gap-1.5 sm:gap-2 overflow-y-auto overscroll-contain no-scrollbar',
        orientation === 'landscape'
          ? isCompactHeight
            ? 'grid-cols-3 auto-rows-[minmax(76px,1fr)]'
            : 'grid-cols-3 auto-rows-fr'
          : 'grid-cols-2 auto-rows-[minmax(84px,1fr)] sm:auto-rows-fr',
      ].join(' ')}
    >
      {visibleGauges.map((g, idx) => (
        <GaugeTile
          key={g.id}
          config={g}
          index={idx}
          rawValue={link.telemetry[g.id]}
          voltage={link.telemetry.voltage}
          batteryPack={settings.mcore.batteryPack}
          motorL={link.telemetry.motorL}
          motorR={link.telemetry.motorR}
          hasPackets={link.telemetry.packetCount > 0}
          history={link.telemetry.history[g.id]}
          units={settings.units}
          isConnected={isConnected}
          editMode={editMode}
          isSwapSelected={swapSource === g.id}
          canMovePrev={idx > 0}
          canMoveNext={idx < visibleGauges.length - 1}
          onSelectSwap={handleSelectSwap}
          onMove={handleMoveGauge}
          onToggleSpan={handleToggleSpan}
          onCycleStyle={handleCycleStyle}
          onToggleVisible={handleToggleVisible}
        />
      ))}
    </div>
  );

  // Compact mCore Hardware Bar (v1.5 Stock / Sketch, Manual/Auto, Guard, Trim, RGB, Beep, Mute, Ping)
  const isV15Stock = settings.ble.commandFormat === 'mcore_v15';
  const isMotorTrimmed =
    settings.mcore.leftMotorPct !== 100 ||
    settings.mcore.rightMotorPct !== 100 ||
    settings.mcore.minMotorPwm > 0 ||
    settings.mcore.swapMotors;
  const mcoreStrip = (
    <div className="shrink-0 bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-md px-1.5 sm:px-2 py-1 sm:py-1.5 flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-1.5 overflow-x-auto no-scrollbar touch-pan-x">
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              fireHaptic('detent');
              setSettings((prev) => {
                const nextIsV15 = prev.ble.commandFormat !== 'mcore_v15';
                const targetProfile = nextIsV15
                  ? BLE_PROFILES.makeblock_le
                  : BLE_PROFILES.hm10;
                return {
                  ...prev,
                  ble: {
                    ...prev.ble,
                    profile: nextIsV15 ? 'makeblock_le' : 'hm10',
                    serviceUuid: targetProfile.serviceUuid,
                    rxCharUuid: targetProfile.rxCharUuid,
                    txCharUuid: targetProfile.txCharUuid,
                    packetFormat: nextIsV15 ? 'mcore_v15' : 'auto',
                    commandFormat: nextIsV15 ? 'mcore_v15' : 'mcore',
                  },
                };
              });
            }}
            title="Switch between Makeblock mCore v1.5 Stock (FF 55) and Custom Arduino Sketch"
            className={[
              'min-h-[34px] px-2 rounded font-mono text-[11px] font-semibold flex items-center gap-1 border whitespace-nowrap',
              isV15Stock
                ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                : 'bg-[var(--bg-control)] text-[var(--ink-primary)] border-[var(--border-subtle)]',
            ].join(' ')}
          >
            <span>{isV15Stock ? 'v1.5 Stock' : 'Sketch'}</span>
          </button>

          {!isV15Stock && (
            <button
              type="button"
              onClick={() => {
                fireHaptic('detent');
                handleToggleAuto();
              }}
              className={[
                'min-h-[34px] px-2.5 rounded font-mono text-[11px] font-semibold flex items-center gap-1.5 border whitespace-nowrap',
                effectiveAutoMode
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                  : 'bg-[var(--bg-control)] text-[var(--ink-primary)] border-[var(--border-subtle)]',
              ].join(' ')}
            >
              <Bot className="w-3.5 h-3.5 shrink-0" />
              <span>{effectiveAutoMode ? 'Auto' : 'Manual'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              fireHaptic('tap');
              handleToggleBlockFwd();
            }}
            className={[
              'min-h-[34px] px-2 rounded font-mono text-[11px] flex items-center gap-1 border whitespace-nowrap',
              settings.mcore.blockForward
                ? 'bg-[var(--bg-control)] text-[var(--ink-primary)] border-[var(--border-strong)]'
                : 'bg-[var(--bg-inset)] text-[var(--ink-muted)] border-[var(--border-subtle)]',
            ].join(' ')}
          >
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            <span>Guard</span>
          </button>

          {isV15Stock && (
            <button
              type="button"
              onClick={() => {
                fireHaptic('tap');
                setActiveMCoreTool((cur) => (cur === 'leds' ? 'none' : 'leds'));
              }}
              title="Onboard mCore v1.5 RGB LEDs & Buzzer Signals"
              className={[
                'min-h-[34px] px-2 rounded font-mono text-[11px] flex items-center gap-1 border whitespace-nowrap',
                activeMCoreTool === 'leds' || lightsOn
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)] font-semibold'
                  : 'bg-[var(--bg-control)] text-[var(--ink-secondary)] border-[var(--border-subtle)]',
              ].join(' ')}
            >
              <Lightbulb className="w-3.5 h-3.5 shrink-0" />
              <span>LEDs</span>
            </button>
          )}

          {settings.controlMode === 'joycon' && (
            <button
              type="button"
              onClick={() => {
                fireHaptic('detent');
                setLeftStick({ x: 0, y: 0 });
                setRightStick({ x: 0, y: 0 });
                setSettings((p) => ({
                  ...p,
                  joyConStyle: p.joyConStyle === 'tank' ? 'arcade' : 'tank',
                }));
              }}
              className="min-h-[34px] px-2 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-primary)] whitespace-nowrap"
            >
              {settings.joyConStyle === 'tank' ? 'Tank' : 'Arcade'}
            </button>
          )}

          <button
            type="button"
            disabled={!isConnected}
            onClick={handleToggleCruise}
            title="Cruise Hold (Shortcut: C) — lock steady drive vector hands-free"
            className={[
              'min-h-[34px] px-2 rounded font-mono text-[11px] flex items-center gap-1 border whitespace-nowrap disabled:opacity-40',
              cruiseVector
                ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)] font-semibold'
                : 'bg-[var(--bg-control)] text-[var(--ink-secondary)] border-[var(--border-subtle)]',
            ].join(' ')}
          >
            <Gauge className="w-3.5 h-3.5 shrink-0" />
            <span>{cruiseVector ? 'Cruising' : 'Cruise'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              fireHaptic('tap');
              setActiveMCoreTool((cur) => (cur === 'macros' ? 'none' : 'macros'));
            }}
            title="Drive Path Recorder & Calibrated Maneuver Macros"
            className={[
              'min-h-[34px] px-2 rounded font-mono text-[11px] flex items-center gap-1 border whitespace-nowrap',
              activeMCoreTool === 'macros' || isRecording || Boolean(playingMacroLabel)
                ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)] font-semibold'
                : 'bg-[var(--bg-control)] text-[var(--ink-secondary)] border-[var(--border-subtle)]',
            ].join(' ')}
          >
            <Compass className="w-3.5 h-3.5 shrink-0" />
            <span>
              {isRecording
                ? 'REC'
                : playingMacroLabel
                  ? `${macroProgressPct}%`
                  : 'Macros'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              fireHaptic('tap');
              setActiveMCoreTool((cur) => (cur === 'trim' ? 'none' : 'trim'));
            }}
            title="Balance Left vs Right motor speed"
            className={[
              'min-h-[34px] px-2 rounded font-mono text-[11px] flex items-center gap-1 border whitespace-nowrap tabular-nums',
              activeMCoreTool === 'trim' || isMotorTrimmed
                ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)] font-semibold'
                : 'bg-[var(--bg-control)] text-[var(--ink-secondary)] border-[var(--border-subtle)]',
            ].join(' ')}
          >
            <span>
              {isMotorTrimmed
                ? `L${settings.mcore.leftMotorPct}/R${settings.mcore.rightMotorPct}`
                : 'L/R Trim'}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              fireHaptic('heavy');
              handleBeep();
            }}
            className="min-h-[34px] px-2.5 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-primary)] flex items-center gap-1 whitespace-nowrap active:bg-[var(--accent)] active:text-[var(--accent-ink)]"
          >
            <Bell className="w-3.5 h-3.5 shrink-0" />
            <span>Beep</span>
          </button>

          <button
            type="button"
            onClick={() => {
              fireHaptic('tap');
              handleToggleMute();
            }}
            aria-label="Toggle buzzer mute"
            className={[
              'min-h-[34px] px-2 rounded border font-mono text-[11px] flex items-center gap-1 whitespace-nowrap',
              settings.mcore.muted
                ? 'bg-[var(--alert-bg)] border-[var(--alert)]/70 text-[var(--alert)]'
                : 'bg-[var(--bg-control)] border-[var(--border-subtle)] text-[var(--ink-secondary)]',
            ].join(' ')}
          >
            {settings.mcore.muted ? (
              <VolumeX className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Volume2 className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="hidden sm:inline">{settings.mcore.muted ? 'Muted' : 'Sound'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              fireHaptic('tap');
              setScopeOpen(true);
            }}
            title="Live Multi-Channel Telemetry Scope, Console & CSV Export"
            className="min-h-[34px] px-2 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-primary)] flex items-center gap-1 whitespace-nowrap"
          >
            <Activity className="w-3.5 h-3.5 shrink-0 text-[var(--accent)]" />
            <span>Scope</span>
          </button>

          <button
            type="button"
            disabled={!isConnected}
            onClick={() => {
              fireHaptic('tick');
              link.sendMCorePing();
            }}
            className="min-h-[34px] px-2 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-secondary)] flex items-center gap-1 disabled:opacity-40 whitespace-nowrap tabular-nums"
          >
            <span>{link.telemetry.pingMs !== null ? `${link.telemetry.pingMs}ms` : 'Ping'}</span>
          </button>
        </div>
      </div>

      <HardwareToolsPanel
        activeTool={activeMCoreTool}
        mcore={settings.mcore}
        commandFormat={settings.ble.commandFormat}
        isConnected={isConnected}
        ledMode={ledMode}
        ledColor={ledColor}
        onSetLedEffect={handleSetLedEffect}
        onPlayTonePattern={handlePlayTonePattern}
        onUpdateMCore={(patch) =>
          setSettings((p) => ({ ...p, mcore: { ...p.mcore, ...patch } }))
        }
        isRecording={isRecording}
        recordedSegments={recordedSegments}
        playingMacroLabel={playingMacroLabel}
        macroProgressPct={macroProgressPct}
        loopMacro={loopMacro}
        onToggleRecord={handleToggleRecord}
        onPlayRecorded={() => runMacroSequence('Recorded', recordedSegments)}
        onPlayBuiltinMacro={(m: BuiltinMacro) => runMacroSequence(m.label, m.segments)}
        onStopMacro={() => stopMacroRunner(true)}
        onToggleLoopMacro={() => setLoopMacro((v) => !v)}
        onClearRecorded={() => setRecordedSegments([])}
        onHaptic={fireHaptic}
      />
    </div>
  );

  const transportUnavailable =
    settings.transport === 'ble' ? !link.bleSupported : !link.serialSupported;

  const showNotice =
    !dismissedBanner &&
    (transportUnavailable ||
      !link.isSecure ||
      (link.connectionState === 'error' && link.errorMessage));

  return (
    <div
      data-theme={settings.theme}
      data-color-mode={settings.colorMode}
      className="relative h-dvh w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--ink-primary)] flex flex-col"
    >
      {/* Active Main App Background Layer */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 hardware-grid-bg app-bg-crossfade-layer"
      />

      {/* Outgoing Cross-Fade Layer for Color Mode / Theme Switches */}
      {bgCrossfade && (
        <div
          key={bgCrossfade.id}
          aria-hidden="true"
          data-theme={bgCrossfade.theme}
          data-color-mode={bgCrossfade.colorMode}
          onAnimationEnd={() => {
            setBgCrossfade((cur) => (cur?.id === bgCrossfade.id ? null : cur));
          }}
          className="pointer-events-none absolute inset-0 z-0 hardware-grid-bg app-bg-crossfade-layer app-bg-crossfade-out"
        />
      )}

      {/* Top Instrument Bar */}
      <header className="relative z-10 shrink-0 min-h-[48px] sm:min-h-[52px] pt-[env(safe-area-inset-top)] px-2 sm:px-4 bg-[var(--bg-header)] border-b border-[var(--border-subtle)] flex items-center justify-between gap-1.5 sm:gap-2">
        {/* Brand + Real Connection Status */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
          <span className="font-sans text-sm sm:text-base font-bold tracking-tight text-[var(--ink-primary)] whitespace-nowrap shrink-0">
            MOSAICO
          </span>
          {isConnected && (
            <span
              style={{ backgroundColor: 'var(--accent)' }}
              className="md:hidden w-1.5 h-1.5 rounded-full shrink-0"
              aria-label="Connected"
            />
          )}
          {!offline.isOnline && (
            <WifiOff
              className="md:hidden w-3.5 h-3.5 text-amber-400 shrink-0"
              aria-label="Offline ready"
            />
          )}
          <span className="text-[var(--border-strong)] hidden md:inline" aria-hidden="true">
            ·
          </span>
          <div className="hidden md:flex items-center gap-2 min-w-0 font-mono text-[11px] text-[var(--ink-secondary)]">
            {isConnected && (
              <span
                style={{ backgroundColor: 'var(--accent)' }}
                className="w-1.5 h-1.5 rounded-full shrink-0"
                aria-hidden="true"
              />
            )}
            <span className="truncate">
              {isConnected
                ? `${link.telemetry.handshake ?? link.deviceName ?? 'Connected'} · ${link.telemetry.packetCount} pkts`
                : isBusy
                  ? 'Linking...'
                  : gamepadName
                    ? 'Gamepad Linked'
                    : !offline.isOnline
                      ? 'Offline · Ready'
                      : 'Disconnected'}
            </span>
          </div>
        </div>

        {/* Action Strip */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {/* Unified All-Features Command Hub Button */}
          <button
            type="button"
            onClick={() => {
              fireHaptic('tap');
              setFeaturesOpen(true);
            }}
            aria-label="Open all features hub"
            title="All Features Hub (Shortcut: F) — AI, IDE, Scope, Layout, Setup, Themes & Hardware"
            className={[
              'min-h-[36px] px-2 sm:px-3 rounded border text-xs font-medium flex items-center gap-1 sm:gap-1.5 transition-colors whitespace-nowrap shrink-0',
              featuresOpen || editMode
                ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)] font-semibold'
                : 'bg-[var(--bg-control)] text-[var(--ink-primary)] border-[var(--border-subtle)]',
            ].join(' ')}
          >
            <Grid2x2 className="w-3.5 h-3.5 shrink-0" />
            <span>Features</span>
          </button>

          {/* Transport Selector (BLE / USB) */}
          <div className="flex items-center bg-[var(--bg-inset)] border border-[var(--border-subtle)] rounded p-0.5 shrink-0">
            {(['ble', 'serial'] as const).map((tr) => (
              <button
                key={tr}
                type="button"
                disabled={isConnected}
                onClick={() => {
                  fireHaptic('tick');
                  setDismissedBanner(false);
                  setSettings((p) => ({ ...p, transport: tr }));
                }}
                className={[
                  'min-h-[30px] px-1.5 sm:px-2 rounded-[3px] font-mono text-[10px] font-semibold uppercase disabled:opacity-50',
                  settings.transport === tr
                    ? 'bg-[var(--bg-control)] text-[var(--ink-primary)]'
                    : 'text-[var(--ink-muted)]',
                ].join(' ')}
              >
                {tr === 'ble' ? 'BLE' : 'USB'}
              </button>
            ))}
          </div>

          {/* Primary Connect / Disconnect CTA */}
          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              fireHaptic('heavy');
              setDismissedBanner(false);
              if (isConnected) {
                link.disconnect();
              } else {
                void link.connect(settings.transport, settings.baudRate);
              }
            }}
            className={[
              'min-h-[36px] px-2.5 sm:px-3 rounded font-mono text-xs font-semibold flex items-center gap-1 sm:gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50',
              isConnected
                ? 'bg-[var(--bg-control)] text-[var(--ink-primary)] border border-[var(--border-strong)]'
                : 'bg-[var(--accent)] text-[var(--accent-ink)]',
            ].join(' ')}
          >
            {settings.transport === 'serial' ? (
              <Usb className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Bluetooth className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>
              {isConnected ? (
                <>
                  <span className="sm:hidden">Unlink</span>
                  <span className="hidden sm:inline">Disconnect</span>
                </>
              ) : isBusy ? (
                'Linking'
              ) : (
                'Connect'
              )}
            </span>
          </button>
        </div>
      </header>

      {/* Diagnostic Banner if browser lacks API or connection errored */}
      {showNotice && (
        <div className="panel-reveal-in relative z-10 shrink-0 px-3 py-1 bg-[var(--alert-bg)] border-b border-[var(--alert)]/40 flex items-center justify-between gap-2 text-xs text-[var(--alert)]">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate font-mono text-[11px]">
              {transportUnavailable
                ? settings.transport === 'ble'
                  ? 'Web Bluetooth unavailable in this browser. Switch to USB Serial or open in Chrome/Edge.'
                  : 'Web Serial unavailable in this browser. Switch to BLE or open in Chrome/Edge.'
                : !link.isSecure
                  ? 'Hardware APIs require a secure HTTPS origin.'
                  : link.errorMessage}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              fireHaptic('tick');
              setDismissedBanner(true);
            }}
            aria-label="Dismiss notice"
            className="min-h-[26px] min-w-[26px] flex items-center justify-center rounded shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Non-intrusive Offline Mode Banner */}
      {!offline.isOnline && !dismissedOfflineBanner && (
        <div className="panel-reveal-in relative z-10 shrink-0 px-3 py-1 bg-[var(--bg-header)] border-b border-amber-500/40 flex items-center justify-between gap-2 text-xs text-amber-400">
          <div className="flex items-center gap-2 min-w-0">
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate font-mono text-[11px]">
              Offline Mode — Cached app, BLE, USB Serial, Cruise, Macros &amp; Local Tools active.
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              fireHaptic('tick');
              setDismissedOfflineBanner(true);
            }}
            aria-label="Dismiss offline banner"
            className="min-h-[26px] min-w-[26px] flex items-center justify-center rounded shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Customizable Layout Toolbar */}
      {editMode && (
        <div className="panel-reveal-in relative z-10 shrink-0">
          <LayoutEditorBar
            gauges={settings.gauges}
            controlMode={settings.controlMode}
            swapSource={swapSource}
            onApplyPreset={handleApplyPreset}
            onRestoreGauge={handleToggleVisible}
            onSetControlMode={(mode) => {
              fireHaptic('tap');
              setSettings((prev) => ({ ...prev, controlMode: mode }));
            }}
            onResetLayout={() => {
              fireHaptic('heavy');
              setSwapSource(null);
              setSettings((prev) => ({ ...prev, gauges: DEFAULT_GAUGES }));
            }}
            onDone={() => {
              fireHaptic('tap');
              setSwapSource(null);
              setEditMode(false);
            }}
          />
        </div>
      )}

      {/* Main Single-Page Non-Scrollable Workspace */}
      {orientation === 'landscape' ? (
        <main className="relative z-10 flex-1 min-h-0 p-1.5 sm:p-2.5 pl-[max(0.375rem,env(safe-area-inset-left))] pr-[max(0.375rem,env(safe-area-inset-right))] pb-[max(0.375rem,env(safe-area-inset-bottom))] flex items-stretch gap-1.5 sm:gap-2.5 overflow-hidden">
          {settings.controlMode === 'joycon' ? (
            <>
              <section
                aria-label="Left Joy-Con"
                className={[
                  'shrink-0 min-h-0 flex',
                  isCompactHeight
                    ? 'w-[144px] sm:w-[168px]'
                    : 'w-[168px] sm:w-[184px] lg:w-[216px]',
                ].join(' ')}
              >
                <LeftJoyCon
                  styleMode={settings.joyConStyle}
                  stickX={
                    leftStick.x !== 0
                      ? leftStick.x
                      : (joyDpad.right || drive.pressedKeys.right ? 100 : 0) +
                        (joyDpad.left || drive.pressedKeys.left ? -100 : 0)
                  }
                  stickY={
                    leftStick.y !== 0
                      ? leftStick.y
                      : settings.joyConStyle === 'tank'
                        ? Math.max(
                            -100,
                            Math.min(
                              100,
                              (joyDpad.up || drive.pressedKeys.fwd ? 100 : 0) +
                                (joyDpad.down || drive.pressedKeys.rev ? -100 : 0) +
                                (joyDpad.right || drive.pressedKeys.right ? 100 : 0) +
                                (joyDpad.left || drive.pressedKeys.left ? -100 : 0),
                            ),
                          )
                        : (joyDpad.up || drive.pressedKeys.fwd ? 100 : 0) +
                          (joyDpad.down || drive.pressedKeys.rev ? -100 : 0)
                  }
                  autoMode={effectiveAutoMode}
                  muted={settings.mcore.muted}
                  orientation={isCompactHeight ? 'portrait' : 'landscape'}
                  onStickChange={(x, y) => setLeftStick({ x, y })}
                  onDButtonChange={(dir, active) =>
                    setJoyDpad((p) => (p[dir] === active ? p : { ...p, [dir]: active }))
                  }
                  onToggleAuto={handleToggleAuto}
                  onToggleMute={handleToggleMute}
                  onHaptic={fireHaptic}
                />
              </section>

              <section
                aria-label="Live sensor telemetry"
                className="flex-1 min-w-0 min-h-0 flex flex-col gap-1.5 sm:gap-2"
              >
                {mcoreStrip}
                {sensorGrid}
              </section>

              <section
                aria-label="Right Joy-Con"
                className={[
                  'shrink-0 min-h-0 flex',
                  isCompactHeight
                    ? 'w-[144px] sm:w-[168px]'
                    : 'w-[168px] sm:w-[184px] lg:w-[216px]',
                ].join(' ')}
              >
                <RightJoyCon
                  styleMode={settings.joyConStyle}
                  stickX={
                    rightStick.x !== 0
                      ? rightStick.x
                      : (joyDpad.right || drive.pressedKeys.right ? 100 : 0) +
                        (joyDpad.left || drive.pressedKeys.left ? -100 : 0)
                  }
                  stickY={
                    rightStick.y !== 0
                      ? rightStick.y
                      : settings.joyConStyle === 'tank'
                        ? Math.max(
                            -100,
                            Math.min(
                              100,
                              (joyDpad.up || drive.pressedKeys.fwd ? 100 : 0) +
                                (joyDpad.down || drive.pressedKeys.rev ? -100 : 0) -
                                ((joyDpad.right || drive.pressedKeys.right ? 100 : 0) +
                                  (joyDpad.left || drive.pressedKeys.left ? -100 : 0)),
                            ),
                          )
                        : (joyDpad.up || drive.pressedKeys.fwd ? 100 : 0) +
                          (joyDpad.down || drive.pressedKeys.rev ? -100 : 0)
                  }
                  speedLimitPct={settings.speedLimitPct}
                  blockForward={settings.mcore.blockForward}
                  autoMode={effectiveAutoMode}
                  orientation={isCompactHeight ? 'portrait' : 'landscape'}
                  onStickChange={(x, y) => setRightStick({ x, y })}
                  onBeep={handleBeep}
                  onStop={handleEmergencyStop}
                  onToggleBlockFwd={handleToggleBlockFwd}
                  onToggleAuto={handleToggleAuto}
                  onCyclePowerCap={handleCyclePowerCap}
                  onHaptic={fireHaptic}
                />
              </section>
            </>
          ) : (
            <>
              <section
                aria-label="Throttle control"
                className={[
                  'shrink-0 min-h-0 flex flex-col gap-2 bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-md p-2 sm:p-2.5',
                  isCompactHeight ? 'w-[140px] sm:w-[172px]' : 'w-[172px] lg:w-[216px]',
                ].join(' ')}
              >
                <ThrottleControl
                  mode={settings.controlMode}
                  throttle={drive.throttle}
                  speedLimitPct={settings.speedLimitPct}
                  springReturnThrottle={settings.springReturnThrottle}
                  pressedFwd={drive.pressedKeys.fwd}
                  pressedRev={drive.pressedKeys.rev}
                  onSliderChange={drive.handleThrottleSlider}
                  onHoldFwd={(active) => drive.setPressedKeys((p) => ({ ...p, fwd: active }))}
                  onHoldRev={(active) => drive.setPressedKeys((p) => ({ ...p, rev: active }))}
                  onHaptic={fireHaptic}
                />
              </section>

              <section
                aria-label="Live sensor telemetry"
                className="flex-1 min-w-0 min-h-0 flex flex-col gap-1.5 sm:gap-2"
              >
                {mcoreStrip}
                {sensorGrid}
              </section>

              <section
                aria-label="Steering and vehicle auxiliaries"
                className={[
                  'shrink-0 min-h-0 flex flex-col gap-2 bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-md p-2 sm:p-2.5',
                  isCompactHeight ? 'w-[156px] sm:w-[196px]' : 'w-[196px] lg:w-[236px]',
                ].join(' ')}
              >
                <SteeringControl
                  mode={settings.controlMode}
                  steer={drive.steer}
                  springReturnSteering={settings.springReturnSteering}
                  pressedLeft={drive.pressedKeys.left}
                  pressedRight={drive.pressedKeys.right}
                  onSliderChange={drive.handleSteerSlider}
                  onHoldLeft={(active) => drive.setPressedKeys((p) => ({ ...p, left: active }))}
                  onHoldRight={(active) => drive.setPressedKeys((p) => ({ ...p, right: active }))}
                  onHaptic={fireHaptic}
                />
                <AuxControlDeck
                  speedLimitPct={settings.speedLimitPct}
                  lightsOn={lightsOn}
                  hornActive={drive.hornActive}
                  isConnected={isConnected}
                  onSpeedLimitChange={(limit) =>
                    setSettings((prev) => ({ ...prev, speedLimitPct: limit }))
                  }
                  onToggleLights={handleToggleLights}
                  onHornPress={handleHornPress}
                  onEmergencyStop={drive.handleEmergencyStop}
                  onHaptic={fireHaptic}
                />
              </section>
            </>
          )}
        </main>
      ) : (
        /* Portrait Phone & Tablet Handheld Orientation */
        <main className="relative z-10 flex-1 min-h-0 p-1.5 sm:p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] flex flex-col gap-1.5 sm:gap-2 overflow-hidden">
          <section
            aria-label="Live sensor telemetry"
            className="flex-1 min-h-0 flex flex-col gap-1.5"
          >
            {mcoreStrip}
            {sensorGrid}
          </section>

          {settings.controlMode === 'joycon' ? (
            <section
              aria-label="Dual Joy-Con controllers"
              className="shrink-0 h-[43dvh] min-h-[268px] max-h-[346px] grid grid-cols-2 gap-1.5 sm:gap-2 items-stretch"
            >
              <LeftJoyCon
                styleMode={settings.joyConStyle}
                stickX={
                  leftStick.x !== 0
                    ? leftStick.x
                    : (joyDpad.right || drive.pressedKeys.right ? 100 : 0) +
                      (joyDpad.left || drive.pressedKeys.left ? -100 : 0)
                }
                stickY={
                  leftStick.y !== 0
                    ? leftStick.y
                    : (joyDpad.up || drive.pressedKeys.fwd ? 100 : 0) +
                      (joyDpad.down || drive.pressedKeys.rev ? -100 : 0)
                }
                autoMode={effectiveAutoMode}
                muted={settings.mcore.muted}
                orientation="portrait"
                onStickChange={(x, y) => setLeftStick({ x, y })}
                onDButtonChange={(dir, active) =>
                  setJoyDpad((p) => (p[dir] === active ? p : { ...p, [dir]: active }))
                }
                onToggleAuto={handleToggleAuto}
                onToggleMute={handleToggleMute}
                onHaptic={fireHaptic}
              />
              <RightJoyCon
                styleMode={settings.joyConStyle}
                stickX={
                  rightStick.x !== 0
                    ? rightStick.x
                    : (joyDpad.right || drive.pressedKeys.right ? 100 : 0) +
                      (joyDpad.left || drive.pressedKeys.left ? -100 : 0)
                }
                stickY={
                  rightStick.y !== 0
                    ? rightStick.y
                    : (joyDpad.up || drive.pressedKeys.fwd ? 100 : 0) +
                      (joyDpad.down || drive.pressedKeys.rev ? -100 : 0)
                }
                speedLimitPct={settings.speedLimitPct}
                blockForward={settings.mcore.blockForward}
                autoMode={effectiveAutoMode}
                orientation="portrait"
                onStickChange={(x, y) => setRightStick({ x, y })}
                onBeep={handleBeep}
                onStop={handleEmergencyStop}
                onToggleBlockFwd={handleToggleBlockFwd}
                onToggleAuto={handleToggleAuto}
                onCyclePowerCap={handleCyclePowerCap}
                onHaptic={fireHaptic}
              />
            </section>
          ) : (
            <section
              aria-label="Touch drive controls"
              className="shrink-0 h-[40dvh] sm:h-[37dvh] min-h-[248px] sm:min-h-[214px] max-h-[320px] sm:max-h-[290px] bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-md p-2 flex flex-col sm:grid sm:grid-cols-12 gap-2 items-stretch"
            >
              {/* Mobile Phone (< sm): 2 generous thumb halves on top + Aux strip below */}
              <div className="flex-1 min-h-0 grid grid-cols-2 gap-2 sm:contents">
                <div className="min-h-0 flex sm:col-span-4">
                  <ThrottleControl
                    mode={settings.controlMode}
                    throttle={drive.throttle}
                    speedLimitPct={settings.speedLimitPct}
                    springReturnThrottle={settings.springReturnThrottle}
                    pressedFwd={drive.pressedKeys.fwd}
                    pressedRev={drive.pressedKeys.rev}
                    onSliderChange={drive.handleThrottleSlider}
                    onHoldFwd={(active) => drive.setPressedKeys((p) => ({ ...p, fwd: active }))}
                    onHoldRev={(active) => drive.setPressedKeys((p) => ({ ...p, rev: active }))}
                    onHaptic={fireHaptic}
                  />
                </div>

                <div className="min-h-0 flex sm:col-span-4 sm:order-3">
                  <SteeringControl
                    mode={settings.controlMode}
                    steer={drive.steer}
                    springReturnSteering={settings.springReturnSteering}
                    pressedLeft={drive.pressedKeys.left}
                    pressedRight={drive.pressedKeys.right}
                    onSliderChange={drive.handleSteerSlider}
                    onHoldLeft={(active) => drive.setPressedKeys((p) => ({ ...p, left: active }))}
                    onHoldRight={(active) => drive.setPressedKeys((p) => ({ ...p, right: active }))}
                    onHaptic={fireHaptic}
                  />
                </div>
              </div>

              <div className="shrink-0 sm:hidden">
                <AuxControlDeck
                  layout="compact-row"
                  speedLimitPct={settings.speedLimitPct}
                  lightsOn={lightsOn}
                  hornActive={drive.hornActive}
                  isConnected={isConnected}
                  onSpeedLimitChange={(limit) =>
                    setSettings((prev) => ({ ...prev, speedLimitPct: limit }))
                  }
                  onToggleLights={handleToggleLights}
                  onHornPress={handleHornPress}
                  onEmergencyStop={drive.handleEmergencyStop}
                  onHaptic={fireHaptic}
                />
              </div>

              <div className="hidden sm:flex sm:col-span-4 sm:order-2 min-h-0 flex-col justify-end">
                <AuxControlDeck
                  speedLimitPct={settings.speedLimitPct}
                  lightsOn={lightsOn}
                  hornActive={drive.hornActive}
                  isConnected={isConnected}
                  onSpeedLimitChange={(limit) =>
                    setSettings((prev) => ({ ...prev, speedLimitPct: limit }))
                  }
                  onToggleLights={handleToggleLights}
                  onHornPress={handleHornPress}
                  onEmergencyStop={drive.handleEmergencyStop}
                  onHaptic={fireHaptic}
                />
              </div>
            </section>
          )}
        </main>
      )}

      {/* Setup, Themes, Protocol & Live Monitor Modal */}
      <BleConfigModal
        open={configOpen}
        settings={settings}
        isConnected={isConnected}
        discoveredChars={link.discoveredChars}
        activeRxUuid={link.activeRxUuid}
        activeTxUuid={link.activeTxUuid}
        logs={link.logs}
        onClose={() => setConfigOpen(false)}
        onUpdateSettings={setSettings}
        onSendMCoreAutoParams={handleSendAutoParams}
        onBindCharacteristic={link.bindCharacteristic}
        onSendRawText={link.sendRawText}
        onClearLogs={link.clearLogs}
        onHaptic={fireHaptic}
      />

      {/* Electron Native BLE / Serial Device Picker */}
      <ElectronDevicePicker onHaptic={fireHaptic} />

      {/* Downloads & App Install Modal */}
      <DownloadModal
        open={downloadOpen}
        settings={settings}
        telemetryRows={link.telemetryRows}
        onClose={() => setDownloadOpen(false)}
        onHaptic={fireHaptic}
      />

      {/* AI Telemetry & Rover Co-Pilot Modal */}
      <AiCopilotModal
        open={aiOpen}
        connectionState={link.connectionState}
        telemetry={link.telemetry}
        telemetryRows={link.telemetryRows}
        settings={settings}
        onClose={() => setAiOpen(false)}
        onExecuteAction={handleExecuteAiAction}
        onHaptic={fireHaptic}
      />

      {/* Arduino Sketch IDE & Web Serial STK500v1 Uploader */}
      <ArduinoIdeModal
        open={ideOpen}
        isConnected={isConnected}
        activeTransport={link.activeTransport}
        serialSupported={link.serialSupported}
        logs={link.logs}
        onClose={() => setIdeOpen(false)}
        onConnectSerial={() => link.connect('serial', settings.baudRate)}
        onDisconnect={link.disconnect}
        onSendRawText={link.sendRawText}
        onClearLogs={link.clearLogs}
        onHaptic={fireHaptic}
      />

      {/* Live Multi-Channel Telemetry Scope & Command Console */}
      <TelemetryScopeModal
        open={scopeOpen}
        isConnected={isConnected}
        telemetry={link.telemetry}
        telemetryRows={link.telemetryRows}
        units={settings.units}
        logs={link.logs}
        onClose={() => setScopeOpen(false)}
        onPing={link.sendMCorePing}
        onSendRawText={link.sendRawText}
        onClearLogs={link.clearLogs}
        onResetTelemetry={link.resetTelemetry}
        onHaptic={fireHaptic}
      />

      {/* Interactive Field Go-Bag Checklist */}
      <GoBagModal
        open={goBagOpen}
        items={goBagItems}
        isConnected={isConnected}
        isOnline={offline.isOnline}
        offlineReady={offline.offlineReady}
        voltage={link.telemetry.voltage}
        onChangeItems={setGoBagItems}
        onClose={() => setGoBagOpen(false)}
        onHaptic={fireHaptic}
      />

      {/* Unified All-Features Command Hub */}
      <FeaturesModal
        open={featuresOpen}
        settings={settings}
        isConnected={isConnected}
        editMode={editMode}
        lightsOn={lightsOn}
        cruiseActive={Boolean(cruiseVector)}
        autoMode={effectiveAutoMode}
        telemetry={link.telemetry}
        telemetryRows={link.telemetryRows}
        pwaInstallable={pwa.isInstallable}
        pwaInstalled={pwa.isInstalled}
        isOnline={offline.isOnline}
        offlineReady={offline.offlineReady}
        goBagPacked={goBagItems.filter((i) => i.checked).length}
        goBagTotal={goBagItems.length}
        onClose={() => setFeaturesOpen(false)}
        onOpenAi={() => setAiOpen(true)}
        onOpenIde={() => setIdeOpen(true)}
        onOpenScope={() => setScopeOpen(true)}
        onOpenGoBag={() => setGoBagOpen(true)}
        onOpenSetup={() => setConfigOpen(true)}
        onOpenDownloadOrInstall={() => {
          if (pwa.isInstallable && !pwa.isInstalled) {
            void pwa.install();
          } else {
            setDownloadOpen(true);
          }
        }}
        onToggleEditMode={() =>
          setEditMode((v) => {
            if (v) setSwapSource(null);
            return !v;
          })
        }
        onUpdateSettings={setSettings}
        onOpenMCoreTool={(tool) => setActiveMCoreTool(tool)}
        onToggleCruise={handleToggleCruise}
        onToggleAuto={handleToggleAuto}
        onToggleBlockFwd={handleToggleBlockFwd}
        onToggleMute={handleToggleMute}
        onToggleLights={handleToggleLights}
        onBeep={handleBeep}
        onPing={link.sendMCorePing}
        onEmergencyStop={handleEmergencyStop}
        onResetTelemetry={link.resetTelemetry}
        onHaptic={fireHaptic}
      />
    </div>
  );
}
