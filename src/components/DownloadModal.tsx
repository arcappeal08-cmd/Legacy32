import React, { useState } from 'react';
import {
  Check,
  Cpu,
  Download,
  ExternalLink,
  FileSpreadsheet,
  RefreshCw,
  Sliders,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import { useOfflineState } from '../hooks/useOfflineState';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { MCORE_ARDUINO_INO } from '../services/mcoreSketch';
import { ControllerSettings, TelemetryRow } from '../types/controller';
import { HapticPattern } from '../utils/haptics';

interface DownloadModalProps {
  open: boolean;
  settings: ControllerSettings;
  telemetryRows: TelemetryRow[];
  onClose: () => void;
  onHaptic: (kind: HapticPattern) => void;
}

function triggerBlobDownload(filename: string, content: BlobPart, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function formatTelemetryCsv(rows: TelemetryRow[]): string {
  const header = [
    'timestamp_iso',
    'distance_cm',
    'temperature_c',
    'humidity_pct',
    'light_pct',
    'motor_l_pwm',
    'motor_r_pwm',
    'auto_mode',
    'speed',
    'battery_pct',
    'voltage_v',
  ].join(',');

  const body = rows.map((r) =>
    [
      r.timestamp,
      r.distanceCm ?? '',
      r.temperatureC ?? '',
      r.humidityPct ?? '',
      r.lightPct ?? '',
      r.motorL ?? '',
      r.motorR ?? '',
      r.autoMode === null ? '' : r.autoMode ? 1 : 0,
      r.speed ?? '',
      r.batteryPct ?? '',
      r.voltageV ?? '',
    ].join(','),
  );

  return [header, ...body].join('\n');
}

export const DownloadModal: React.FC<DownloadModalProps> = ({
  open,
  settings,
  telemetryRows,
  onClose,
  onHaptic,
}) => {
  const { isInstallable, isInstalled, isIOS, isEmbedded, install } = usePWAInstall();
  const { isOnline, offlineReady, needRefresh, applyUpdate } = useOfflineState();
  const [downloadedKey, setDownloadedKey] = useState<string | null>(null);
  const [showInstallGuide, setShowInstallGuide] = useState(false);

  if (!open) return null;

  const markSuccess = (key: string) => {
    setDownloadedKey(key);
    window.setTimeout(() => {
      setDownloadedKey((curr) => (curr === key ? null : curr));
    }, 1800);
  };

  const handleInstallApp = async () => {
    onHaptic('heavy');
    if (isInstallable) {
      const ok = await install();
      if (ok) markSuccess('app');
      return;
    }
    setShowInstallGuide((prev) => !prev);
  };

  const handleDownloadSketch = () => {
    onHaptic('detent');
    triggerBlobDownload('mcore_web_controller.ino', MCORE_ARDUINO_INO, 'text/plain;charset=utf-8');
    markSuccess('sketch');
  };

  const handleDownloadTelemetryCsv = () => {
    if (telemetryRows.length === 0) return;
    onHaptic('detent');
    const csv = formatTelemetryCsv(telemetryRows);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    triggerBlobDownload(`mosaico-telemetry-${stamp}.csv`, csv, 'text/csv;charset=utf-8');
    markSuccess('csv');
  };

  const handleDownloadConfig = () => {
    onHaptic('detent');
    const json = JSON.stringify(settings, null, 2);
    triggerBlobDownload('mosaico-config.json', json, 'application/json;charset=utf-8');
    markSuccess('config');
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
          <div>
            <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
              Install App & Exports
            </h2>
            <p className="font-mono text-[11px] text-[var(--ink-muted)]">
              Direct Standalone App Install · Arduino Firmware · Telemetry & Layout
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              onHaptic('tap');
              onClose();
            }}
            aria-label="Close install and exports"
            className="min-h-[38px] min-w-[38px] rounded flex items-center justify-center bg-[var(--bg-control)] border border-[var(--border-subtle)] text-[var(--ink-primary)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {/* 1. Install Direct as Native Standalone App (PWA — no ZIP) */}
          <div className="p-3 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] space-y-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0 text-[var(--accent)]">
                  <Smartphone className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--ink-primary)]">
                    Mosaico Standalone App
                  </div>
                  <div className="font-mono text-[10px] text-[var(--ink-muted)] mt-0.5">
                    {isInstalled
                      ? 'Already running as an installed standalone app.'
                      : 'Install directly onto desktop, tablet, or phone with offline support.'}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 mt-1.5 font-mono text-[10px]">
                    <span
                      className={[
                        'inline-flex items-center gap-1 px-1.5 py-0.5 rounded border',
                        offlineReady
                          ? 'bg-[var(--bg-control)] border-[var(--accent)]/60 text-[var(--accent)]'
                          : 'bg-[var(--bg-control)] border-[var(--border-subtle)] text-[var(--ink-muted)]',
                      ].join(' ')}
                    >
                      <Check className="w-2.5 h-2.5" />
                      <span>
                        {offlineReady ? 'Offline Cache Ready' : 'Caching App Shell...'}
                      </span>
                    </span>
                    {!isOnline && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-amber-500/50 bg-amber-500/10 text-amber-400">
                        <WifiOff className="w-2.5 h-2.5" />
                        <span>Offline Mode Active</span>
                      </span>
                    )}
                    {needRefresh && (
                      <button
                        type="button"
                        onClick={() => void applyUpdate()}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)] font-semibold"
                      >
                        <RefreshCw className="w-2.5 h-2.5" />
                        <span>Update Cache</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
              {!isInstalled && (
                <button
                  type="button"
                  onClick={() => void handleInstallApp()}
                  className="min-h-[36px] px-3 rounded bg-[var(--accent)] text-[var(--accent-ink)] font-mono text-xs font-semibold flex items-center gap-1.5 shrink-0"
                >
                  {downloadedKey === 'app' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {downloadedKey === 'app'
                      ? 'Installed'
                      : isInstallable
                        ? 'Install App'
                        : 'Get App'}
                  </span>
                </button>
              )}
            </div>

            <div className="px-2.5 py-1.5 rounded bg-[var(--bg-panel)] border border-[var(--border-subtle)] font-mono text-[10px] text-[var(--ink-muted)]">
              Works 100% offline: Web Bluetooth, USB Serial, Cruise, Path Macros, RGB/Tone, Scope, CSV/JSON Export &amp; .hex USB Flashing.
            </div>

            {!isInstalled && (showInstallGuide || !isInstallable) && (
              <div className="px-2.5 py-2 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono text-[10px] text-[var(--ink-secondary)] space-y-1.5">
                {isIOS ? (
                  <p>
                    On iPhone / iPad Safari: tap <strong>Share</strong> then{' '}
                    <strong>Add to Home Screen</strong> to install Mosaico as an app.
                  </p>
                ) : isEmbedded ? (
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span>
                      Open in its own browser tab to trigger the one-click desktop/mobile{' '}
                      <strong>Install Mosaico</strong> prompt.
                    </span>
                    <a
                      href={window.location.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => onHaptic('tap')}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[var(--bg-control)] border border-[var(--border-strong)] text-[var(--ink-primary)]"
                    >
                      <span>Open App Tab</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                ) : (
                  <p>
                    Use your browser address bar <strong>Install</strong> icon (or menu →{' '}
                    <strong>Install Mosaico</strong>) to add it directly as a native app.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* 2. Makeblock mCore Arduino Firmware */}
          <div className="p-3 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] flex items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0 text-[var(--ink-primary)]">
                <Cpu className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--ink-primary)]">
                  Makeblock mCore Firmware (.ino)
                </div>
                <div className="font-mono text-[10px] text-[var(--ink-muted)] mt-0.5">
                  Arduino Uno · 115200 baud · DHT11, Ultrasonic, 7-Seg, LDR &amp; 4×AA VBAT
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleDownloadSketch}
              className="min-h-[36px] px-3 rounded bg-[var(--bg-control)] border border-[var(--border-strong)] font-mono text-xs font-semibold text-[var(--ink-primary)] flex items-center gap-1.5 shrink-0"
            >
              {downloadedKey === 'sketch' ? (
                <Check className="w-3.5 h-3.5 text-[var(--accent)]" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>{downloadedKey === 'sketch' ? 'Saved' : '.INO'}</span>
            </button>
          </div>

          {/* 3. Real Telemetry CSV Log */}
          <div className="p-3 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] flex items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0 text-[var(--ink-primary)]">
                <FileSpreadsheet className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--ink-primary)]">
                  Live Telemetry Log (.csv)
                </div>
                <div className="font-mono text-[10px] text-[var(--ink-muted)] mt-0.5 tabular-nums">
                  {telemetryRows.length === 0
                    ? '0 real packets recorded — connect robot to capture'
                    : `${telemetryRows.length} real sensor packets ready for export`}
                </div>
              </div>
            </div>
            <button
              type="button"
              disabled={telemetryRows.length === 0}
              onClick={handleDownloadTelemetryCsv}
              className="min-h-[36px] px-3 rounded bg-[var(--bg-control)] border border-[var(--border-strong)] font-mono text-xs font-semibold text-[var(--ink-primary)] flex items-center gap-1.5 shrink-0 disabled:opacity-40"
            >
              {downloadedKey === 'csv' ? (
                <Check className="w-3.5 h-3.5 text-[var(--accent)]" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>{downloadedKey === 'csv' ? 'Saved' : '.CSV'}</span>
            </button>
          </div>

          {/* 4. Controller Layout & Theme Config JSON */}
          <div className="p-3 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] flex items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0 text-[var(--ink-primary)]">
                <Sliders className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--ink-primary)]">
                  Controller Config & Layout (.json)
                </div>
                <div className="font-mono text-[10px] text-[var(--ink-muted)] mt-0.5">
                  Saves active theme, gauge layout, GATT UUIDs, and mCore tuning
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleDownloadConfig}
              className="min-h-[36px] px-3 rounded bg-[var(--bg-control)] border border-[var(--border-strong)] font-mono text-xs font-semibold text-[var(--ink-primary)] flex items-center gap-1.5 shrink-0"
            >
              {downloadedKey === 'config' ? (
                <Check className="w-3.5 h-3.5 text-[var(--accent)]" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>{downloadedKey === 'config' ? 'Saved' : '.JSON'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
