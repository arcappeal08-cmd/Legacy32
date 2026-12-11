import React, { useMemo, useState } from 'react';
import {
  Activity,
  Backpack,
  Bell,
  Bot,
  Check,
  ClipboardCopy,
  Code2,
  Compass,
  Download,
  Gamepad2,
  Gauge,
  Grid2x2,
  LayoutGrid,
  Lightbulb,
  Moon,
  OctagonX,
  Palette,
  RefreshCw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  BLE_PROFILES,
  ControllerSettings,
  THEME_META,
  TelemetryData,
  TelemetryRow,
  ThemeId,
} from '../types/controller';
import { HapticPattern } from '../utils/haptics';
import { MCoreToolTab } from './HardwareToolsPanel';

interface FeaturesModalProps {
  open: boolean;
  settings: ControllerSettings;
  isConnected: boolean;
  editMode: boolean;
  lightsOn: boolean;
  cruiseActive: boolean;
  autoMode: boolean;
  telemetry: TelemetryData;
  telemetryRows: TelemetryRow[];
  pwaInstallable: boolean;
  pwaInstalled: boolean;
  isOnline: boolean;
  offlineReady: boolean;
  goBagPacked: number;
  goBagTotal: number;
  onClose: () => void;
  onOpenAi: () => void;
  onOpenIde: () => void;
  onOpenScope: () => void;
  onOpenGoBag: () => void;
  onOpenSetup: () => void;
  onOpenDownloadOrInstall: () => void;
  onToggleEditMode: () => void;
  onUpdateSettings: (updater: (prev: ControllerSettings) => ControllerSettings) => void;
  onOpenMCoreTool: (tool: MCoreToolTab) => void;
  onToggleCruise: () => void;
  onToggleAuto: () => void;
  onToggleBlockFwd: () => void;
  onToggleMute: () => void;
  onToggleLights: () => void;
  onBeep: () => void;
  onPing: () => void;
  onEmergencyStop: () => void;
  onResetTelemetry: () => void;
  onHaptic: (kind: HapticPattern) => void;
}

export const FeaturesModal: React.FC<FeaturesModalProps> = ({
  open,
  settings,
  isConnected,
  editMode,
  lightsOn,
  cruiseActive,
  autoMode,
  telemetry,
  telemetryRows,
  pwaInstallable,
  pwaInstalled,
  isOnline,
  offlineReady,
  goBagPacked,
  goBagTotal,
  onClose,
  onOpenAi,
  onOpenIde,
  onOpenScope,
  onOpenGoBag,
  onOpenSetup,
  onOpenDownloadOrInstall,
  onToggleEditMode,
  onUpdateSettings,
  onOpenMCoreTool,
  onToggleCruise,
  onToggleAuto,
  onToggleBlockFwd,
  onToggleMute,
  onToggleLights,
  onBeep,
  onPing,
  onEmergencyStop,
  onResetTelemetry,
  onHaptic,
}) => {
  const [query, setQuery] = useState('');
  const [copiedDiag, setCopiedDiag] = useState(false);

  const q = query.trim().toLowerCase();

  const studioItems = useMemo(
    () => [
      {
        id: 'ai',
        title: 'AI Rover Co-Pilot',
        subtitle: 'Telemetry diagnostics & smart drive commands',
        badge: 'AI',
        active: false,
        icon: Sparkles,
        onClick: () => {
          onClose();
          onOpenAi();
        },
      },
      {
        id: 'ide',
        title: 'Arduino IDE & USB Flasher',
        subtitle: 'Edit mCore sketch, toggle macros & flash over USB',
        badge: 'IDE',
        active: false,
        icon: Code2,
        onClick: () => {
          onClose();
          onOpenIde();
        },
      },
      {
        id: 'scope',
        title: 'Live Telemetry Scope',
        subtitle: 'Multi-channel waveforms, raw frame console & CSV',
        badge: `${telemetry.packetCount} pkts`,
        active: false,
        icon: Activity,
        onClick: () => {
          onClose();
          onOpenScope();
        },
      },
      {
        id: 'layout',
        title: 'Gauge Layout Editor',
        subtitle: 'Reorder, resize, restyle gauges & swap presets',
        badge: editMode ? 'Editing' : 'Edit',
        active: editMode,
        icon: LayoutGrid,
        onClick: () => {
          onClose();
          onToggleEditMode();
        },
      },
      {
        id: 'setup',
        title: 'Hardware Setup & Protocol',
        subtitle: 'BLE/Serial UUIDs, RJ25 ports, battery pack & monitor',
        badge: settings.transport.toUpperCase(),
        active: false,
        icon: SlidersHorizontal,
        onClick: () => {
          onClose();
          onOpenSetup();
        },
      },
      {
        id: 'gobag',
        title: 'Go-Bag Field Checklist',
        subtitle: 'Interactive rover kit, batteries, tools & pre-flight checks',
        badge: `${goBagPacked}/${goBagTotal} packed`,
        active: goBagTotal > 0 && goBagPacked === goBagTotal,
        icon: Backpack,
        onClick: () => {
          onClose();
          onOpenGoBag();
        },
      },
      {
        id: 'app',
        title: pwaInstallable && !pwaInstalled ? 'Install Standalone App' : 'Offline App & Exports',
        subtitle: offlineReady
          ? 'Offline cached · install app, export .ino & CSV/JSON logs'
          : 'Install PWA/Electron app, export .ino & CSV/JSON logs',
        badge: !isOnline ? 'Offline' : offlineReady ? 'Offline Ready' : 'Export',
        active: !isOnline || offlineReady,
        icon: Download,
        onClick: () => {
          onClose();
          onOpenDownloadOrInstall();
        },
      },
    ],
    [
      editMode,
      goBagPacked,
      goBagTotal,
      isOnline,
      offlineReady,
      onClose,
      onOpenAi,
      onOpenDownloadOrInstall,
      onOpenGoBag,
      onOpenIde,
      onOpenScope,
      onOpenSetup,
      onToggleEditMode,
      pwaInstallable,
      pwaInstalled,
      settings.transport,
      telemetry.packetCount,
    ],
  );

  const filteredStudios = useMemo(
    () =>
      !q
        ? studioItems
        : studioItems.filter(
            (item) =>
              item.title.toLowerCase().includes(q) ||
              item.subtitle.toLowerCase().includes(q) ||
              item.badge.toLowerCase().includes(q),
          ),
    [q, studioItems],
  );

  if (!open) return null;

  const isV15Stock = settings.ble.commandFormat === 'mcore_v15';
  const showDrivingSection =
    !q ||
    'drive joycon sliders keycaps tank arcade speed firmware guard cruise macros rgb led trim beep mute ping invert'.includes(
      q,
    ) ||
    'control mode motor speed limit obstacle auto manual'.includes(q);
  const showAppearanceSection =
    !q ||
    'theme dark light obsidian field phosphor arcade midnight retro90s diagnostics csv reset'.includes(
      q,
    );

  const handleCopyDiagnostics = async () => {
    onHaptic('detent');
    const report = [
      `MOSAICO BLE DIAGNOSTICS (${new Date().toISOString()})`,
      `Link: ${isConnected ? 'Connected' : 'Disconnected'} | Transport: ${settings.transport.toUpperCase()} | Format: ${settings.ble.commandFormat}`,
      `Handshake: ${telemetry.handshake ?? 'None'} | Packets: ${telemetry.packetCount} | Ping: ${telemetry.pingMs !== null ? `${telemetry.pingMs}ms` : '--'}`,
      `Sensors: Dist=${telemetry.distance ?? '--'}cm | Temp=${telemetry.temperature ?? '--'}C | Hum=${telemetry.humidity ?? '--'}% | Light=${telemetry.light ?? '--'}%`,
      `Power: Batt=${telemetry.battery ?? '--'}% (${telemetry.voltage !== null ? `${telemetry.voltage}V` : '--V'}) | Pack=${settings.mcore.batteryPack}`,
      `Drive: M1=${telemetry.motorL ?? '--'} | M2=${telemetry.motorR ?? '--'} | Trim L=${settings.mcore.leftMotorPct}% R=${settings.mcore.rightMotorPct}% | Cap=${settings.speedLimitPct}%`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(report);
      setCopiedDiag(true);
      window.setTimeout(() => setCopiedDiag(false), 1800);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleExportCsv = () => {
    onHaptic('detent');
    if (telemetryRows.length === 0) return;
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

  return (
    <div
      className="modal-backdrop-in fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-5"
      onClick={() => {
        onHaptic('tick');
        onClose();
      }}
    >
      <div
        role="dialog"
        aria-label="All features hub"
        className="modal-panel-in w-full max-w-3xl max-h-[90dvh] sm:max-h-[92dvh] flex flex-col rounded-t-2xl sm:rounded-md bg-[var(--bg-panel)] border-t sm:border border-[var(--border-strong)] shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-header)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Grid2x2 className="w-4 h-4 text-[var(--accent)] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[var(--ink-primary)] truncate">
                All Features & Command Hub
              </h2>
              <p className="font-mono text-[10px] text-[var(--ink-muted)] truncate">
                Studios, Rover Hardware Tools, Themes & Telemetry Utilities
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onHaptic('tap');
              onClose();
            }}
            aria-label="Close features"
            className="min-h-[36px] min-w-[36px] rounded flex items-center justify-center bg-[var(--bg-control)] border border-[var(--border-subtle)] text-[var(--ink-primary)] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search Filter */}
        <div className="shrink-0 px-4 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-inset)] flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-[var(--ink-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter features, tools, themes, or modes..."
              className="w-full min-h-[34px] pl-8 pr-3 rounded bg-[var(--bg-panel)] border border-[var(--border-subtle)] font-mono text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
          <span className="hidden sm:inline font-mono text-[10px] text-[var(--ink-muted)] whitespace-nowrap">
            Keys: F Features · G Go-Bag · C Cruise · Space Stop
          </span>
        </div>

        {/* Scrollable Feature Hub */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
          {/* Studios & Workspace Tools */}
          {filteredStudios.length > 0 && (
            <section className="space-y-2">
              <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                Studios, Editors & Exports
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {filteredStudios.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onHaptic('tap');
                        item.onClick();
                      }}
                      className={[
                        'min-h-[58px] p-3 rounded border text-left transition-colors flex items-center justify-between gap-2.5',
                        item.active
                          ? 'bg-[var(--bg-control)] border-[var(--accent)]'
                          : 'bg-[var(--bg-inset)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]',
                      ].join(' ')}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded bg-[var(--bg-panel)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
                          <Icon className="w-4 h-4 text-[var(--accent)]" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                            {item.title}
                          </div>
                          <div className="font-mono text-[10px] text-[var(--ink-muted)] truncate">
                            {item.subtitle}
                          </div>
                        </div>
                      </div>
                      <span
                        className={[
                          'px-2 py-0.5 rounded font-mono text-[10px] border shrink-0 whitespace-nowrap',
                          item.active
                            ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)] font-semibold'
                            : 'bg-[var(--bg-panel)] text-[var(--ink-secondary)] border-[var(--border-subtle)]',
                        ].join(' ')}
                      >
                        {item.badge}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Rover Control, Firmware & Hardware Tools */}
          {showDrivingSection && (
            <section className="space-y-2.5 rounded-md bg-[var(--bg-inset)] border border-[var(--border-subtle)] p-3">
              <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                Rover Drive & Hardware Controls
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {/* Control Mode */}
                <div className="space-y-1">
                  <div className="font-mono text-[10px] text-[var(--ink-secondary)] flex items-center gap-1">
                    <Gamepad2 className="w-3 h-3 text-[var(--accent)]" />
                    <span>Control Layout</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(['joycon', 'sticks', 'dpad'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => {
                          onHaptic('detent');
                          onUpdateSettings((p) => ({ ...p, controlMode: mode }));
                        }}
                        className={[
                          'min-h-[34px] px-2 rounded border font-mono text-[11px] capitalize whitespace-nowrap',
                          settings.controlMode === mode
                            ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)] font-semibold'
                            : 'bg-[var(--bg-control)] text-[var(--ink-secondary)] border-[var(--border-subtle)]',
                        ].join(' ')}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Speed Cap */}
                <div className="space-y-1">
                  <div className="font-mono text-[10px] text-[var(--ink-secondary)] flex items-center gap-1">
                    <Gauge className="w-3 h-3 text-[var(--accent)]" />
                    <span>Power / Speed Limit</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {([25, 60, 100] as const).map((cap) => (
                      <button
                        key={cap}
                        type="button"
                        onClick={() => {
                          onHaptic('detent');
                          onUpdateSettings((p) => ({ ...p, speedLimitPct: cap }));
                        }}
                        className={[
                          'min-h-[34px] px-2 rounded border font-mono text-[11px] tabular-nums whitespace-nowrap',
                          settings.speedLimitPct === cap
                            ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)] font-semibold'
                            : 'bg-[var(--bg-control)] text-[var(--ink-secondary)] border-[var(--border-subtle)]',
                        ].join(' ')}
                      >
                        {cap}%
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Quick Hardware Action Grid */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onHaptic('detent');
                    onUpdateSettings((prev) => {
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
                  className={[
                    'min-h-[34px] px-2.5 rounded border font-mono text-[11px] whitespace-nowrap',
                    isV15Stock
                      ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)] font-semibold'
                      : 'bg-[var(--bg-control)] text-[var(--ink-primary)] border-[var(--border-subtle)]',
                  ].join(' ')}
                >
                  Firmware: {isV15Stock ? 'v1.5 Stock' : 'Sketch'}
                </button>

                {settings.controlMode === 'joycon' && (
                  <button
                    type="button"
                    onClick={() => {
                      onHaptic('detent');
                      onUpdateSettings((p) => ({
                        ...p,
                        joyConStyle: p.joyConStyle === 'tank' ? 'arcade' : 'tank',
                      }));
                    }}
                    className="min-h-[34px] px-2.5 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-primary)] whitespace-nowrap"
                  >
                    Stick: {settings.joyConStyle === 'tank' ? 'Tank' : 'Arcade'}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    onHaptic('tap');
                    onUpdateSettings((p) => ({ ...p, invertThrottle: !p.invertThrottle }));
                  }}
                  className={[
                    'min-h-[34px] px-2.5 rounded border font-mono text-[11px] whitespace-nowrap',
                    settings.invertThrottle
                      ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)] font-semibold'
                      : 'bg-[var(--bg-control)] text-[var(--ink-secondary)] border-[var(--border-subtle)]',
                  ].join(' ')}
                >
                  Invert Fwd/Back: {settings.invertThrottle ? 'ON' : 'OFF'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onHaptic('tap');
                    onToggleBlockFwd();
                  }}
                  className={[
                    'min-h-[34px] px-2.5 rounded border font-mono text-[11px] flex items-center gap-1 whitespace-nowrap',
                    settings.mcore.blockForward
                      ? 'bg-[var(--bg-control)] text-[var(--ink-primary)] border-[var(--border-strong)]'
                      : 'bg-[var(--bg-panel)] text-[var(--ink-muted)] border-[var(--border-subtle)]',
                  ].join(' ')}
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>Guard: {settings.mcore.blockForward ? 'ON' : 'OFF'}</span>
                </button>

                {!isV15Stock && (
                  <button
                    type="button"
                    onClick={() => {
                      onHaptic('detent');
                      onToggleAuto();
                    }}
                    className={[
                      'min-h-[34px] px-2.5 rounded border font-mono text-[11px] flex items-center gap-1 whitespace-nowrap',
                      autoMode
                        ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)] font-semibold'
                        : 'bg-[var(--bg-control)] text-[var(--ink-primary)] border-[var(--border-subtle)]',
                    ].join(' ')}
                  >
                    <Bot className="w-3.5 h-3.5" />
                    <span>{autoMode ? 'Auto Mode' : 'Manual Mode'}</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={!isConnected}
                  onClick={onToggleCruise}
                  className={[
                    'min-h-[34px] px-2.5 rounded border font-mono text-[11px] flex items-center gap-1 whitespace-nowrap disabled:opacity-40',
                    cruiseActive
                      ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)] font-semibold'
                      : 'bg-[var(--bg-control)] text-[var(--ink-primary)] border-[var(--border-subtle)]',
                  ].join(' ')}
                >
                  <Gauge className="w-3.5 h-3.5" />
                  <span>{cruiseActive ? 'Cruising' : 'Cruise Hold'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onHaptic('tap');
                    onClose();
                    onOpenMCoreTool('macros');
                  }}
                  className="min-h-[34px] px-2.5 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-primary)] flex items-center gap-1 whitespace-nowrap"
                >
                  <Compass className="w-3.5 h-3.5 text-[var(--accent)]" />
                  <span>Macros & Path Rec</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onHaptic('tap');
                    onClose();
                    onOpenMCoreTool('leds');
                  }}
                  className="min-h-[34px] px-2.5 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-primary)] flex items-center gap-1 whitespace-nowrap"
                >
                  <Lightbulb className="w-3.5 h-3.5 text-[var(--accent)]" />
                  <span>RGB LEDs & Tone</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onHaptic('tap');
                    onClose();
                    onOpenMCoreTool('trim');
                  }}
                  className="min-h-[34px] px-2.5 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-primary)] whitespace-nowrap tabular-nums"
                >
                  L/R Trim ({settings.mcore.leftMotorPct}/{settings.mcore.rightMotorPct}%)
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onHaptic('tap');
                    onToggleLights();
                  }}
                  className={[
                    'min-h-[34px] px-2.5 rounded border font-mono text-[11px] flex items-center gap-1 whitespace-nowrap',
                    lightsOn
                      ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)] font-semibold'
                      : 'bg-[var(--bg-control)] text-[var(--ink-secondary)] border-[var(--border-subtle)]',
                  ].join(' ')}
                >
                  <Lightbulb className="w-3.5 h-3.5" />
                  <span>Lights: {lightsOn ? 'ON' : 'OFF'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onHaptic('tap');
                    onToggleMute();
                  }}
                  className={[
                    'min-h-[34px] px-2.5 rounded border font-mono text-[11px] flex items-center gap-1 whitespace-nowrap',
                    settings.mcore.muted
                      ? 'bg-[var(--alert-bg)] border-[var(--alert)]/70 text-[var(--alert)]'
                      : 'bg-[var(--bg-control)] border-[var(--border-subtle)] text-[var(--ink-secondary)]',
                  ].join(' ')}
                >
                  {settings.mcore.muted ? (
                    <VolumeX className="w-3.5 h-3.5" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5" />
                  )}
                  <span>{settings.mcore.muted ? 'Muted' : 'Sound ON'}</span>
                </button>

                <button
                  type="button"
                  disabled={!isConnected}
                  onClick={() => {
                    onHaptic('heavy');
                    onBeep();
                  }}
                  className="min-h-[34px] px-2.5 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-primary)] disabled:opacity-40 flex items-center gap-1 whitespace-nowrap"
                >
                  <Bell className="w-3.5 h-3.5" />
                  <span>Beep</span>
                </button>

                <button
                  type="button"
                  disabled={!isConnected}
                  onClick={() => {
                    onHaptic('tick');
                    onPing();
                  }}
                  className="min-h-[34px] px-2.5 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-primary)] disabled:opacity-40 whitespace-nowrap tabular-nums"
                >
                  Ping {telemetry.pingMs !== null ? `(${telemetry.pingMs}ms)` : ''}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onHaptic('heavy');
                    onEmergencyStop();
                  }}
                  className="min-h-[34px] px-2.5 rounded bg-[var(--alert)] text-white font-mono text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap"
                >
                  <OctagonX className="w-3.5 h-3.5" />
                  <span>E-Stop</span>
                </button>
              </div>
            </section>
          )}

          {/* Themes, Appearance & Diagnostics Utilities */}
          {showAppearanceSection && (
            <section className="space-y-3 rounded-md bg-[var(--bg-inset)] border border-[var(--border-subtle)] p-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)] flex items-center gap-1.5">
                  <Palette className="w-3.5 h-3.5 text-[var(--accent)]" />
                  Themes, Mode & Diagnostics
                </span>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onHaptic('detent');
                      onUpdateSettings((p) => ({
                        ...p,
                        colorMode: p.colorMode === 'dark' ? 'light' : 'dark',
                      }));
                    }}
                    className="min-h-[32px] px-2.5 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-primary)] flex items-center gap-1.5 whitespace-nowrap"
                  >
                    {settings.colorMode === 'dark' ? (
                      <Moon className="w-3.5 h-3.5 text-[var(--accent)]" />
                    ) : (
                      <Sun className="w-3.5 h-3.5 text-[var(--accent)]" />
                    )}
                    <span>{settings.colorMode === 'dark' ? 'Dark Mode' : 'Light Mode'}</span>
                  </button>
                </div>
              </div>

              {/* All 6 Themes */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {(Object.keys(THEME_META) as ThemeId[]).map((tid) => {
                  const meta = THEME_META[tid];
                  const active = settings.theme === tid;
                  return (
                    <button
                      key={tid}
                      type="button"
                      onClick={() => {
                        onHaptic('detent');
                        onUpdateSettings((p) => ({ ...p, theme: tid }));
                      }}
                      className={[
                        'min-h-[38px] px-2.5 py-1.5 rounded border text-left flex items-center justify-between gap-2',
                        active
                          ? 'bg-[var(--bg-control)] border-[var(--accent)] text-[var(--ink-primary)]'
                          : 'bg-[var(--bg-panel)] border-[var(--border-subtle)] text-[var(--ink-secondary)]',
                      ].join(' ')}
                    >
                      <span className="font-mono text-[11px] font-medium truncate">
                        {meta.name}
                      </span>
                      <span
                        className="w-3 h-3 rounded-sm shrink-0 border border-black/30"
                        style={{ backgroundColor: meta.swatch }}
                      />
                    </button>
                  );
                })}
              </div>

              {/* Utilities */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={handleCopyDiagnostics}
                  className="min-h-[34px] px-2.5 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-primary)] flex items-center gap-1.5 whitespace-nowrap"
                >
                  {copiedDiag ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <ClipboardCopy className="w-3.5 h-3.5 text-[var(--accent)]" />
                  )}
                  <span>{copiedDiag ? 'Diagnostics Copied' : 'Copy Diagnostics'}</span>
                </button>

                <button
                  type="button"
                  disabled={telemetryRows.length === 0}
                  onClick={handleExportCsv}
                  className="min-h-[34px] px-2.5 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-primary)] flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV ({telemetryRows.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onHaptic('tap');
                    onResetTelemetry();
                  }}
                  className="min-h-[34px] px-2.5 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-secondary)] flex items-center gap-1.5 whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Reset Telemetry</span>
                </button>
              </div>
            </section>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 px-4 py-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-header)] flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] text-[var(--ink-muted)] truncate">
            {THEME_META[settings.theme].name} · {settings.colorMode.toUpperCase()} ·{' '}
            {!isOnline
              ? 'OFFLINE MODE'
              : offlineReady
                ? 'OFFLINE CACHED'
                : 'ONLINE'}
          </span>
          <button
            type="button"
            onClick={() => {
              onHaptic('tap');
              onClose();
            }}
            className="min-h-[34px] px-4 rounded bg-[var(--accent)] text-[var(--accent-ink)] font-mono text-xs font-semibold whitespace-nowrap"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
