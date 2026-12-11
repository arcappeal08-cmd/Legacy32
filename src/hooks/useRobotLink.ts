import { useCallback, useEffect, useRef, useState } from 'react';
import {
  formatDriveCommand,
  ParsedSensorPatch,
  parseStandardGattCharacteristic,
  parseTelemetryLine,
} from '../services/bleParser';
import {
  computeMCorePwms,
  encodeMCoreV15Drive,
  encodeMCoreV15ReadAnalog,
  encodeMCoreV15ReadHumiture,
  encodeMCoreV15ReadLight,
  encodeMCoreV15ReadUltrasonic,
  encodeMCoreV15ReadVersion,
  formatHexBytes,
  MCORE_EXT_PING,
  MCORE_EXT_VERSION,
  MCoreV15FrameParser,
} from '../services/makeblockV15';
import {
  BLE_PROFILES,
  BleLogEntry,
  BleProtocolConfig,
  DiscoveredCharacteristic,
  INITIAL_TELEMETRY,
  LinkConnectionState,
  MCoreConfig,
  SensorKey,
  TelemetryData,
  TelemetryRow,
  TransportMode,
} from '../types/controller';

const TELEMETRY_ROW_LIMIT = 2000;
const TELEMETRY_STORAGE_KEY = 'mosaico_telemetry_rows_v1';
const PERSISTED_ROW_LIMIT = 400;

function loadSavedTelemetryRows(): TelemetryRow[] {
  try {
    const raw = localStorage.getItem(TELEMETRY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TelemetryRow[]).slice(-PERSISTED_ROW_LIMIT) : [];
  } catch {
    return [];
  }
}

const HISTORY_LIMIT = 36;
const STANDARD_ENV_SERVICE = '0000181a-0000-1000-8000-00805f9b34fb';
const STANDARD_BATT_SERVICE = '0000180f-0000-1000-8000-00805f9b34fb';

export interface UseRobotLinkResult {
  bleSupported: boolean;
  serialSupported: boolean;
  isSecure: boolean;
  activeTransport: TransportMode | null;
  connectionState: LinkConnectionState;
  deviceName: string | null;
  errorMessage: string | null;
  telemetry: TelemetryData;
  telemetryRows: TelemetryRow[];
  discoveredChars: DiscoveredCharacteristic[];
  logs: BleLogEntry[];
  activeRxUuid: string | null;
  activeTxUuid: string | null;
  connect: (transport: TransportMode, baudRate?: number) => Promise<boolean>;
  disconnect: () => void;
  sendDrive: (a: number, b: number, lights: boolean, isDirectTank?: boolean) => void;
  sendRawText: (text: string) => Promise<void>;
  sendRawBytes: (bytes: Uint8Array, label?: string) => Promise<void>;
  sendMCorePing: () => void;
  bindCharacteristic: (role: 'rx' | 'tx', uuid: string) => Promise<void>;
  clearLogs: () => void;
  resetTelemetry: () => void;
}

export function useRobotLink(
  protocol: BleProtocolConfig,
  mcoreConfig: MCoreConfig,
  onConnectFeedback?: (ok: boolean) => void,
): UseRobotLinkResult {
  const bleSupported = typeof navigator !== 'undefined' && 'bluetooth' in navigator;
  const serialSupported = typeof navigator !== 'undefined' && 'serial' in navigator;
  const isSecure =
    typeof window !== 'undefined'
      ? window.isSecureContext || Boolean(window.electronAPI?.isElectron)
      : true;

  const [connectionState, setConnectionState] =
    useState<LinkConnectionState>('disconnected');
  const [activeTransport, setActiveTransport] = useState<TransportMode | null>(null);
  const [deviceName, setDeviceName] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<TelemetryData>(INITIAL_TELEMETRY);
  const [telemetryRows, setTelemetryRows] = useState<TelemetryRow[]>(loadSavedTelemetryRows);
  const [discoveredChars, setDiscoveredChars] = useState<DiscoveredCharacteristic[]>([]);
  const [logs, setLogs] = useState<BleLogEntry[]>([]);
  const [activeRxUuid, setActiveRxUuid] = useState<string | null>(null);
  const [activeTxUuid, setActiveTxUuid] = useState<string | null>(null);

  // BLE refs
  const deviceRef = useRef<BluetoothDevice | null>(null);
  const serverRef = useRef<BluetoothRemoteGATTServer | null>(null);
  const charMapRef = useRef<Map<string, BluetoothRemoteGATTCharacteristic>>(new Map());
  const txCharRef = useRef<BluetoothRemoteGATTCharacteristic | null>(null);
  const rxCharsRef = useRef<BluetoothRemoteGATTCharacteristic[]>([]);

  // Serial refs
  const serialPortRef = useRef<SerialPort | null>(null);
  const serialReaderRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);
  const serialWriterRef = useRef<WritableStreamDefaultWriter<Uint8Array> | null>(null);
  const serialKeepReadingRef = useRef<boolean>(false);

  // Shared parser & write queue refs
  const lineBufferRef = useRef<string>('');
  const v15ParserRef = useRef<MCoreV15FrameParser>(new MCoreV15FrameParser());
  const textDecoderRef = useRef<TextDecoder>(new TextDecoder('utf-8'));
  const latestDistanceRef = useRef<number | null>(null);
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve());
  const lastDrivePayloadRef = useRef<string>('');
  const targetDriveVectorRef = useRef<{ a: number; b: number; lights: boolean; isTank: boolean }>({
    a: 0,
    b: 0,
    lights: false,
    isTank: false,
  });
  const lastDriveVectorRef = useRef<{ a: number; b: number; lights: boolean; isTank: boolean }>({
    a: 0,
    b: 0,
    lights: false,
    isTank: false,
  });
  const lastDriveTimeRef = useRef<number>(0);
  const pingSentAtRef = useRef<number | null>(null);
  const logSeqRef = useRef<number>(1);
  const protocolRef = useRef<BleProtocolConfig>(protocol);
  protocolRef.current = protocol;
  const mcoreRef = useRef<MCoreConfig>(mcoreConfig);
  mcoreRef.current = mcoreConfig;

  useEffect(() => {
    v15ParserRef.current.setBatteryConfig(
      mcoreConfig.batteryPack,
      mcoreConfig.batteryDividerRatio,
    );
  }, [mcoreConfig.batteryPack, mcoreConfig.batteryDividerRatio]);

  useEffect(() => {
    if (telemetryRows.length === 0) return;
    const id = window.setTimeout(() => {
      try {
        localStorage.setItem(
          TELEMETRY_STORAGE_KEY,
          JSON.stringify(telemetryRows.slice(-PERSISTED_ROW_LIMIT)),
        );
      } catch {
        // Ignore storage quota errors
      }
    }, 600);
    return () => window.clearTimeout(id);
  }, [telemetryRows]);

  const appendLog = useCallback((direction: 'rx' | 'tx' | 'sys', text: string) => {
    const entry: BleLogEntry = {
      id: logSeqRef.current++,
      timestamp: Date.now(),
      direction,
      text,
    };
    setLogs((prev) => [...prev.slice(-89), entry]);
  }, []);

  const applySensorPatch = useCallback((patch: ParsedSensorPatch, byteCount: number) => {
    const pingLatency =
      patch.pong && pingSentAtRef.current !== null
        ? Math.max(1, Math.round(performance.now() - pingSentAtRef.current))
        : undefined;
    if (patch.pong) {
      pingSentAtRef.current = null;
    }

    setTelemetry((prev) => {
      const nextHistory: Record<SensorKey, number[]> = { ...prev.history };
      const pushPoint = (key: SensorKey, val: number | null | undefined) => {
        if (typeof val === 'number' && Number.isFinite(val)) {
          nextHistory[key] = [...prev.history[key].slice(-(HISTORY_LIMIT - 1)), val];
        }
      };

      pushPoint('distance', patch.distance);
      pushPoint('temperature', patch.temperature);
      pushPoint('humidity', patch.humidity);
      pushPoint('light', patch.light);
      pushPoint('motors', patch.motors);
      pushPoint('speed', patch.speed);
      pushPoint('battery', patch.battery);

      if (patch.distance !== undefined) {
        latestDistanceRef.current = patch.distance;
      }

      const nextSnapshot: TelemetryData = {
        temperature:
          patch.temperature !== undefined ? patch.temperature : prev.temperature,
        humidity: patch.humidity !== undefined ? patch.humidity : prev.humidity,
        distance: patch.distance !== undefined ? patch.distance : prev.distance,
        light: patch.light !== undefined ? patch.light : prev.light,
        motorL: patch.motorL !== undefined ? patch.motorL : prev.motorL,
        motorR: patch.motorR !== undefined ? patch.motorR : prev.motorR,
        motors: patch.motors !== undefined ? patch.motors : prev.motors,
        speed: patch.speed !== undefined ? patch.speed : prev.speed,
        battery: patch.battery !== undefined ? patch.battery : prev.battery,
        voltage: patch.voltage !== undefined ? patch.voltage : prev.voltage,
        autoMode: patch.autoMode !== undefined ? patch.autoMode : prev.autoMode,
        handshake: patch.handshake !== undefined ? patch.handshake : prev.handshake,
        pingMs: pingLatency !== undefined ? pingLatency : prev.pingMs,
        lastPacketAt: Date.now(),
        packetCount: prev.packetCount + 1,
        rxBytes: prev.rxBytes + byteCount,
        history: nextHistory,
      };

      const hasSensorField =
        patch.distance !== undefined ||
        patch.temperature !== undefined ||
        patch.humidity !== undefined ||
        patch.light !== undefined ||
        patch.motorL !== undefined ||
        patch.motorR !== undefined ||
        patch.speed !== undefined ||
        patch.battery !== undefined ||
        patch.voltage !== undefined;

      if (hasSensorField) {
        const row: TelemetryRow = {
          timestamp: new Date(nextSnapshot.lastPacketAt ?? Date.now()).toISOString(),
          distanceCm: nextSnapshot.distance,
          temperatureC: nextSnapshot.temperature,
          humidityPct: nextSnapshot.humidity,
          lightPct: nextSnapshot.light,
          motorL: nextSnapshot.motorL,
          motorR: nextSnapshot.motorR,
          autoMode: nextSnapshot.autoMode,
          speed: nextSnapshot.speed,
          batteryPct: nextSnapshot.battery,
          voltageV: nextSnapshot.voltage,
        };
        setTelemetryRows((rows) => [...rows.slice(-(TELEMETRY_ROW_LIMIT - 1)), row]);
      }

      return nextSnapshot;
    });
  }, []);

  const processIncomingTextChunk = useCallback(
    (chunk: string) => {
      if (!chunk) return;
      lineBufferRef.current += chunk;
      const combined = lineBufferRef.current;

      const lines = combined.split(/[\r\n]+/);
      const last = lines.pop() ?? '';
      if (last.trim().startsWith('{') && last.trim().endsWith('}')) {
        lines.push(last);
        lineBufferRef.current = '';
      } else {
        lineBufferRef.current = last;
      }

      for (const raw of lines) {
        const clean = raw.trim();
        if (!clean) continue;
        appendLog('rx', clean);
        const patch = parseTelemetryLine(
          clean,
          protocolRef.current.packetFormat,
          mcoreRef.current.batteryPack,
        );
        if (patch) {
          applySensorPatch(patch, clean.length);
        }
      }
    },
    [appendLog, applySensorPatch],
  );

  const processIncomingBytes = useCallback(
    (bytes: Uint8Array) => {
      if (bytes.length === 0) return;

      const isV15Configured =
        protocolRef.current.packetFormat === 'mcore_v15' ||
        protocolRef.current.commandFormat === 'mcore_v15';
      const hasV15Magic =
        bytes.length >= 2 &&
        bytes.some((b, i) => b === 0xff && bytes[i + 1] === 0x55);

      if (isV15Configured || (protocolRef.current.packetFormat === 'auto' && hasV15Magic)) {
        const frames = v15ParserRef.current.push(bytes);
        for (const frame of frames) {
          if (frame.patch) {
            applySensorPatch(frame.patch, bytes.byteLength);
          }
          appendLog('rx', frame.summary);
        }
        if (isV15Configured || frames.length > 0) return;
      }

      const chunk = textDecoderRef.current.decode(bytes, { stream: true });
      processIncomingTextChunk(chunk);
    },
    [appendLog, applySensorPatch, processIncomingTextChunk],
  );

  const handleCharacteristicChanged = useCallback(
    (event: Event) => {
      const target = event.target as BluetoothRemoteGATTCharacteristic | null;
      const value = target?.value;
      if (!target || !value) return;

      const uuid = target.uuid.toLowerCase();
      const sigPatch = parseStandardGattCharacteristic(uuid, value);
      if (sigPatch) {
        applySensorPatch(sigPatch, value.byteLength);
        appendLog('rx', `[${uuid.slice(4, 8)}] ${JSON.stringify(sigPatch)}`);
        return;
      }

      const bytes = new Uint8Array(
        value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength),
      );
      processIncomingBytes(bytes);
    },
    [appendLog, applySensorPatch, processIncomingBytes],
  );

  const subscribeCharacteristic = useCallback(
    async (char: BluetoothRemoteGATTCharacteristic) => {
      if (char.properties.notify || char.properties.indicate) {
        char.addEventListener('characteristicvaluechanged', handleCharacteristicChanged);
        await char.startNotifications();
        rxCharsRef.current.push(char);
      }
      if (
        char.properties.read &&
        (char.uuid.includes('2a6e') || char.uuid.includes('2a6f') || char.uuid.includes('2a19'))
      ) {
        try {
          const val = await char.readValue();
          const patch = parseStandardGattCharacteristic(char.uuid, val);
          if (patch) applySensorPatch(patch, val.byteLength);
        } catch {
          // Ignore initial read error
        }
      }
    },
    [applySensorPatch, handleCharacteristicChanged],
  );

  const cleanupConnection = useCallback(() => {
    for (const c of rxCharsRef.current) {
      try {
        c.removeEventListener('characteristicvaluechanged', handleCharacteristicChanged);
        void c.stopNotifications().catch(() => {});
      } catch {
        // Ignore
      }
    }
    rxCharsRef.current = [];
    txCharRef.current = null;
    charMapRef.current.clear();

    serialKeepReadingRef.current = false;
    if (serialReaderRef.current) {
      void serialReaderRef.current.cancel().catch(() => {});
      serialReaderRef.current = null;
    }
    if (serialWriterRef.current) {
      try {
        serialWriterRef.current.releaseLock();
      } catch {
        // Ignore
      }
      serialWriterRef.current = null;
    }

    lineBufferRef.current = '';
    v15ParserRef.current.reset();
    latestDistanceRef.current = null;
    setActiveRxUuid(null);
    setActiveTxUuid(null);
    setDiscoveredChars([]);
  }, [handleCharacteristicChanged]);

  const disconnect = useCallback(() => {
    cleanupConnection();
    if (deviceRef.current?.gatt?.connected) {
      deviceRef.current.gatt.disconnect();
    }
    if (serialPortRef.current) {
      void serialPortRef.current.close().catch(() => {});
      serialPortRef.current = null;
    }
    serverRef.current = null;
    setActiveTransport(null);
    setConnectionState('disconnected');
    appendLog('sys', 'Link disconnected');
  }, [appendLog, cleanupConnection]);

  const enqueueBinary = useCallback(
    (bytes: Uint8Array, logText?: string) => {
      writeQueueRef.current = writeQueueRef.current
        .then(async () => {
          if (serialWriterRef.current) {
            await serialWriterRef.current.write(bytes);
            if (logText) appendLog('tx', logText);
            return;
          }
          const char = txCharRef.current;
          if (!char || !serverRef.current?.connected) return;
          if (char.properties.writeWithoutResponse) {
            await char.writeValueWithoutResponse(bytes as unknown as BufferSource);
          } else {
            await char.writeValueWithResponse(bytes as unknown as BufferSource);
          }
          if (logText) appendLog('tx', logText);
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          appendLog('sys', `TX failed: ${msg}`);
        });
    },
    [appendLog],
  );

  const enqueueWrite = useCallback(
    (payload: string, logMessage: boolean) => {
      const bytes = new TextEncoder().encode(payload);
      enqueueBinary(bytes, logMessage ? payload.trim() : undefined);
    },
    [enqueueBinary],
  );

  const connect = useCallback(
    async (transport: TransportMode, baudRate = 115200): Promise<boolean> => {
      if (!isSecure) {
        setConnectionState('error');
        setErrorMessage('Web Bluetooth and Web Serial require a secure HTTPS origin.');
        onConnectFeedback?.(false);
        return false;
      }

      if (transport === 'serial') {
        if (!serialSupported || !navigator.serial) {
          setConnectionState('error');
          setErrorMessage('Web Serial API unavailable. Use Chrome or Edge on desktop/Android USB-OTG.');
          onConnectFeedback?.(false);
          return false;
        }
        try {
          setErrorMessage(null);
          setConnectionState('scanning');
          appendLog('sys', `Requesting USB Serial port (${baudRate} baud)...`);
          const port = await navigator.serial.requestPort();
          setConnectionState('connecting');
          await port.open({ baudRate });
          serialPortRef.current = port;

          const info = port.getInfo();
          const label = info.usbVendorId
            ? `USB Serial (${info.usbVendorId.toString(16).toUpperCase()})`
            : 'USB Serial mCore';
          setDeviceName(label);
          setActiveTransport('serial');

          if (port.writable) {
            serialWriterRef.current = port.writable.getWriter();
          }

          if (port.readable) {
            serialKeepReadingRef.current = true;
            const reader = port.readable.getReader();
            serialReaderRef.current = reader;

            void (async () => {
              try {
                while (serialKeepReadingRef.current) {
                  const { value, done } = await reader.read();
                  if (done) break;
                  if (value) {
                    processIncomingBytes(value);
                  }
                }
              } catch (err) {
                if (serialKeepReadingRef.current) {
                  appendLog('sys', `Serial read ended: ${String(err)}`);
                }
              } finally {
                try {
                  reader.releaseLock();
                } catch {
                  // Ignore
                }
              }
            })();
          }

          setConnectionState('connected');
          appendLog('sys', `Serial connected @ ${baudRate} baud`);
          onConnectFeedback?.(true);
          pingSentAtRef.current = performance.now();
          if (
            protocolRef.current.commandFormat === 'mcore_v15' ||
            protocolRef.current.packetFormat === 'mcore_v15'
          ) {
            const pkt = encodeMCoreV15ReadVersion(MCORE_EXT_VERSION);
            enqueueBinary(pkt, `FF55 VER (${formatHexBytes(pkt)})`);
          } else {
            enqueueWrite('Q\n', true);
          }
          return true;
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (msg.toLowerCase().includes('no port selected')) {
            setConnectionState('disconnected');
            appendLog('sys', 'Serial port selection cancelled');
          } else {
            setConnectionState('error');
            setErrorMessage(msg);
            appendLog('sys', `Serial error: ${msg}`);
          }
          onConnectFeedback?.(false);
          return false;
        }
      }

      // Web Bluetooth connection
      if (!bleSupported || !navigator.bluetooth) {
        setConnectionState('error');
        setErrorMessage('Web Bluetooth API unavailable in this browser. Use Chrome, Edge, or Bluefy.');
        onConnectFeedback?.(false);
        return false;
      }

      try {
        setErrorMessage(null);
        setConnectionState('scanning');
        appendLog('sys', 'Opening Bluetooth device picker...');

        const cfg = protocolRef.current;
        const optionalServicesSet = new Set<string>([
          BLE_PROFILES.makeblock_le.serviceUuid,
          BLE_PROFILES.nus.serviceUuid,
          BLE_PROFILES.hm10.serviceUuid,
          STANDARD_ENV_SERVICE,
          STANDARD_BATT_SERVICE,
        ]);
        if (cfg.serviceUuid.trim()) {
          optionalServicesSet.add(cfg.serviceUuid.trim().toLowerCase());
        }

        const requestOptions: RequestDeviceOptions = cfg.acceptAllDevices
          ? {
              acceptAllDevices: true,
              optionalServices: Array.from(optionalServicesSet),
            }
          : {
              filters: [
                ...(cfg.namePrefix.trim() ? [{ namePrefix: cfg.namePrefix.trim() }] : []),
                ...(cfg.serviceUuid.trim()
                  ? [{ services: [cfg.serviceUuid.trim().toLowerCase()] }]
                  : []),
              ],
              optionalServices: Array.from(optionalServicesSet),
            };

        if (
          !cfg.acceptAllDevices &&
          (!requestOptions.filters || requestOptions.filters.length === 0)
        ) {
          requestOptions.acceptAllDevices = true;
          delete requestOptions.filters;
        }

        const device = await navigator.bluetooth.requestDevice(requestOptions);
        deviceRef.current = device;
        setDeviceName(device.name || 'BLE Rover');
        setActiveTransport('ble');
        setConnectionState('connecting');
        appendLog('sys', `Connecting to ${device.name || device.id}...`);

        device.addEventListener('gattserverdisconnected', () => {
          cleanupConnection();
          setActiveTransport(null);
          setConnectionState('disconnected');
          appendLog('sys', 'GATT link disconnected');
        });

        const server = await device.gatt?.connect();
        if (!server) {
          throw new Error('Failed to open GATT server on selected device.');
        }
        serverRef.current = server;

        const services = await server.getPrimaryServices();
        const found: DiscoveredCharacteristic[] = [];
        charMapRef.current.clear();

        for (const service of services) {
          try {
            const chars = await service.getCharacteristics();
            for (const char of chars) {
              const uuid = char.uuid.toLowerCase();
              charMapRef.current.set(uuid, char);
              found.push({
                serviceUuid: service.uuid.toLowerCase(),
                uuid,
                properties: {
                  read: char.properties.read,
                  write: char.properties.write,
                  writeWithoutResponse: char.properties.writeWithoutResponse,
                  notify: char.properties.notify,
                  indicate: char.properties.indicate,
                },
              });
            }
          } catch {
            // Skip restricted service
          }
        }

        setDiscoveredChars(found);

        const targetRx = cfg.rxCharUuid.trim().toLowerCase();
        let boundRx: BluetoothRemoteGATTCharacteristic | undefined =
          targetRx ? charMapRef.current.get(targetRx) : undefined;
        if (!boundRx) {
          const firstNotify = found.find((c) => c.properties.notify || c.properties.indicate);
          if (firstNotify) boundRx = charMapRef.current.get(firstNotify.uuid);
        }
        if (boundRx) {
          await subscribeCharacteristic(boundRx);
          setActiveRxUuid(boundRx.uuid.toLowerCase());
          appendLog('sys', `RX subscribed: ${boundRx.uuid}`);
        }

        for (const sigUuidSuffix of ['2a6e', '2a6f', '2a19']) {
          for (const [uuid, char] of charMapRef.current.entries()) {
            if (uuid.includes(sigUuidSuffix) && char !== boundRx) {
              try {
                await subscribeCharacteristic(char);
              } catch {
                // Ignore
              }
            }
          }
        }

        const targetTx = cfg.txCharUuid.trim().toLowerCase();
        let boundTx: BluetoothRemoteGATTCharacteristic | undefined =
          targetTx ? charMapRef.current.get(targetTx) : undefined;
        if (!boundTx) {
          const firstWrite = found.find(
            (c) => c.properties.writeWithoutResponse || c.properties.write,
          );
          if (firstWrite) boundTx = charMapRef.current.get(firstWrite.uuid);
        }
        if (boundTx) {
          txCharRef.current = boundTx;
          setActiveTxUuid(boundTx.uuid.toLowerCase());
          appendLog('sys', `TX bound: ${boundTx.uuid}`);
        }

        setConnectionState('connected');
        appendLog('sys', `BLE connected (${found.length} characteristics)`);
        onConnectFeedback?.(true);
        if (cfg.commandFormat === 'mcore_v15' || cfg.packetFormat === 'mcore_v15') {
          pingSentAtRef.current = performance.now();
          const pkt = encodeMCoreV15ReadVersion(MCORE_EXT_VERSION);
          enqueueBinary(pkt, `FF55 VER (${formatHexBytes(pkt)})`);
        } else if (cfg.commandFormat === 'mcore') {
          pingSentAtRef.current = performance.now();
          enqueueWrite('Q\n', true);
        }
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.toLowerCase().includes('cancelled') || msg.toLowerCase().includes('canceled')) {
          setConnectionState('disconnected');
          appendLog('sys', 'Device selection cancelled');
        } else {
          setConnectionState('error');
          setErrorMessage(msg);
          appendLog('sys', `BLE error: ${msg}`);
        }
        onConnectFeedback?.(false);
        return false;
      }
    },
    [
      appendLog,
      bleSupported,
      cleanupConnection,
      enqueueBinary,
      enqueueWrite,
      isSecure,
      onConnectFeedback,
      processIncomingBytes,
      serialSupported,
      subscribeCharacteristic,
    ],
  );

  const emitDriveCommand = useCallback(
    (
      a: number,
      b: number,
      lights: boolean,
      isDirectTank: boolean,
      forceLogStop: boolean,
    ) => {
      lastDriveVectorRef.current = { a, b, lights, isTank: isDirectTank };
      if (connectionState !== 'connected') return;
      if (activeTransport === 'ble' && !txCharRef.current) return;

      const cmdFormat = protocolRef.current.commandFormat;
      const now = performance.now();
      const isStop = a === 0 && b === 0;
      const { leftMotorPct, rightMotorPct, minMotorPwm, swapMotors } = mcoreRef.current;

      if (cmdFormat === 'mcore_v15') {
        let { pwmL, pwmR } = computeMCorePwms(
          a,
          b,
          isDirectTank,
          leftMotorPct,
          rightMotorPct,
          minMotorPwm,
          swapMotors,
        );
        if (
          mcoreRef.current.blockForward &&
          latestDistanceRef.current !== null &&
          latestDistanceRef.current > 0 &&
          latestDistanceRef.current < 15
        ) {
          if (pwmL > 0) pwmL = 0;
          if (pwmR > 0) pwmR = 0;
        }
        const key = `v15:${pwmL}:${pwmR}`;
        const changed = key !== lastDrivePayloadRef.current;
        if ((isStop && (changed || forceLogStop)) || (changed && now - lastDriveTimeRef.current >= 140)) {
          lastDrivePayloadRef.current = key;
          lastDriveTimeRef.current = now;
          const pkt = encodeMCoreV15Drive(pwmL, pwmR);
          enqueueBinary(pkt, isStop ? `FF55 STOP` : undefined);
          const motorPct = Math.round(((Math.abs(pwmL) + Math.abs(pwmR)) / 510) * 100);
          setTelemetry((prev) => ({
            ...prev,
            motorL: pwmL,
            motorR: pwmR,
            motors: Math.max(0, Math.min(100, motorPct)),
          }));
        }
        return;
      }

      const payload = formatDriveCommand(
        a,
        b,
        cmdFormat,
        lights,
        isDirectTank,
        leftMotorPct,
        rightMotorPct,
        minMotorPwm,
        swapMotors,
      );
      const changed = payload !== lastDrivePayloadRef.current;

      if (isStop && (changed || forceLogStop)) {
        lastDrivePayloadRef.current = payload;
        lastDriveTimeRef.current = now;
        enqueueWrite(payload, true);
        return;
      }

      if (changed && now - lastDriveTimeRef.current >= 140) {
        lastDrivePayloadRef.current = payload;
        lastDriveTimeRef.current = now;
        enqueueWrite(payload, false);
      }
    },
    [activeTransport, connectionState, enqueueBinary, enqueueWrite],
  );

  // Smooth slew-rate ramping loop so motor signals ramp gently rather than snapping
  useEffect(() => {
    if (connectionState !== 'connected') {
      targetDriveVectorRef.current = { a: 0, b: 0, lights: false, isTank: false };
      lastDriveVectorRef.current = { a: 0, b: 0, lights: false, isTank: false };
      return;
    }

    const MAX_STEP = 18;
    const stepToward = (cur: number, target: number) => {
      const diff = target - cur;
      if (Math.abs(diff) <= MAX_STEP) return target;
      return cur + Math.sign(diff) * MAX_STEP;
    };

    const interval = window.setInterval(() => {
      const target = targetDriveVectorRef.current;
      const cur = lastDriveVectorRef.current;
      if (cur.a === target.a && cur.b === target.b && cur.lights === target.lights) {
        return;
      }
      if (target.a === 0 && target.b === 0) {
        emitDriveCommand(0, 0, target.lights, target.isTank, false);
        return;
      }
      const nextA = stepToward(cur.a, target.a);
      const nextB = stepToward(cur.b, target.b);
      emitDriveCommand(nextA, nextB, target.lights, target.isTank, false);
    }, 140);

    return () => window.clearInterval(interval);
  }, [connectionState, emitDriveCommand]);

  // Keepalive for Arduino CMD_TIMEOUT_MS = 400ms while actively driving
  useEffect(() => {
    if (connectionState !== 'connected') return;
    const interval = window.setInterval(() => {
      const { a, b, lights, isTank } = lastDriveVectorRef.current;
      if (a === 0 && b === 0) return;
      if (protocolRef.current.commandFormat !== 'mcore') return;
      const { leftMotorPct, rightMotorPct, minMotorPwm, swapMotors } = mcoreRef.current;
      const payload = formatDriveCommand(
        a,
        b,
        'mcore',
        lights,
        isTank,
        leftMotorPct,
        rightMotorPct,
        minMotorPwm,
        swapMotors,
      );
      enqueueWrite(payload, false);
    }, 240);
    return () => window.clearInterval(interval);
  }, [connectionState, enqueueWrite]);

  // Sensor polling loop for Makeblock mCore v1.5 stock factory firmware (FF 55) — unhurried cadence
  useEffect(() => {
    if (connectionState !== 'connected') return;
    let tick = 0;
    const interval = window.setInterval(() => {
      const cfg = protocolRef.current;
      if (cfg.commandFormat !== 'mcore_v15' && cfg.packetFormat !== 'mcore_v15') return;
      tick += 1;
      const m = mcoreRef.current;
      if (tick % 10 === 0) {
        enqueueBinary(encodeMCoreV15ReadHumiture(m.dhtPort, true));
        enqueueBinary(encodeMCoreV15ReadHumiture(m.dhtPort, false));
      } else if (tick % 10 === 5 && m.batteryAnalogPin >= 0) {
        enqueueBinary(encodeMCoreV15ReadAnalog(m.batteryAnalogPin));
      } else if (tick % 2 === 1) {
        enqueueBinary(encodeMCoreV15ReadUltrasonic(m.ultrasonicPort));
      } else {
        enqueueBinary(encodeMCoreV15ReadLight());
      }
    }, 450);
    return () => window.clearInterval(interval);
  }, [connectionState, enqueueBinary]);

  const sendDrive = useCallback(
    (a: number, b: number, lights: boolean, isDirectTank = false) => {
      targetDriveVectorRef.current = { a, b, lights, isTank: isDirectTank };
      if (connectionState !== 'connected') return;
      if (activeTransport === 'ble' && !txCharRef.current) return;

      const isStop = a === 0 && b === 0;
      if (isStop) {
        emitDriveCommand(0, 0, lights, isDirectTank, false);
        return;
      }

      // Take one gentle step immediately on initial command if interval cooldown elapsed
      const now = performance.now();
      if (now - lastDriveTimeRef.current >= 150) {
        const cur = lastDriveVectorRef.current;
        const stepToward = (c: number, t: number) => {
          const diff = t - c;
          return Math.abs(diff) <= 18 ? t : c + Math.sign(diff) * 18;
        };
        emitDriveCommand(
          stepToward(cur.a, a),
          stepToward(cur.b, b),
          lights,
          isDirectTank,
          false,
        );
      }
    },
    [activeTransport, connectionState, emitDriveCommand],
  );

  const sendRawText = useCallback(
    async (text: string) => {
      if (connectionState !== 'connected') {
        appendLog('sys', 'Not connected to robot');
        return;
      }
      enqueueWrite(text, true);
    },
    [appendLog, connectionState, enqueueWrite],
  );

  const sendRawBytes = useCallback(
    async (bytes: Uint8Array, label?: string) => {
      if (connectionState !== 'connected') {
        appendLog('sys', 'Not connected to robot');
        return;
      }
      enqueueBinary(bytes, label ?? formatHexBytes(bytes));
    },
    [appendLog, connectionState, enqueueBinary],
  );

  const sendMCorePing = useCallback(() => {
    if (connectionState !== 'connected') return;
    pingSentAtRef.current = performance.now();
    if (
      protocolRef.current.commandFormat === 'mcore_v15' ||
      protocolRef.current.packetFormat === 'mcore_v15'
    ) {
      const pkt = encodeMCoreV15ReadVersion(MCORE_EXT_PING);
      enqueueBinary(pkt, `FF55 PING (${formatHexBytes(pkt)})`);
    } else {
      enqueueWrite('Q\n', true);
    }
  }, [connectionState, enqueueBinary, enqueueWrite]);

  const bindCharacteristic = useCallback(
    async (role: 'rx' | 'tx', uuid: string) => {
      const char = charMapRef.current.get(uuid.toLowerCase());
      if (!char) return;
      if (role === 'tx') {
        txCharRef.current = char;
        setActiveTxUuid(char.uuid.toLowerCase());
        appendLog('sys', `TX manually bound: ${char.uuid}`);
      } else {
        await subscribeCharacteristic(char);
        setActiveRxUuid(char.uuid.toLowerCase());
        appendLog('sys', `RX manually subscribed: ${char.uuid}`);
      }
    },
    [appendLog, subscribeCharacteristic],
  );

  const clearLogs = useCallback(() => setLogs([]), []);
  const resetTelemetry = useCallback(() => {
    setTelemetry(INITIAL_TELEMETRY);
    setTelemetryRows([]);
    try {
      localStorage.removeItem(TELEMETRY_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    return () => {
      if (deviceRef.current?.gatt?.connected) {
        deviceRef.current.gatt.disconnect();
      }
      if (serialPortRef.current) {
        void serialPortRef.current.close().catch(() => {});
      }
    };
  }, []);

  return {
    bleSupported,
    serialSupported,
    isSecure,
    activeTransport,
    connectionState,
    deviceName,
    errorMessage,
    telemetry,
    telemetryRows,
    discoveredChars,
    logs,
    activeRxUuid,
    activeTxUuid,
    connect,
    disconnect,
    sendDrive,
    sendRawText,
    sendRawBytes,
    sendMCorePing,
    bindCharacteristic,
    clearLogs,
    resetTelemetry,
  };
}
