import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Code2,
  Copy,
  Download,
  FileCode2,
  FolderOpen,
  Play,
  RotateCcw,
  Send,
  Terminal,
  Upload,
  Usb,
  X,
} from 'lucide-react';
import {
  MCORE_ARDUINO_INO,
  patchSketchDefine,
  readSketchDefine,
  SKETCH_PRESETS,
  SketchPreset,
} from '../services/mcoreSketch';
import { flashHexViaWebSerial, parseIntelHex } from '../services/stk500Uploader';
import { BleLogEntry, TransportMode } from '../types/controller';
import { HapticPattern } from '../utils/haptics';

interface ArduinoIdeModalProps {
  open: boolean;
  isConnected: boolean;
  activeTransport: TransportMode | null;
  serialSupported: boolean;
  logs: BleLogEntry[];
  onClose: () => void;
  onConnectSerial: () => Promise<boolean>;
  onDisconnect: () => void;
  onSendRawText: (text: string) => Promise<void>;
  onClearLogs: () => void;
  onHaptic: (kind: HapticPattern) => void;
}

const IDE_STORAGE_KEY = 'mosaico_ard_ide_code_v1';
const HEX_STORAGE_KEY = 'mosaico_ard_ide_hex_v1';

function loadSavedHex(): { name: string; content: string; bytes: number } | null {
  try {
    const raw = localStorage.getItem(HEX_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { name?: string; content?: string; bytes?: number };
    if (typeof parsed.name === 'string' && typeof parsed.content === 'string' && typeof parsed.bytes === 'number') {
      return { name: parsed.name, content: parsed.content, bytes: parsed.bytes };
    }
    return null;
  } catch {
    return null;
  }
}

function triggerDownload(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export const ArduinoIdeModal: React.FC<ArduinoIdeModalProps> = ({
  open,
  isConnected,
  activeTransport,
  serialSupported,
  logs,
  onClose,
  onConnectSerial,
  onDisconnect,
  onSendRawText,
  onClearLogs,
  onHaptic,
}) => {
  const [presetId, setPresetId] = useState<SketchPreset['id']>('mcore_full');
  const [code, setCode] = useState<string>(() => {
    try {
      return localStorage.getItem(IDE_STORAGE_KEY) || MCORE_ARDUINO_INO;
    } catch {
      return MCORE_ARDUINO_INO;
    }
  });
  const [filename, setFilename] = useState('mosaico_mcore_rover.ino');
  const [hexImage, setHexImage] = useState<{ name: string; content: string; bytes: number } | null>(
    loadSavedHex,
  );
  const [cliAvailable, setCliAvailable] = useState<boolean | null>(null);
  const [verifyFlash, setVerifyFlash] = useState(true);
  const [isCompiling, setIsCompiling] = useState(false);
  const [isFlashing, setIsFlashing] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [progressPhase, setProgressPhase] = useState('');
  const [consoleTab, setConsoleTab] = useState<'output' | 'serial'>('output');
  const [ideLogs, setIdeLogs] = useState<string[]>([
    '[IDE] Loaded Mosaico mCore Rover sketch (115200 baud · Arduino Uno / ATmega328P).',
  ]);
  const [serialInput, setSerialInput] = useState('');
  const [copied, setCopied] = useState(false);
  const [cursorLine, setCursorLine] = useState(1);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const hexInputRef = useRef<HTMLInputElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const outputScrollRef = useRef<HTMLDivElement>(null);

  const appendIdeLog = (line: string) => {
    const stamp = new Date().toLocaleTimeString([], {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    setIdeLogs((prev) => [...prev.slice(-150), `[${stamp}] ${line}`]);
  };

  useEffect(() => {
    try {
      localStorage.setItem(IDE_STORAGE_KEY, code);
    } catch {
      // Ignore quota errors
    }
  }, [code]);

  useEffect(() => {
    try {
      if (hexImage && hexImage.content.length <= 220_000) {
        localStorage.setItem(HEX_STORAGE_KEY, JSON.stringify(hexImage));
      } else if (!hexImage) {
        localStorage.removeItem(HEX_STORAGE_KEY);
      }
    } catch {
      // Ignore quota errors
    }
  }, [hexImage]);

  useEffect(() => {
    if (!open || cliAvailable !== null) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setCliAvailable(false);
      appendIdeLog(
        'Offline Mode: .ino editor, macro toggles, .ino export, and Web Serial .hex USB flashing work offline.',
      );
      return;
    }
    fetch('/api/arduino/capabilities')
      .then((r) => r.json())
      .then((d: { cliAvailable?: boolean; version?: string | null }) => {
        setCliAvailable(Boolean(d.cliAvailable));
        if (d.cliAvailable) {
          appendIdeLog(`Compiler ready: ${d.version ?? 'arduino-cli'}`);
        } else {
          appendIdeLog(
            'Web IDE ready: edit & export .ino, or load a compiled .hex binary to flash directly to mCore over USB (STK500v1).',
          );
        }
      })
      .catch(() => {
        setCliAvailable(false);
      });
  }, [open, cliAvailable]);

  useEffect(() => {
    if (outputScrollRef.current) {
      outputScrollRef.current.scrollTop = outputScrollRef.current.scrollHeight;
    }
  }, [ideLogs, logs, consoleTab]);

  const lines = useMemo(() => code.split('\n'), [code]);

  const invertM1 = readSketchDefine(code, 'INVERT_M1');
  const invertM2 = readSketchDefine(code, 'INVERT_M2');
  const swapMotors = readSketchDefine(code, 'SWAP_MOTORS');
  const useRgbLed = readSketchDefine(code, 'USE_RGB_LED');
  const use7Seg = readSketchDefine(code, 'USE_7SEG');

  if (!open) return null;

  const handleToggleMacro = (macro: string, currentVal: string | null) => {
    if (currentVal === null) return;
    onHaptic('tick');
    const nextVal = currentVal === '1' ? '0' : '1';
    setCode((prev) => patchSketchDefine(prev, macro, nextVal));
    appendIdeLog(`Updated #define ${macro} -> ${nextVal}`);
  };

  const handleSelectPreset = (id: SketchPreset['id']) => {
    const preset = SKETCH_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    onHaptic('detent');
    setPresetId(id);
    setCode(preset.code);
    setFilename(preset.filename);
    setHexImage(null);
    appendIdeLog(`Switched sketch to ${preset.name} (${preset.filename}).`);
  };

  const handleCopy = async () => {
    onHaptic('tap');
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      appendIdeLog(`Copied ${lines.length} lines to clipboard.`);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      appendIdeLog('Clipboard copy blocked; use Export .ino instead.');
    }
  };

  const handleFileLoad = async (file: File) => {
    const text = await file.text();
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.hex')) {
      try {
        const parsed = parseIntelHex(text);
        setHexImage({ name: file.name, content: text, bytes: parsed.byteCount });
        setConsoleTab('output');
        appendIdeLog(
          `Loaded HEX image "${file.name}" (${parsed.byteCount} bytes, ${parsed.pageCount} pages). Click Flash USB to upload.`,
        );
        onHaptic('detent');
      } catch (err) {
        onHaptic('error');
        appendIdeLog(`Invalid HEX file: ${err instanceof Error ? err.message : String(err)}`);
      }
      return;
    }

    setCode(text);
    setFilename(file.name);
    setHexImage(null);
    appendIdeLog(`Loaded sketch "${file.name}" (${text.split('\n').length} lines).`);
    onHaptic('detent');
  };

  const handleCompile = async (): Promise<{ name: string; content: string; bytes: number } | null> => {
    if (isCompiling || isFlashing) return null;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      onHaptic('error');
      setConsoleTab('output');
      appendIdeLog(
        'Offline Mode: remote arduino-cli compile requires internet. Load a local .hex file or export .ino for desktop Arduino IDE, then flash via USB completely offline.',
      );
      return null;
    }
    onHaptic('tap');
    setConsoleTab('output');
    setIsCompiling(true);
    appendIdeLog(`Compiling ${filename} for Arduino Uno / mCore (arduino:avr:uno)...`);

    try {
      const resp = await fetch('/api/arduino/compile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, fqbn: 'arduino:avr:uno' }),
      });
      const data = (await resp.json()) as {
        cliAvailable?: boolean;
        hex?: string;
        hexFilename?: string;
        logs?: string;
        error?: string;
      };

      if (data.cliAvailable === false) {
        setCliAvailable(false);
        appendIdeLog(
          'Host compiler (arduino-cli) is unavailable in cloud preview. Export .ino -> compile in Arduino IDE (Sketch > Export Compiled Binary) -> click "Load .hex" to flash via USB.',
        );
        onHaptic('error');
        return null;
      }

      if (data.logs) {
        for (const l of data.logs.split('\n').filter(Boolean).slice(-20)) {
          appendIdeLog(l);
        }
      }

      if (!resp.ok || !data.hex) {
        appendIdeLog(`Compile error: ${data.error || `HTTP ${resp.status}`}`);
        onHaptic('error');
        return null;
      }

      const parsed = parseIntelHex(data.hex);
      const compiled = {
        name: data.hexFilename || `${filename}.hex`,
        content: data.hex,
        bytes: parsed.byteCount,
      };
      setHexImage(compiled);
      appendIdeLog(`Build succeeded: ${compiled.bytes} bytes ready for upload.`);
      onHaptic('detent');
      return compiled;
    } catch (err) {
      appendIdeLog(`Compile failed: ${err instanceof Error ? err.message : String(err)}`);
      onHaptic('error');
      return null;
    } finally {
      setIsCompiling(false);
    }
  };

  const handleFlash = async (overrideHex?: { name: string; content: string; bytes: number }) => {
    if (isFlashing || isCompiling) return;
    setConsoleTab('output');

    if (!serialSupported) {
      onHaptic('error');
      appendIdeLog('Web Serial API unavailable. Open Mosaico in Chrome or Edge over HTTPS.');
      return;
    }

    let targetHex = overrideHex ?? hexImage;
    if (!targetHex) {
      if (cliAvailable) {
        targetHex = await handleCompile();
      }
      if (!targetHex) {
        onHaptic('tap');
        appendIdeLog('Select a compiled .hex binary (from Arduino IDE: Sketch > Export Compiled Binary) to flash.');
        hexInputRef.current?.click();
        return;
      }
    }

    if (isConnected && activeTransport === 'serial') {
      appendIdeLog('Closing active Serial telemetry link so bootloader can access the USB port...');
      onDisconnect();
      await new Promise((r) => window.setTimeout(r, 250));
    }

    onHaptic('heavy');
    setIsFlashing(true);
    setProgressPct(2);
    setProgressPhase('Preparing STK500v1 upload');

    try {
      const result = await flashHexViaWebSerial(targetHex.content, {
        baudRate: 115200,
        verify: verifyFlash,
        onProgress: (pct, phase) => {
          setProgressPct(pct);
          setProgressPhase(phase);
        },
        onLog: (line) => appendIdeLog(line),
      });
      onHaptic('connect');
      appendIdeLog(
        `Flashed ${result.bytesWritten} bytes (${result.pagesWritten} pages) to ${result.chipName} in ${(
          result.elapsedMs / 1000
        ).toFixed(2)}s.`,
      );
    } catch (err) {
      onHaptic('error');
      const msg = err instanceof Error ? err.message : String(err);
      appendIdeLog(`Upload failed: ${msg}`);
      setProgressPhase('Upload failed');
    } finally {
      setIsFlashing(false);
    }
  };

  const handleSerialSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const cmd = serialInput.trim();
    if (!cmd || !isConnected) return;
    onHaptic('tap');
    await onSendRawText(`${cmd}\n`);
    setSerialInput('');
  };

  const updateCursorLine = (el: HTMLTextAreaElement) => {
    const pos = el.selectionStart ?? 0;
    const lineNum = el.value.slice(0, pos).split('\n').length;
    setCursorLine(lineNum);
  };

  return (
    <div
      className="modal-backdrop-in fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={() => {
        if (isFlashing) return;
        onHaptic('tick');
        onClose();
      }}
    >
      <div
        className="modal-panel-in w-full max-w-5xl h-[94dvh] sm:h-[92dvh] flex flex-col rounded-t-2xl sm:rounded-md bg-[var(--bg-panel)] border-t sm:border border-[var(--border-strong)] shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)]"
        onClick={(e) => e.stopPropagation()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const f = e.dataTransfer.files?.[0];
          if (f) void handleFileLoad(f);
        }}
      >
        {/* Top IDE Header */}
        <div className="shrink-0 px-3 sm:px-4 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-header)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--accent)] shrink-0">
              <Code2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-[var(--ink-primary)] truncate">
                  Mosaico Arduino IDE & USB Uploader
                </h2>
                <span className="hidden md:inline font-mono text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] text-[var(--ink-secondary)] whitespace-nowrap">
                  Arduino Uno · mCore ATmega328P · 115200
                </span>
              </div>
              <p className="font-mono text-[10px] text-[var(--ink-muted)] truncate">
                {filename} · {lines.length} lines · Unplug BLE/2.4G module from pins 0/1 before USB flash
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isFlashing}
            onClick={() => {
              onHaptic('tap');
              onClose();
            }}
            aria-label="Close Arduino IDE"
            className="min-h-[36px] min-w-[36px] rounded flex items-center justify-center bg-[var(--bg-control)] border border-[var(--border-subtle)] text-[var(--ink-primary)] disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* IDE Action Toolbar */}
        <div className="shrink-0 px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-panel)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <select
              value={presetId}
              onChange={(e) => handleSelectPreset(e.target.value as SketchPreset['id'])}
              aria-label="Select Arduino sketch preset"
              className="h-8 px-2.5 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-primary)]"
            >
              {SKETCH_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => void handleCopy()}
              className="h-8 px-2.5 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-primary)] flex items-center gap-1.5"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[var(--accent)]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onHaptic('tap');
                triggerDownload(filename.endsWith('.ino') ? filename : `${filename}.ino`, code);
                appendIdeLog(`Exported ${filename}.`);
              }}
              className="h-8 px-2.5 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-primary)] flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export .ino</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onHaptic('tick');
                fileInputRef.current?.click();
              }}
              className="h-8 px-2.5 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-secondary)] flex items-center gap-1.5"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Open .ino/.hex</span>
            </button>

            <button
              type="button"
              onClick={() => handleSelectPreset(presetId)}
              title="Reset editor to built-in sketch"
              className="h-8 px-2 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-muted)] flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Reset</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={isCompiling || isFlashing}
              onClick={() => void handleCompile()}
              className="h-8 px-2.5 rounded bg-[var(--bg-control)] border border-[var(--border-strong)] font-mono text-[11px] font-medium text-[var(--ink-primary)] flex items-center gap-1.5 disabled:opacity-40"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{isCompiling ? 'Compiling...' : 'Verify'}</span>
            </button>

            <button
              type="button"
              disabled={isFlashing}
              onClick={() => {
                onHaptic('tick');
                hexInputRef.current?.click();
              }}
              className="h-8 px-2.5 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-primary)] flex items-center gap-1.5 disabled:opacity-40"
            >
              <FileCode2 className="w-3.5 h-3.5" />
              <span>{hexImage ? `HEX: ${hexImage.bytes}B` : 'Load .hex'}</span>
            </button>

            <button
              type="button"
              disabled={isFlashing || isCompiling || !serialSupported}
              onClick={() => void handleFlash()}
              className="h-8 px-3 rounded bg-[var(--accent)] text-[var(--accent-ink)] font-mono text-[11px] font-semibold flex items-center gap-1.5 disabled:opacity-40"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{isFlashing ? `${progressPct}% Flashing...` : 'Flash USB'}</span>
            </button>
          </div>
        </div>

        {/* Live #define Hardware Config Strip */}
        <div className="shrink-0 px-3 py-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-inset)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-mono text-[10px] overflow-x-auto no-scrollbar max-w-full">
            <span className="text-[var(--ink-muted)] mr-1 shrink-0">Quick #define:</span>
            {[
              { macro: 'INVERT_M1', val: invertM1 },
              { macro: 'INVERT_M2', val: invertM2 },
              { macro: 'SWAP_MOTORS', val: swapMotors },
              { macro: 'USE_RGB_LED', val: useRgbLed },
              { macro: 'USE_7SEG', val: use7Seg },
            ].map(
              (item) =>
                item.val !== null && (
                  <button
                    key={item.macro}
                    type="button"
                    onClick={() => handleToggleMacro(item.macro, item.val)}
                    className={[
                      'px-2 py-0.5 rounded border transition-colors',
                      item.val === '1'
                        ? 'bg-[var(--bg-control)] border-[var(--accent)] text-[var(--ink-primary)]'
                        : 'bg-[var(--bg-panel)] border-[var(--border-subtle)] text-[var(--ink-muted)]',
                    ].join(' ')}
                  >
                    {item.macro}={item.val}
                  </button>
                ),
            )}
          </div>

          <label className="flex items-center gap-1.5 font-mono text-[10px] text-[var(--ink-secondary)] cursor-pointer">
            <input
              type="checkbox"
              checked={verifyFlash}
              onChange={(e) => setVerifyFlash(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            <span>Verify flash after write</span>
          </label>
        </div>

        {/* Code Editor Surface */}
        <div className="flex-1 min-h-0 flex bg-[var(--bg-canvas)] overflow-hidden relative">
          <div
            ref={gutterRef}
            aria-hidden="true"
            className="w-11 shrink-0 py-3 pr-2 text-right font-mono text-[11px] leading-[1.45] text-[var(--ink-muted)] bg-[var(--bg-inset)] border-r border-[var(--border-subtle)] select-none overflow-hidden"
          >
            {lines.map((_, idx) => (
              <div
                key={idx}
                className={
                  cursorLine === idx + 1 ? 'text-[var(--accent)] font-semibold' : undefined
                }
              >
                {idx + 1}
              </div>
            ))}
          </div>

          <textarea
            ref={editorRef}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            onScroll={(e) => {
              if (gutterRef.current) {
                gutterRef.current.scrollTop = e.currentTarget.scrollTop;
              }
            }}
            onClick={(e) => updateCursorLine(e.currentTarget)}
            onKeyUp={(e) => updateCursorLine(e.currentTarget)}
            onKeyDown={(e) => {
              if (e.key === 'Tab') {
                e.preventDefault();
                const el = e.currentTarget;
                const start = el.selectionStart;
                const end = el.selectionEnd;
                const updated = `${code.slice(0, start)}  ${code.slice(end)}`;
                setCode(updated);
                window.requestAnimationFrame(() => {
                  el.selectionStart = el.selectionEnd = start + 2;
                });
              }
            }}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            aria-label="Arduino sketch code editor"
            className="flex-1 h-full p-3 bg-transparent text-[var(--ink-primary)] font-mono text-xs leading-[1.45] resize-none focus:outline-none overflow-auto whitespace-pre"
          />
        </div>

        {/* Upload Progress Bar when flashing */}
        {(isFlashing || progressPct > 0) && (
          <div className="shrink-0 px-3 py-1.5 border-t border-[var(--border-subtle)] bg-[var(--bg-header)] flex items-center gap-3">
            <div className="flex-1 h-2 rounded-xs bg-[var(--bg-inset)] border border-[var(--border-subtle)] overflow-hidden">
              <div
                style={{ width: `${progressPct}%`, backgroundColor: 'var(--accent)' }}
                className="h-full transition-all duration-150"
              />
            </div>
            <span className="font-mono text-[10px] text-[var(--ink-primary)] tabular-nums whitespace-nowrap">
              {progressPhase} ({progressPct}%)
            </span>
          </div>
        )}

        {/* Bottom Output & Serial Monitor Panel */}
        <div className="shrink-0 h-36 sm:h-44 border-t border-[var(--border-subtle)] bg-[var(--bg-panel)] flex flex-col">
          <div className="shrink-0 px-3 py-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-header)] flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onHaptic('tick');
                  setConsoleTab('output');
                }}
                className={[
                  'px-2.5 py-1 rounded font-mono text-[11px] border',
                  consoleTab === 'output'
                    ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)] font-semibold'
                    : 'bg-[var(--bg-control)] text-[var(--ink-secondary)] border-[var(--border-subtle)]',
                ].join(' ')}
              >
                Output & Uploader
              </button>
              <button
                type="button"
                onClick={() => {
                  onHaptic('tick');
                  setConsoleTab('serial');
                }}
                className={[
                  'px-2.5 py-1 rounded font-mono text-[11px] border flex items-center gap-1',
                  consoleTab === 'serial'
                    ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)] font-semibold'
                    : 'bg-[var(--bg-control)] text-[var(--ink-secondary)] border-[var(--border-subtle)]',
                ].join(' ')}
              >
                <Terminal className="w-3 h-3" />
                <span>Serial Monitor ({logs.length})</span>
              </button>
            </div>

            <div className="flex items-center gap-2 font-mono text-[10px] text-[var(--ink-muted)]">
              <span>Ln {cursorLine}</span>
              {consoleTab === 'serial' ? (
                <>
                  <button
                    type="button"
                    disabled={isFlashing}
                    onClick={() => {
                      onHaptic('tap');
                      if (isConnected) {
                        onDisconnect();
                      } else {
                        void onConnectSerial();
                      }
                    }}
                    className="px-2 py-0.5 rounded bg-[var(--bg-control)] border border-[var(--border-subtle)] text-[var(--ink-primary)] flex items-center gap-1"
                  >
                    <Usb className="w-3 h-3" />
                    <span>{isConnected ? 'Disconnect' : 'Connect USB 115200'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onHaptic('tick');
                      onClearLogs();
                    }}
                    className="px-2 py-0.5 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] text-[var(--ink-secondary)]"
                  >
                    Clear
                  </button>
                </>
              ) : (
                !serialSupported && (
                  <span className="text-[var(--alert)] flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" />
                    Web Serial requires Chrome/Edge
                  </span>
                )
              )}
            </div>
          </div>

          {consoleTab === 'output' ? (
            <div
              ref={outputScrollRef}
              className="flex-1 overflow-y-auto p-2.5 font-mono text-[11px] text-[var(--ink-secondary)] space-y-0.5 bg-[var(--bg-canvas)]"
            >
              {ideLogs.map((line, i) => (
                <div key={i} className="break-words">
                  {line}
                </div>
              ))}
            </div>
          ) : (
            <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-canvas)]">
              <div
                ref={outputScrollRef}
                className="flex-1 overflow-y-auto p-2 font-mono text-[11px] space-y-0.5"
              >
                {logs.length === 0 ? (
                  <div className="text-[var(--ink-muted)] p-2">
                    {isConnected
                      ? 'Listening at 115200 baud...'
                      : 'Click "Connect USB 115200" to open serial monitor.'}
                  </div>
                ) : (
                  logs.map((entry) => (
                    <div key={entry.id} className="flex items-start gap-2">
                      <span className="text-[var(--accent)] uppercase w-6 shrink-0">
                        {entry.direction}
                      </span>
                      <span className="text-[var(--ink-primary)] break-all">{entry.text}</span>
                    </div>
                  ))
                )}
              </div>
              <form
                onSubmit={handleSerialSend}
                className="shrink-0 p-1.5 border-t border-[var(--border-subtle)] bg-[var(--bg-panel)] flex items-center gap-1.5"
              >
                <input
                  type="text"
                  value={serialInput}
                  onChange={(e) => setSerialInput(e.target.value)}
                  disabled={!isConnected}
                  placeholder={
                    isConnected
                      ? 'Send command (Q, B, M 1, D 120 120, X)...'
                      : 'Connect USB Serial to send commands'
                  }
                  className="flex-1 h-8 px-2.5 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--ink-primary)] disabled:opacity-40"
                />
                <button
                  type="submit"
                  disabled={!isConnected || !serialInput.trim()}
                  className="h-8 px-3 rounded bg-[var(--accent)] text-[var(--accent-ink)] font-mono text-[11px] font-semibold flex items-center gap-1 disabled:opacity-40"
                >
                  <Send className="w-3 h-3" />
                  <span>Send</span>
                </button>
              </form>
            </div>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".ino,.cpp,.c,.h,.txt,.hex"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleFileLoad(f);
            e.target.value = '';
          }}
        />
        <input
          ref={hexInputRef}
          type="file"
          accept=".hex"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) {
              void handleFileLoad(f).then(() => {
                // Allow user to see HEX loaded and click Flash USB or trigger immediately
              });
            }
            e.target.value = '';
          }}
        />
      </div>
    </div>
  );
};
