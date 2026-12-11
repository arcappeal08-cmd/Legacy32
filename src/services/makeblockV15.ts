import { BatteryPackId } from '../types/controller';
import { ParsedSensorPatch, voltageToCapacityPct } from './bleParser';

// Dedicated extId tags so incoming FF 55 responses map deterministically to sensors
export const MCORE_EXT_ULTRASONIC = 0x11;
export const MCORE_EXT_LIGHT = 0x12;
export const MCORE_EXT_VERSION = 0x13;
export const MCORE_EXT_TEMP = 0x14;
export const MCORE_EXT_HUM = 0x15;
export const MCORE_EXT_PING = 0x16;
export const MCORE_EXT_ANALOG = 0x17;

function int16ToLeBytes(val: number): [number, number] {
  const clamped = Math.max(-32768, Math.min(32767, Math.round(val)));
  const u16 = clamped & 0xffff;
  return [u16 & 0xff, (u16 >> 8) & 0xff];
}

function uint16ToLeBytes(val: number): [number, number] {
  const clamped = Math.max(0, Math.min(65535, Math.round(val)));
  return [clamped & 0xff, (clamped >> 8) & 0xff];
}

function scaleMCoreAxisPwm(rawPct: number, trimPct: number, minPwm: number): number {
  const clampedRaw = Math.max(-100, Math.min(100, rawPct));
  if (clampedRaw === 0) return 0;
  const sign = clampedRaw > 0 ? 1 : -1;
  const mag = Math.abs(clampedRaw) / 100;
  const safeMin = Math.max(0, Math.min(120, minPwm));
  const base = safeMin > 0 ? safeMin + mag * (255 - safeMin) : mag * 255;
  const scaled = Math.round(sign * base * (Math.max(25, Math.min(200, trimPct)) / 100));
  return Math.max(-255, Math.min(255, scaled));
}

/**
 * Computes left/right PWM (-255..255) with optional per-motor trim, deadband floor, and motor swap.
 */
export function computeMCorePwms(
  throttleOrLeft: number,
  steerOrRight: number,
  isDirectTank: boolean,
  leftMotorPct = 100,
  rightMotorPct = 100,
  minMotorPwm = 0,
  swapMotors = false,
): { pwmL: number; pwmR: number } {
  const a = Math.round(Math.max(-100, Math.min(100, throttleOrLeft)));
  const b = Math.round(Math.max(-100, Math.min(100, steerOrRight)));
  const rawL = isDirectTank ? a : a + b;
  const rawR = isDirectTank ? b : a - b;
  const pwmL = scaleMCoreAxisPwm(rawL, leftMotorPct, minMotorPwm);
  const pwmR = scaleMCoreAxisPwm(rawR, rightMotorPct, minMotorPwm);
  return swapMotors ? { pwmL: pwmR, pwmR: pwmL } : { pwmL, pwmR };
}

/**
 * Makeblock mCore v1.5 factory JOYSTICK (0x05) differential motor frame:
 * FF 55 07 00 02 05 <left_lo> <left_hi> <right_lo> <right_hi>
 */
export function encodeMCoreV15Drive(pwmL: number, pwmR: number): Uint8Array {
  const [lLo, lHi] = int16ToLeBytes(pwmL);
  const [rLo, rHi] = int16ToLeBytes(-pwmR);
  return new Uint8Array([0xff, 0x55, 0x07, 0x00, 0x02, 0x05, lLo, lHi, rLo, rHi]);
}

export function encodeMCoreV15Stop(): Uint8Array {
  return encodeMCoreV15Drive(0, 0);
}

/**
 * Makeblock mCore v1.5 onboard buzzer TONE (0x22):
 * FF 55 07 00 02 22 <freq_lo> <freq_hi> <ms_lo> <ms_hi>
 */
export function encodeMCoreV15Tone(freqHz = 784, durationMs = 140): Uint8Array {
  const [fLo, fHi] = uint16ToLeBytes(freqHz);
  const [dLo, dHi] = uint16ToLeBytes(durationMs);
  return new Uint8Array([0xff, 0x55, 0x07, 0x00, 0x02, 0x22, fLo, fHi, dLo, dHi]);
}

/**
 * Makeblock mCore v1.5 onboard WS2812 RGB LEDs (device 0x08, port 0x07, slot 0x02):
 * index: 0 = both LEDs, 1 = left, 2 = right
 */
export function encodeMCoreV15RgbLed(
  index: 0 | 1 | 2,
  r: number,
  g: number,
  b: number,
): Uint8Array {
  return new Uint8Array([
    0xff,
    0x55,
    0x09,
    0x00,
    0x02,
    0x08,
    0x07,
    0x02,
    index,
    Math.max(0, Math.min(255, Math.round(r))),
    Math.max(0, Math.min(255, Math.round(g))),
    Math.max(0, Math.min(255, Math.round(b))),
  ]);
}

/**
 * Query firmware version (device 0x00): FF 55 03 <extId> 01 00
 */
export function encodeMCoreV15ReadVersion(extId = MCORE_EXT_VERSION): Uint8Array {
  return new Uint8Array([0xff, 0x55, 0x03, extId, 0x01, 0x00]);
}

/**
 * Query ultrasonic sensor on RJ25 port (default Port 3): FF 55 04 <extId> 01 01 <port>
 */
export function encodeMCoreV15ReadUltrasonic(
  port: number,
  extId = MCORE_EXT_ULTRASONIC,
): Uint8Array {
  return new Uint8Array([0xff, 0x55, 0x04, extId, 0x01, 0x01, port & 0xff]);
}

/**
 * Query onboard ambient light sensor (Port 6 / A6 on mCore v1.5): FF 55 04 <extId> 01 03 06
 */
export function encodeMCoreV15ReadLight(extId = MCORE_EXT_LIGHT): Uint8Array {
  return new Uint8Array([0xff, 0x55, 0x04, extId, 0x01, 0x03, 0x06]);
}

/**
 * Query Makeblock MeHumiture (DHT11, device 0x17) on RJ25 port:
 * FF 55 05 <extId> 01 17 <port> <0=humidity|1=temp>
 */
export function encodeMCoreV15ReadHumiture(
  port: number,
  isTemperature: boolean,
  extId = isTemperature ? MCORE_EXT_TEMP : MCORE_EXT_HUM,
): Uint8Array {
  return new Uint8Array([
    0xff,
    0x55,
    0x05,
    extId,
    0x01,
    0x17,
    port & 0xff,
    isTemperature ? 0x01 : 0x00,
  ]);
}

/**
 * Query analog pin (device 0x1F = ANALOG) for optional battery voltage divider:
 * FF 55 04 <extId> 01 1F <pin>
 */
export function encodeMCoreV15ReadAnalog(
  pin: number,
  extId = MCORE_EXT_ANALOG,
): Uint8Array {
  return new Uint8Array([0xff, 0x55, 0x04, extId, 0x01, 0x1f, pin & 0xff]);
}

export function formatHexBytes(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join(' ');
}

export interface MCoreV15DecodedFrame {
  patch: ParsedSensorPatch | null;
  summary: string;
}

/**
 * Stateful stream decoder for Makeblock mCore v1.5 `FF 55 ... 0D 0A` responses.
 */
export class MCoreV15FrameParser {
  private buffer: number[] = [];
  private batteryPack: BatteryPackId = '4aa_alkaline';
  private dividerRatio = 2.0;

  setBatteryConfig(pack: BatteryPackId, dividerRatio: number) {
    this.batteryPack = pack;
    this.dividerRatio = Number.isFinite(dividerRatio) && dividerRatio > 0 ? dividerRatio : 2.0;
  }

  reset() {
    this.buffer = [];
  }

  push(chunk: Uint8Array): MCoreV15DecodedFrame[] {
    for (let i = 0; i < chunk.length; i++) {
      this.buffer.push(chunk[i]);
    }
    if (this.buffer.length > 512) {
      this.buffer = this.buffer.slice(-256);
    }

    const results: MCoreV15DecodedFrame[] = [];

    while (this.buffer.length >= 4) {
      const headerIdx = this.findHeader();
      if (headerIdx < 0) {
        // Keep trailing 0xFF in case 0x55 arrives in the next chunk
        this.buffer =
          this.buffer[this.buffer.length - 1] === 0xff ? [0xff] : [];
        break;
      }
      if (headerIdx > 0) {
        this.buffer = this.buffer.slice(headerIdx);
      }
      if (this.buffer.length < 4) break;

      // Command ACK frame: FF 55 0D 0A
      if (this.buffer[2] === 0x0d && this.buffer[3] === 0x0a) {
        this.buffer = this.buffer.slice(4);
        continue;
      }

      const extId = this.buffer[2];
      const dataType = this.buffer[3];

      let payloadLen = 0;
      if (dataType === 1) {
        payloadLen = 1; // uint8
      } else if (dataType === 2 || dataType === 5) {
        payloadLen = 4; // float32 LE
      } else if (dataType === 3) {
        payloadLen = 2; // int16 LE
      } else if (dataType === 4) {
        if (this.buffer.length < 5) break;
        payloadLen = 1 + this.buffer[4]; // length byte + ASCII string
      } else {
        // Unknown type byte — advance past header to re-sync
        this.buffer = this.buffer.slice(2);
        continue;
      }

      const frameLen = 4 + payloadLen + 2; // header(2) + extId + type + payload + CRLF(2)
      if (this.buffer.length < frameLen) {
        break;
      }

      const hasCrLf =
        this.buffer[frameLen - 2] === 0x0d && this.buffer[frameLen - 1] === 0x0a;
      if (!hasCrLf) {
        this.buffer = this.buffer.slice(2);
        continue;
      }

      const frame = new Uint8Array(this.buffer.slice(0, frameLen));
      this.buffer = this.buffer.slice(frameLen);

      const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
      let numValue: number | null = null;
      let strValue: string | null = null;

      if (dataType === 1) {
        numValue = view.getUint8(4);
      } else if (dataType === 2 || dataType === 5) {
        numValue = view.getFloat32(4, true);
      } else if (dataType === 3) {
        numValue = view.getInt16(4, true);
      } else if (dataType === 4) {
        const strLen = frame[4];
        strValue = new TextDecoder().decode(frame.slice(5, 5 + strLen));
      }

      const patch = this.mapResponseToPatch(extId, numValue, strValue);
      results.push({
        patch,
        summary: `FF55[${extId.toString(16)}] ${strValue ?? (numValue !== null ? numValue.toFixed(2) : '?')}`,
      });
    }

    return results;
  }

  private findHeader(): number {
    for (let i = 0; i < this.buffer.length - 1; i++) {
      if (this.buffer[i] === 0xff && this.buffer[i + 1] === 0x55) {
        return i;
      }
    }
    return -1;
  }

  private mapResponseToPatch(
    extId: number,
    numValue: number | null,
    strValue: string | null,
  ): ParsedSensorPatch | null {
    if (extId === MCORE_EXT_VERSION) {
      return {
        handshake: strValue ? `mCore v1.5 (${strValue.trim()})` : 'mCore v1.5',
        pong: true,
      };
    }
    if (extId === MCORE_EXT_PING) {
      return { pong: true };
    }
    if (numValue === null || !Number.isFinite(numValue)) return null;

    if (extId === MCORE_EXT_ULTRASONIC) {
      // Makeblock ultrasonic returns 400 when out of range
      return {
        distance: numValue <= 0 || numValue >= 399 ? null : Math.round(numValue),
      };
    }
    if (extId === MCORE_EXT_LIGHT) {
      const pct = Math.round(Math.max(0, Math.min(100, (numValue / 1023) * 100)));
      return { light: pct };
    }
    if (extId === MCORE_EXT_TEMP) {
      return numValue <= -99 || numValue > 120 ? null : { temperature: numValue };
    }
    if (extId === MCORE_EXT_HUM) {
      return numValue < 0 || numValue > 100
        ? null
        : { humidity: Math.round(numValue) };
    }
    if (extId === MCORE_EXT_ANALOG) {
      const clampedAdc = Math.max(0, Math.min(1023, numValue));
      const voltage = Number((((clampedAdc / 1023) * 5.0) * this.dividerRatio).toFixed(2));
      return {
        voltage,
        battery: voltageToCapacityPct(voltage, this.batteryPack),
      };
    }
    return null;
  }
}
