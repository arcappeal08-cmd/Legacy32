import {
  BATTERY_PACK_META,
  BatteryPackId,
  CommandFormat,
  PacketFormat,
} from '../types/controller';

export interface ParsedSensorPatch {
  temperature?: number | null;
  humidity?: number | null;
  distance?: number | null;
  light?: number;
  motorL?: number;
  motorR?: number;
  motors?: number;
  speed?: number;
  battery?: number | null;
  voltage?: number | null;
  autoMode?: boolean;
  handshake?: string;
  pong?: boolean;
}

function finiteOrUndefined(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

/**
 * Converts pack voltage telemetry into estimated remaining capacity (0..100%)
 * using the configured battery chemistry/cell count (defaults to 4xAA Alkaline: 4.4V..6.4V).
 */
export function voltageToCapacityPct(
  voltage: number,
  pack: BatteryPackId = '4aa_alkaline',
): number {
  if (!Number.isFinite(voltage) || voltage <= 0) return 0;
  const meta = BATTERY_PACK_META[pack] ?? BATTERY_PACK_META['4aa_alkaline'];
  const pct = ((voltage - meta.minV) / (meta.maxV - meta.minV)) * 100;
  return Math.round(Math.max(0, Math.min(100, pct)));
}

function mapObjectKeys(
  obj: Record<string, unknown>,
  batteryPack: BatteryPackId,
): ParsedSensorPatch {
  const patch: ParsedSensorPatch = {};
  for (const [rawKey, rawVal] of Object.entries(obj)) {
    const key = rawKey.trim().toLowerCase();
    const num = finiteOrUndefined(rawVal);
    if (num === undefined) continue;

    if (key === 't' || key === 'tmp' || key === 'temp' || key === 'temperature') {
      patch.temperature = num;
    } else if (key === 'h' || key === 'hum' || key === 'humidity' || key === 'rh') {
      patch.humidity = Math.max(0, Math.min(100, num));
    } else if (
      key === 'd' ||
      key === 'dst' ||
      key === 'dist' ||
      key === 'distance' ||
      key === 'ultrasonic' ||
      key === 'range'
    ) {
      patch.distance = num < 0 ? null : num;
    } else if (key === 'l' || key === 'ldr' || key === 'light' || key === 'lux') {
      patch.light = Math.max(0, Math.min(100, num));
    } else if (
      key === 's' ||
      key === 'spd' ||
      key === 'speed' ||
      key === 'vel' ||
      key === 'velocity'
    ) {
      patch.speed = Math.max(0, num);
    } else if (
      key === 'b' ||
      key === 'bat' ||
      key === 'batt' ||
      key === 'battery' ||
      key === 'soc'
    ) {
      patch.battery = Math.max(0, Math.min(100, num));
    } else if (key === 'v' || key === 'volt' || key === 'voltage' || key === 'vbat') {
      patch.voltage = num;
    }
  }
  if (patch.voltage !== undefined && patch.voltage !== null && patch.battery === undefined) {
    patch.battery = voltageToCapacityPct(patch.voltage, batteryPack);
  }
  return patch;
}

export function parseTelemetryLine(
  rawLine: string,
  format: PacketFormat = 'auto',
  batteryPack: BatteryPackId = '4aa_alkaline',
): ParsedSensorPatch | null {
  const line = rawLine.trim();
  if (!line) return null;

  // 0. Makeblock mCore Handshake / Ping / Telemetry
  if (line === 'OK') {
    return { pong: true };
  }
  if (line.startsWith('H ')) {
    return { handshake: line.slice(2).trim() || 'mcore' };
  }

  if (format === 'mcore' || (format === 'auto' && line.startsWith('T '))) {
    const parts = line.split(/\s+/);
    // Expected: T dist temp*10 hum light% auto motorL motorR [voltage]
    if (parts[0] === 'T' && parts.length >= 8) {
      const dist = Number(parts[1]);
      const temp10 = Number(parts[2]);
      const hum = Number(parts[3]);
      const light = Number(parts[4]);
      const autoFlag = Number(parts[5]);
      const motorL = Number(parts[6]);
      const motorR = Number(parts[7]);
      const optVoltage = parts.length >= 9 ? finiteOrUndefined(parts[8]) : undefined;

      if ([dist, temp10, hum, light, autoFlag, motorL, motorR].every(Number.isFinite)) {
        const motorPct = Math.round(((Math.abs(motorL) + Math.abs(motorR)) / 510) * 100);
        const patch: ParsedSensorPatch = {
          distance: dist < 0 ? null : dist,
          temperature: temp10 <= -999 ? null : temp10 / 10,
          humidity: hum < 0 ? null : Math.max(0, Math.min(100, hum)),
          light: Math.max(0, Math.min(100, light)),
          autoMode: autoFlag !== 0,
          motorL,
          motorR,
          motors: Math.max(0, Math.min(100, motorPct)),
        };
        if (optVoltage !== undefined) {
          if (optVoltage < 0) {
            patch.voltage = null;
            patch.battery = null;
          } else {
            patch.voltage = optVoltage;
            patch.battery = voltageToCapacityPct(optVoltage, batteryPack);
          }
        }
        return patch;
      }
    }
    if (format === 'mcore') return null;
  }

  // 1. JSON format
  if (format === 'json' || (format === 'auto' && line.startsWith('{') && line.endsWith('}'))) {
    try {
      const parsed = JSON.parse(line) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const patch = mapObjectKeys(parsed as Record<string, unknown>, batteryPack);
        if (Object.keys(patch).length > 0) return patch;
      }
    } catch {
      if (format === 'json') return null;
    }
  }

  // 2. Key-Value format e.g. "T:24.5,H:52,D:41,S:2.4,V:5.85"
  if (format === 'kv' || (format === 'auto' && /[:=]/.test(line))) {
    const tokens = line.split(/[,;\s]+/).filter(Boolean);
    const kvMap: Record<string, string> = {};
    for (const token of tokens) {
      const sepIndex = token.search(/[:=]/);
      if (sepIndex > 0) {
        const k = token.slice(0, sepIndex).trim();
        const v = token.slice(sepIndex + 1).trim().replace(/[^\d.-]/g, '');
        if (k && v) {
          kvMap[k] = v;
        }
      }
    }
    const patch = mapObjectKeys(kvMap, batteryPack);
    if (Object.keys(patch).length > 0) return patch;
    if (format === 'kv') return null;
  }

  // 3. CSV format: temperature,humidity,distance,speed,battery[,voltage]
  if (format === 'csv' || (format === 'auto' && line.includes(','))) {
    const parts = line.split(',').map((p) => finiteOrUndefined(p.trim()));
    if (parts.length >= 2 && parts.some((p) => p !== undefined)) {
      const patch: ParsedSensorPatch = {};
      if (parts[0] !== undefined) patch.temperature = parts[0];
      if (parts[1] !== undefined) patch.humidity = Math.max(0, Math.min(100, parts[1]));
      if (parts[2] !== undefined) patch.distance = parts[2] < 0 ? null : parts[2];
      if (parts[3] !== undefined) patch.speed = Math.max(0, parts[3]);
      if (parts[4] !== undefined) patch.battery = Math.max(0, Math.min(100, parts[4]));
      if (parts[5] !== undefined) {
        patch.voltage = parts[5];
        if (patch.battery === undefined) {
          patch.battery = voltageToCapacityPct(parts[5], batteryPack);
        }
      }
      if (Object.keys(patch).length > 0) return patch;
    }
  }

  return null;
}

/**
 * Parses standard Bluetooth SIG GATT characteristic binary values.
 */
export function parseStandardGattCharacteristic(
  uuid: string,
  value: DataView,
): ParsedSensorPatch | null {
  const norm = uuid.toLowerCase();
  try {
    if (norm.includes('2a6e') && value.byteLength >= 2) {
      return { temperature: value.getInt16(0, true) / 100 };
    }
    if (norm.includes('2a6f') && value.byteLength >= 2) {
      return { humidity: Math.max(0, Math.min(100, value.getUint16(0, true) / 100)) };
    }
    if (norm.includes('2a19') && value.byteLength >= 1) {
      return { battery: Math.max(0, Math.min(100, value.getUint8(0))) };
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Formats outgoing drive commands for either mCore tank drive (`D l r`) or generic BT cars.
 * When `isDirectTank` is true, `throttle` is Left Motor (-100..100) and `steer` is Right Motor (-100..100).
 */
export function formatDriveCommand(
  throttle: number,
  steer: number,
  format: CommandFormat,
  lights: boolean,
  isDirectTank = false,
  leftMotorPct = 100,
  rightMotorPct = 100,
  minMotorPwm = 0,
  swapMotors = false,
): string {
  const a = Math.round(Math.max(-100, Math.min(100, throttle)));
  const b = Math.round(Math.max(-100, Math.min(100, steer)));

  if (format === 'mcore') {
    const rawL = isDirectTank ? a : a + b;
    const rawR = isDirectTank ? b : a - b;
    const scaleAxis = (raw: number, trim: number) => {
      const clamped = Math.max(-100, Math.min(100, raw));
      if (clamped === 0) return 0;
      const sign = clamped > 0 ? 1 : -1;
      const mag = Math.abs(clamped) / 100;
      const safeMin = Math.max(0, Math.min(120, minMotorPwm));
      const base = safeMin > 0 ? safeMin + mag * (255 - safeMin) : mag * 255;
      return Math.max(-255, Math.min(255, Math.round(sign * base * (Math.max(25, Math.min(200, trim)) / 100))));
    };
    let pwmL = scaleAxis(rawL, leftMotorPct);
    let pwmR = scaleAxis(rawR, rightMotorPct);
    if (swapMotors) {
      const tmp = pwmL;
      pwmL = pwmR;
      pwmR = tmp;
    }
    return `D ${pwmL} ${pwmR}\n`;
  }

  if (format === 'json') {
    return `${JSON.stringify({ t: a, s: b, l: lights ? 1 : 0 })}\n`;
  }

  if (format === 'char') {
    if (Math.abs(a) < 12 && Math.abs(b) < 12) return 'S';
    if (Math.abs(b) >= 35 && Math.abs(a) < 25) {
      return b < 0 ? 'L' : 'R';
    }
    if (a >= 12) {
      if (b <= -35) return 'G';
      if (b >= 35) return 'I';
      return 'F';
    }
    if (a <= -12) {
      if (b <= -35) return 'H';
      if (b >= 35) return 'J';
      return 'B';
    }
    return 'S';
  }

  return `M:${a},${b}\n`;
}
