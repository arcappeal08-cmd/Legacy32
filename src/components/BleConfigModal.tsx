import React, { useState } from 'react';
import { Send, Trash2, X } from 'lucide-react';
import {
  BATTERY_PACK_META,
  BatteryPackId,
  BLE_PROFILES,
  BleLogEntry,
  BleProfileId,
  ControllerSettings,
  DiscoveredCharacteristic,
  THEME_META,
  ThemeId,
} from '../types/controller';
import { HapticPattern } from '../utils/haptics';

interface BleConfigModalProps {
  open: boolean;
  settings: ControllerSettings;
  isConnected: boolean;
  discoveredChars: DiscoveredCharacteristic[];
  activeRxUuid: string | null;
  activeTxUuid: string | null;
  logs: BleLogEntry[];
  onClose: () => void;
  onUpdateSettings: (updater: (prev: ControllerSettings) => ControllerSettings) => void;
  onSendMCoreAutoParams: (speed: number, thresholdCm: number) => void;
  onBindCharacteristic: (role: 'rx' | 'tx', uuid: string) => Promise<void>;
  onSendRawText: (text: string) => Promise<void>;
  onClearLogs: () => void;
  onHaptic: (kind: HapticPattern) => void;
}

export const BleConfigModal: React.FC<BleConfigModalProps> = ({
  open,
  settings,
  isConnected,
  discoveredChars,
  activeRxUuid,
  activeTxUuid,
  logs,
  onClose,
  onUpdateSettings,
  onSendMCoreAutoParams,
  onBindCharacteristic,
  onSendRawText,
  onClearLogs,
  onHaptic,
}) => {
  const [tab, setTab] = useState<'theme' | 'protocol' | 'hardware' | 'console'>('theme');
  const [rawInput, setRawInput] = useState('');

  if (!open) return null;

  const selectProfile = (profileId: BleProfileId) => {
    onHaptic('tap');
    const p = BLE_PROFILES[profileId];
    onUpdateSettings((prev) => ({
      ...prev,
      ble: {
        ...prev.ble,
        profile: profileId,
        serviceUuid: profileId === 'custom' ? prev.ble.serviceUuid : p.serviceUuid,
        rxCharUuid: profileId === 'custom' ? prev.ble.rxCharUuid : p.rxCharUuid,
        txCharUuid: profileId === 'custom' ? prev.ble.txCharUuid : p.txCharUuid,
      },
    }));
  };

  const handleSendTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawInput.trim()) return;
    onHaptic('tap');
    await onSendRawText(`${rawInput.trim()}\n`);
    setRawInput('');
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
        className="modal-panel-in w-full max-w-2xl max-h-[90dvh] flex flex-col rounded-t-2xl sm:rounded-md bg-[var(--bg-panel)] border-t sm:border border-[var(--border-strong)] shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
              Controller, Themes & Hardware Protocol
            </h2>
            <p className="font-mono text-[11px] text-[var(--ink-muted)]">
              Makeblock mCore 115200 · Web Bluetooth & Web Serial · Joy-Con Ergonomics
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              onHaptic('tap');
              onClose();
            }}
            aria-label="Close setup"
            className="min-h-[38px] min-w-[38px] rounded flex items-center justify-center bg-[var(--bg-control)] border border-[var(--border-subtle)] text-[var(--ink-primary)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="shrink-0 px-4 py-2 border-b border-[var(--border-subtle)] flex items-center gap-1.5 bg-[var(--bg-header)] overflow-x-auto">
          {(
            [
              { id: 'theme', label: 'Themes & mCore' },
              { id: 'protocol', label: 'BLE / Serial' },
              { id: 'hardware', label: 'Controls & Units' },
              { id: 'console', label: `Monitor (${logs.length})` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onHaptic('tick');
                setTab(item.id);
              }}
              className={[
                'min-h-[34px] px-3 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0',
                tab === item.id
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] bg-[var(--bg-control)] border border-[var(--border-subtle)]',
              ].join(' ')}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {tab === 'theme' && (
            <>
              <div className="space-y-2">
                <div className="text-xs font-medium text-[var(--ink-primary)]">
                  Hardware Surface Theme
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(Object.keys(THEME_META) as ThemeId[]).map((tid) => {
                    const meta = THEME_META[tid];
                    const active = settings.theme === tid;
                    return (
                      <button
                        key={tid}
                        type="button"
                        onClick={() => {
                          onHaptic('detent');
                          onUpdateSettings((prev) => ({ ...prev, theme: tid }));
                        }}
                        className={[
                          'min-h-[56px] p-2.5 rounded border text-left flex items-center justify-between gap-2 transition-colors',
                          active
                            ? 'bg-[var(--bg-control)] border-[var(--accent)]'
                            : 'bg-[var(--bg-inset)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]',
                        ].join(' ')}
                      >
                        <div>
                          <div className="text-xs font-semibold text-[var(--ink-primary)]">
                            {meta.name}
                          </div>
                          <div className="font-mono text-[10px] text-[var(--ink-muted)]">
                            {meta.subtitle}
                          </div>
                        </div>
                        {tid === 'joycon' ? (
                          <span className="w-5 h-4 rounded-sm shrink-0 border border-black/30 overflow-hidden grid grid-cols-2">
                            <span className="bg-[#ff3b5c]" />
                            <span className="bg-[#00c8ff]" />
                          </span>
                        ) : tid === 'retro90s' ? (
                          <span className="w-5 h-4 rounded-sm shrink-0 border border-black/30 overflow-hidden grid grid-cols-2">
                            <span className="bg-[#e04f8a]" />
                            <span className="bg-[#2ce6c8]" />
                          </span>
                        ) : (
                          <span
                            style={{ backgroundColor: meta.swatch }}
                            className="w-4 h-4 rounded-sm shrink-0 border border-black/30"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* mCore v1.5 Firmware & RJ25 Port Mapping */}
              <div className="p-3 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <div className="text-xs font-semibold text-[var(--ink-primary)]">
                      Makeblock mCore v1.5 Firmware Mode
                    </div>
                    <div className="font-mono text-[10px] text-[var(--ink-muted)]">
                      Switch between factory FF 55 binary firmware and custom Arduino sketch
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        onHaptic('detent');
                        const p = BLE_PROFILES.makeblock_le;
                        onUpdateSettings((prev) => ({
                          ...prev,
                          ble: {
                            ...prev.ble,
                            profile: 'makeblock_le',
                            serviceUuid: p.serviceUuid,
                            rxCharUuid: p.rxCharUuid,
                            txCharUuid: p.txCharUuid,
                            packetFormat: 'mcore_v15',
                            commandFormat: 'mcore_v15',
                          },
                        }));
                      }}
                      className={[
                        'min-h-[30px] px-2.5 rounded font-mono text-[11px] font-semibold border',
                        settings.ble.commandFormat === 'mcore_v15'
                          ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                          : 'bg-[var(--bg-control)] text-[var(--ink-secondary)] border-[var(--border-subtle)]',
                      ].join(' ')}
                    >
                      v1.5 Stock (FF 55)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onHaptic('detent');
                        const p = BLE_PROFILES.hm10;
                        onUpdateSettings((prev) => ({
                          ...prev,
                          ble: {
                            ...prev.ble,
                            profile: 'hm10',
                            serviceUuid: p.serviceUuid,
                            rxCharUuid: p.rxCharUuid,
                            txCharUuid: p.txCharUuid,
                            packetFormat: 'auto',
                            commandFormat: 'mcore',
                          },
                        }));
                      }}
                      className={[
                        'min-h-[30px] px-2.5 rounded font-mono text-[11px] font-semibold border',
                        settings.ble.commandFormat === 'mcore'
                          ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                          : 'bg-[var(--bg-control)] text-[var(--ink-secondary)] border-[var(--border-subtle)]',
                      ].join(' ')}
                    >
                      Custom Sketch
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1 border-t border-[var(--border-subtle)]">
                  <div>
                    <div className="font-mono text-[10px] text-[var(--ink-muted)] mb-1">
                      Ultrasonic RJ25 Port
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {([1, 2, 3, 4] as const).map((port) => (
                        <button
                          key={port}
                          type="button"
                          onClick={() => {
                            onHaptic('tick');
                            onUpdateSettings((p) => ({
                              ...p,
                              mcore: { ...p.mcore, ultrasonicPort: port },
                            }));
                          }}
                          className={[
                            'min-h-[30px] rounded font-mono text-[11px]',
                            settings.mcore.ultrasonicPort === port
                              ? 'bg-[var(--accent)] text-[var(--accent-ink)] font-semibold'
                              : 'bg-[var(--bg-control)] text-[var(--ink-secondary)]',
                          ].join(' ')}
                        >
                          P{port}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="font-mono text-[10px] text-[var(--ink-muted)] mb-1">
                      DHT11 / Humiture Port
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {([1, 2, 3, 4] as const).map((port) => (
                        <button
                          key={port}
                          type="button"
                          onClick={() => {
                            onHaptic('tick');
                            onUpdateSettings((p) => ({
                              ...p,
                              mcore: { ...p.mcore, dhtPort: port },
                            }));
                          }}
                          className={[
                            'min-h-[30px] rounded font-mono text-[11px]',
                            settings.mcore.dhtPort === port
                              ? 'bg-[var(--accent)] text-[var(--accent-ink)] font-semibold'
                              : 'bg-[var(--bg-control)] text-[var(--ink-secondary)]',
                          ].join(' ')}
                        >
                          P{port}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Left / Right Motor Speed Calibration (M1 / M2 Trim) */}
              <div className="p-3 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-[var(--ink-primary)]">
                      Left / Right Motor Speed Calibration (M1 / M2 Trim)
                    </div>
                    <div className="font-mono text-[10px] text-[var(--ink-muted)]">
                      Balance uneven wheels (e.g. lower Left % or boost Right % if one side runs slow)
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onHaptic('detent');
                      onUpdateSettings((p) => ({
                        ...p,
                        mcore: {
                          ...p.mcore,
                          leftMotorPct: 100,
                          rightMotorPct: 100,
                          minMotorPwm: 0,
                          swapMotors: false,
                        },
                      }));
                    }}
                    className="min-h-[28px] px-2.5 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] font-mono text-[10px] text-[var(--ink-secondary)] whitespace-nowrap"
                  >
                    Reset 100%
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <div className="flex justify-between font-mono text-[11px] text-[var(--ink-secondary)] mb-1">
                      <span>Left Motor (M1)</span>
                      <span>{settings.mcore.leftMotorPct}%</span>
                    </div>
                    <input
                      type="range"
                      min={40}
                      max={150}
                      step={2}
                      value={settings.mcore.leftMotorPct}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        onUpdateSettings((p) => ({
                          ...p,
                          mcore: { ...p.mcore, leftMotorPct: val },
                        }));
                      }}
                      className="w-full accent-[var(--accent)]"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between font-mono text-[11px] text-[var(--ink-secondary)] mb-1">
                      <span>Right Motor (M2)</span>
                      <span>{settings.mcore.rightMotorPct}%</span>
                    </div>
                    <input
                      type="range"
                      min={40}
                      max={150}
                      step={2}
                      value={settings.mcore.rightMotorPct}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        onUpdateSettings((p) => ({
                          ...p,
                          mcore: { ...p.mcore, rightMotorPct: val },
                        }));
                      }}
                      className="w-full accent-[var(--accent)]"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between font-mono text-[11px] text-[var(--ink-secondary)] mb-1">
                      <span>Min Start PWM</span>
                      <span>{settings.mcore.minMotorPwm}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={80}
                      step={5}
                      value={settings.mcore.minMotorPwm}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        onUpdateSettings((p) => ({
                          ...p,
                          mcore: { ...p.mcore, minMotorPwm: val },
                        }));
                      }}
                      className="w-full accent-[var(--accent)]"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-[var(--border-subtle)] gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => {
                      onHaptic('tap');
                      onUpdateSettings((p) => ({
                        ...p,
                        mcore: { ...p.mcore, swapMotors: !p.mcore.swapMotors },
                      }));
                    }}
                    className={[
                      'min-h-[30px] px-2.5 rounded border font-mono text-[11px]',
                      settings.mcore.swapMotors
                        ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)] font-semibold'
                        : 'bg-[var(--bg-control)] text-[var(--ink-secondary)] border-[var(--border-subtle)]',
                    ].join(' ')}
                  >
                    Swap M1 / M2: {settings.mcore.swapMotors ? 'ON' : 'OFF'}
                  </button>

                  <div className="grid grid-cols-2 gap-2 flex-1 min-w-[220px]">
                    <select
                      value={settings.mcore.batteryPack}
                      onChange={(e) => {
                        onHaptic('tick');
                        onUpdateSettings((p) => ({
                          ...p,
                          mcore: { ...p.mcore, batteryPack: e.target.value as BatteryPackId },
                        }));
                      }}
                      className="h-8 px-2 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-primary)]"
                    >
                      {(Object.keys(BATTERY_PACK_META) as BatteryPackId[]).map((id) => (
                        <option key={id} value={id}>
                          {BATTERY_PACK_META[id].name}
                        </option>
                      ))}
                    </select>

                    <select
                      value={settings.mcore.batteryAnalogPin}
                      onChange={(e) => {
                        onHaptic('tick');
                        onUpdateSettings((p) => ({
                          ...p,
                          mcore: { ...p.mcore, batteryAnalogPin: Number(e.target.value) },
                        }));
                      }}
                      className="h-8 px-2 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-primary)]"
                    >
                      <option value={-1}>V-Sense Pin: OFF</option>
                      <option value={0}>V-Sense: A0 (Pin 0)</option>
                      <option value={1}>V-Sense: A1 (Pin 1)</option>
                      <option value={2}>V-Sense: A2 (Pin 2)</option>
                      <option value={3}>V-Sense: A3 (Pin 3)</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* mCore Autonomous Mode Tuning */}
              <div className="p-3 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-semibold text-[var(--ink-primary)]">
                      mCore Autonomous Tuning (Command A)
                    </div>
                    <div className="font-mono text-[10px] text-[var(--ink-muted)]">
                      Adjusts Arduino autoSpeed (60–255) & turn distance (8–100 cm)
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!isConnected}
                    onClick={() => {
                      onHaptic('tap');
                      onSendMCoreAutoParams(
                        settings.mcore.autoSpeed,
                        settings.mcore.autoThresholdCm,
                      );
                    }}
                    className="min-h-[32px] px-3 rounded bg-[var(--accent)] text-[var(--accent-ink)] font-mono text-[11px] font-semibold disabled:opacity-40 whitespace-nowrap"
                  >
                    Apply A
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="flex justify-between font-mono text-[11px] text-[var(--ink-secondary)] mb-1">
                      <span>Auto Speed</span>
                      <span>{settings.mcore.autoSpeed} PWM</span>
                    </div>
                    <input
                      type="range"
                      min={60}
                      max={255}
                      step={5}
                      value={settings.mcore.autoSpeed}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        onUpdateSettings((p) => ({
                          ...p,
                          mcore: { ...p.mcore, autoSpeed: val },
                        }));
                      }}
                      className="w-full accent-[var(--accent)]"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between font-mono text-[11px] text-[var(--ink-secondary)] mb-1">
                      <span>Turn Distance</span>
                      <span>{settings.mcore.autoThresholdCm} cm</span>
                    </div>
                    <input
                      type="range"
                      min={8}
                      max={100}
                      step={1}
                      value={settings.mcore.autoThresholdCm}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        onUpdateSettings((p) => ({
                          ...p,
                          mcore: { ...p.mcore, autoThresholdCm: val },
                        }));
                      }}
                      className="w-full accent-[var(--accent)]"
                    />
                  </div>
                </div>
              </div>
            </>
          )}

          {tab === 'protocol' && (
            <>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    {
                      id: 'ble',
                      title: 'Web Bluetooth (BLE)',
                      desc: 'Wireless Bluetooth module / HM-10 / ESP32',
                    },
                    {
                      id: 'serial',
                      title: 'USB Web Serial',
                      desc: 'Direct USB cable to Arduino @ 115200 baud',
                    },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      onHaptic('tap');
                      onUpdateSettings((p) => ({ ...p, transport: t.id }));
                    }}
                    className={[
                      'p-2.5 rounded border text-left',
                      settings.transport === t.id
                        ? 'bg-[var(--bg-control)] border-[var(--accent)]'
                        : 'bg-[var(--bg-inset)] border-[var(--border-subtle)]',
                    ].join(' ')}
                  >
                    <div className="text-xs font-semibold text-[var(--ink-primary)]">{t.title}</div>
                    <div className="font-mono text-[10px] text-[var(--ink-muted)] mt-0.5">
                      {t.desc}
                    </div>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                    Incoming Telemetry Format
                  </label>
                  <select
                    value={settings.ble.packetFormat}
                    onChange={(e) => {
                      onHaptic('tick');
                      onUpdateSettings((prev) => ({
                        ...prev,
                        ble: {
                          ...prev.ble,
                          packetFormat: e.target.value as ControllerSettings['ble']['packetFormat'],
                        },
                      }));
                    }}
                    className="w-full h-10 px-3 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] font-mono text-xs text-[var(--ink-primary)]"
                  >
                    <option value="auto">Auto-Detect (mCore v1.5 / Sketch / JSON / KV)</option>
                    <option value="mcore_v15">Makeblock mCore v1.5 Stock (FF 55 Binary)</option>
                    <option value="mcore">Makeblock mCore Sketch (T dist temp*10 ...)</option>
                    <option value="json">JSON</option>
                    <option value="kv">Key:Value</option>
                    <option value="csv">CSV</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">
                    Outgoing Drive Command Format
                  </label>
                  <select
                    value={settings.ble.commandFormat}
                    onChange={(e) => {
                      onHaptic('tick');
                      onUpdateSettings((prev) => ({
                        ...prev,
                        ble: {
                          ...prev.ble,
                          commandFormat: e.target.value as ControllerSettings['ble']['commandFormat'],
                        },
                      }));
                    }}
                    className="w-full h-10 px-3 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] font-mono text-xs text-[var(--ink-primary)]"
                  >
                    <option value="mcore_v15">Makeblock mCore v1.5 Stock (FF 55 Binary)</option>
                    <option value="mcore">Makeblock mCore Sketch (D left right -255..255)</option>
                    <option value="vector_kv">Proportional Vector (M:throttle,steer)</option>
                    <option value="json">JSON Vector</option>
                    <option value="char">Classic Single Char (F/B/L/R/S)</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-medium text-[var(--ink-secondary)]">
                  BLE GATT Service Profile
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(Object.keys(BLE_PROFILES) as BleProfileId[]).map((pid) => {
                    const p = BLE_PROFILES[pid];
                    const active = settings.ble.profile === pid;
                    return (
                      <button
                        key={pid}
                        type="button"
                        onClick={() => selectProfile(pid)}
                        className={[
                          'min-h-[50px] text-left p-2.5 rounded border transition-colors',
                          active
                            ? 'bg-[var(--bg-control)] border-[var(--accent)]'
                            : 'bg-[var(--bg-inset)] border-[var(--border-subtle)]',
                        ].join(' ')}
                      >
                        <div className="text-xs font-semibold text-[var(--ink-primary)]">{p.name}</div>
                        <div className="font-mono text-[10px] text-[var(--ink-muted)] truncate mt-0.5">
                          {p.subtitle}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-mono text-[11px] text-[var(--ink-muted)] mb-1">
                    RX Notify UUID
                  </label>
                  <input
                    type="text"
                    value={settings.ble.rxCharUuid}
                    onChange={(e) =>
                      onUpdateSettings((prev) => ({
                        ...prev,
                        ble: { ...prev.ble, profile: 'custom', rxCharUuid: e.target.value },
                      }))
                    }
                    className="w-full h-9 px-2.5 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] font-mono text-xs text-[var(--ink-primary)]"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[11px] text-[var(--ink-muted)] mb-1">
                    TX Write UUID
                  </label>
                  <input
                    type="text"
                    value={settings.ble.txCharUuid}
                    onChange={(e) =>
                      onUpdateSettings((prev) => ({
                        ...prev,
                        ble: { ...prev.ble, profile: 'custom', txCharUuid: e.target.value },
                      }))
                    }
                    className="w-full h-9 px-2.5 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] font-mono text-xs text-[var(--ink-primary)]"
                  />
                </div>
              </div>

              {isConnected && discoveredChars.length > 0 && (
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  <div className="text-xs font-medium text-[var(--ink-secondary)]">
                    Discovered BLE Characteristics
                  </div>
                  {discoveredChars.map((ch) => {
                    const isRx = activeRxUuid === ch.uuid;
                    const isTx = activeTxUuid === ch.uuid;
                    return (
                      <div
                        key={`${ch.serviceUuid}-${ch.uuid}`}
                        className="p-2 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] flex items-center justify-between gap-2"
                      >
                        <span className="font-mono text-[11px] text-[var(--ink-primary)] truncate">
                          {ch.uuid}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          {(ch.properties.notify || ch.properties.indicate) && (
                            <button
                              type="button"
                              onClick={() => void onBindCharacteristic('rx', ch.uuid)}
                              className={[
                                'min-h-[28px] px-2 rounded font-mono text-[10px]',
                                isRx
                                  ? 'bg-[var(--accent)] text-[var(--accent-ink)] font-semibold'
                                  : 'bg-[var(--bg-control)] text-[var(--ink-secondary)]',
                              ].join(' ')}
                            >
                              {isRx ? 'RX' : 'Set RX'}
                            </button>
                          )}
                          {(ch.properties.write || ch.properties.writeWithoutResponse) && (
                            <button
                              type="button"
                              onClick={() => void onBindCharacteristic('tx', ch.uuid)}
                              className={[
                                'min-h-[28px] px-2 rounded font-mono text-[10px]',
                                isTx
                                  ? 'bg-[var(--accent)] text-[var(--accent-ink)] font-semibold'
                                  : 'bg-[var(--bg-control)] text-[var(--ink-secondary)]',
                              ].join(' ')}
                            >
                              {isTx ? 'TX' : 'Set TX'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {tab === 'hardware' && (
            <div className="space-y-4">
              {/* Joy-Con Mapping */}
              <div className="p-3 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-medium text-[var(--ink-primary)]">
                    Joy-Con Stick Mapping
                  </div>
                  <div className="text-[11px] text-[var(--ink-muted)]">
                    Arcade (L=Throttle, R=Steer) or Tank (L=M1, R=M2)
                  </div>
                </div>
                <div className="flex gap-1">
                  {(['arcade', 'tank'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => {
                        onHaptic('tap');
                        onUpdateSettings((p) => ({ ...p, joyConStyle: st }));
                      }}
                      className={[
                        'min-h-[34px] px-3 rounded font-mono text-xs capitalize',
                        settings.joyConStyle === st
                          ? 'bg-[var(--accent)] text-[var(--accent-ink)] font-semibold'
                          : 'bg-[var(--bg-control)] text-[var(--ink-secondary)]',
                      ].join(' ')}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              {/* Units */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="p-2.5 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)]">
                  <div className="text-[11px] text-[var(--ink-muted)] mb-1.5">Temperature</div>
                  <div className="grid grid-cols-2 gap-1">
                    {(['C', 'F'] as const).map((u) => (
                      <button
                        key={u}
                        type="button"
                        onClick={() => {
                          onHaptic('tick');
                          onUpdateSettings((p) => ({ ...p, units: { ...p.units, temp: u } }));
                        }}
                        className={[
                          'min-h-[34px] rounded font-mono text-xs',
                          settings.units.temp === u
                            ? 'bg-[var(--accent)] text-[var(--accent-ink)] font-semibold'
                            : 'bg-[var(--bg-control)] text-[var(--ink-secondary)]',
                        ].join(' ')}
                      >
                        °{u}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-2.5 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)]">
                  <div className="text-[11px] text-[var(--ink-muted)] mb-1.5">Distance</div>
                  <div className="grid grid-cols-2 gap-1">
                    {(['cm', 'm'] as const).map((u) => (
                      <button
                        key={u}
                        type="button"
                        onClick={() => {
                          onHaptic('tick');
                          onUpdateSettings((p) => ({ ...p, units: { ...p.units, distance: u } }));
                        }}
                        className={[
                          'min-h-[34px] rounded font-mono text-xs',
                          settings.units.distance === u
                            ? 'bg-[var(--accent)] text-[var(--accent-ink)] font-semibold'
                            : 'bg-[var(--bg-control)] text-[var(--ink-secondary)]',
                        ].join(' ')}
                      >
                        {u}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-2.5 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)]">
                  <div className="text-[11px] text-[var(--ink-muted)] mb-1.5">Speed</div>
                  <div className="grid grid-cols-2 gap-1">
                    {(['kmh', 'ms'] as const).map((u) => (
                      <button
                        key={u}
                        type="button"
                        onClick={() => {
                          onHaptic('tick');
                          onUpdateSettings((p) => ({ ...p, units: { ...p.units, speed: u } }));
                        }}
                        className={[
                          'min-h-[34px] rounded font-mono text-xs',
                          settings.units.speed === u
                            ? 'bg-[var(--accent)] text-[var(--accent-ink)] font-semibold'
                            : 'bg-[var(--bg-control)] text-[var(--ink-secondary)]',
                        ].join(' ')}
                      >
                        {u === 'kmh' ? 'km/h' : 'm/s'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Haptics & Return Behavior */}
              <div className="space-y-2">
                {(
                  [
                    {
                      key: 'hapticsEnabled',
                      title: 'Vibration Haptic Feedback',
                      desc: 'Triggers tactile vibration pulses on Joy-Con sticks, buttons, and E-Stop.',
                    },
                    {
                      key: 'audioClickEnabled',
                      title: 'Mechanical Switch Click Audio',
                      desc: 'Synthesized crisp hardware switch click (great on iPadOS).',
                    },
                    {
                      key: 'springReturnThrottle',
                      title: 'Auto-Center Throttle on Release',
                      desc: 'Returns throttle slider to 0% when thumb lifts.',
                    },
                    {
                      key: 'springReturnSteering',
                      title: 'Auto-Center Steering on Release',
                      desc: 'Returns steering slider to 0° when thumb lifts.',
                    },
                    {
                      key: 'invertThrottle',
                      title: 'Reverse Forward / Back',
                      desc: 'Flips forward and backward drive direction if motors run opposite.',
                    },
                  ] as const
                ).map((item) => {
                  const enabled = settings[item.key];
                  return (
                    <div
                      key={item.key}
                      className="p-3 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="text-xs font-medium text-[var(--ink-primary)]">{item.title}</div>
                        <div className="text-[11px] text-[var(--ink-muted)]">{item.desc}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onHaptic('tap');
                          onUpdateSettings((prev) => ({
                            ...prev,
                            [item.key]: !prev[item.key],
                          }));
                        }}
                        className={[
                          'min-h-[36px] min-w-[60px] px-3 rounded font-mono text-xs font-medium',
                          enabled
                            ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                            : 'bg-[var(--bg-control)] text-[var(--ink-muted)] border border-[var(--border-subtle)]',
                        ].join(' ')}
                      >
                        {enabled ? 'ON' : 'OFF'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'console' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                  Live RX / TX stream (real mCore & BLE packets)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onHaptic('tick');
                    onClearLogs();
                  }}
                  className="min-h-[32px] px-2.5 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-primary)] flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Clear</span>
                </button>
              </div>

              <div className="h-52 overflow-y-auto rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-2.5 font-mono text-[11px] space-y-1">
                {logs.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-[var(--ink-muted)]">
                    No packets logged yet.
                  </div>
                ) : (
                  logs.map((entry) => (
                    <div key={entry.id} className="flex items-start gap-2">
                      <span className="text-[var(--ink-muted)] shrink-0">
                        {new Date(entry.timestamp).toLocaleTimeString([], {
                          hour12: false,
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </span>
                      <span className="uppercase shrink-0 w-6 text-[var(--accent)]">
                        {entry.direction}
                      </span>
                      <span className="text-[var(--ink-primary)] break-all">{entry.text}</span>
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleSendTest} className="flex items-center gap-2">
                <input
                  type="text"
                  value={rawInput}
                  onChange={(e) => setRawInput(e.target.value)}
                  placeholder={
                    isConnected
                      ? 'Send mCore command (e.g. Q, B, M 1, D 120 120)'
                      : 'Connect robot to send raw commands'
                  }
                  disabled={!isConnected}
                  className="flex-1 h-10 px-3 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] font-mono text-xs text-[var(--ink-primary)] disabled:opacity-40"
                />
                <button
                  type="submit"
                  disabled={!isConnected || !rawInput.trim()}
                  className="h-10 px-4 rounded bg-[var(--accent)] text-[var(--accent-ink)] font-mono text-xs font-semibold flex items-center gap-1.5 disabled:opacity-35"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send</span>
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
