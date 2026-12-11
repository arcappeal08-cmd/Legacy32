export type SensorKey =
  | 'distance'
  | 'temperature'
  | 'humidity'
  | 'light'
  | 'motors'
  | 'speed'
  | 'battery';

export type GaugeStyle = 'arc' | 'bar' | 'matrix' | 'spark' | 'battery';

export type ColorMode = 'dark' | 'light';

export type ControlMode = 'joycon' | 'sticks' | 'dpad';

export type JoyConDriveStyle = 'arcade' | 'tank';

export type ThemeId =
  | 'obsidian'
  | 'field'
  | 'phosphor'
  | 'joycon'
  | 'midnight'
  | 'retro90s';

export type TransportMode = 'ble' | 'serial';

export type LayoutPreset = 'mcore' | 'balanced' | 'telemetry' | 'drive';

export type BleProfileId = 'makeblock_le' | 'nus' | 'hm10' | 'standard' | 'custom';

export type PacketFormat = 'auto' | 'mcore_v15' | 'mcore' | 'json' | 'kv' | 'csv';

export type CommandFormat = 'mcore_v15' | 'mcore' | 'vector_kv' | 'json' | 'char';

export type BatteryPackId =
  | '4aa_alkaline'
  | '4aa_nimh'
  | '2s_lipo'
  | '6aa_alkaline'
  | '1s_lipo';

export const BATTERY_PACK_META: Record<
  BatteryPackId,
  {
    name: string;
    shortLabel: string;
    cells: number;
    minV: number;
    maxV: number;
    nominalV: number;
    warnV: number;
  }
> = {
  '4aa_alkaline': {
    name: '4×AA Alkaline (mCore)',
    shortLabel: '4×AA Alk',
    cells: 4,
    minV: 4.4,
    maxV: 6.4,
    nominalV: 6.0,
    warnV: 4.8,
  },
  '4aa_nimh': {
    name: '4×AA NiMH Rechargeable',
    shortLabel: '4×AA NiMH',
    cells: 4,
    minV: 4.0,
    maxV: 5.6,
    nominalV: 4.8,
    warnV: 4.3,
  },
  '2s_lipo': {
    name: '2S Li-Ion / 18650',
    shortLabel: '2S Li-Ion',
    cells: 2,
    minV: 6.0,
    maxV: 8.4,
    nominalV: 7.4,
    warnV: 6.6,
  },
  '6aa_alkaline': {
    name: '6×AA Alkaline',
    shortLabel: '6×AA Alk',
    cells: 6,
    minV: 6.6,
    maxV: 9.6,
    nominalV: 9.0,
    warnV: 7.2,
  },
  '1s_lipo': {
    name: '1S LiPo (3.7V)',
    shortLabel: '1S LiPo',
    cells: 1,
    minV: 3.0,
    maxV: 4.2,
    nominalV: 3.7,
    warnV: 3.3,
  },
};

export type LinkConnectionState =
  | 'disconnected'
  | 'scanning'
  | 'connecting'
  | 'connected'
  | 'error';

export interface GaugeConfig {
  id: SensorKey;
  label: string;
  shortLabel: string;
  order: number;
  span: 1 | 2;
  style: GaugeStyle;
  visible: boolean;
  min: number;
  max: number;
  warnLow?: number;
  warnHigh?: number;
}

export interface UnitPreferences {
  temp: 'C' | 'F';
  distance: 'cm' | 'm';
  speed: 'kmh' | 'ms';
}

export interface BleProtocolConfig {
  profile: BleProfileId;
  serviceUuid: string;
  rxCharUuid: string;
  txCharUuid: string;
  packetFormat: PacketFormat;
  commandFormat: CommandFormat;
  acceptAllDevices: boolean;
  namePrefix: string;
}

export interface MCoreConfig {
  autoSpeed: number;
  autoThresholdCm: number;
  blockForward: boolean;
  muted: boolean;
  ultrasonicPort: 1 | 2 | 3 | 4;
  dhtPort: 1 | 2 | 3 | 4;
  batteryPack: BatteryPackId;
  batteryAnalogPin: number;
  batteryDividerRatio: number;
  leftMotorPct: number;
  rightMotorPct: number;
  minMotorPwm: number;
  swapMotors: boolean;
}

export interface ControllerSettings {
  theme: ThemeId;
  colorMode: ColorMode;
  transport: TransportMode;
  baudRate: number;
  controlMode: ControlMode;
  joyConStyle: JoyConDriveStyle;
  hapticsEnabled: boolean;
  audioClickEnabled: boolean;
  springReturnThrottle: boolean;
  springReturnSteering: boolean;
  invertThrottle: boolean;
  speedLimitPct: 25 | 60 | 100;
  units: UnitPreferences;
  ble: BleProtocolConfig;
  mcore: MCoreConfig;
  gauges: GaugeConfig[];
}

export interface TelemetryData {
  temperature: number | null;
  humidity: number | null;
  distance: number | null;
  light: number | null;
  motorL: number | null;
  motorR: number | null;
  motors: number | null; // derived magnitude 0..100% of max PWM
  speed: number | null;
  battery: number | null;
  voltage: number | null;
  autoMode: boolean | null;
  handshake: string | null;
  pingMs: number | null;
  lastPacketAt: number | null;
  packetCount: number;
  rxBytes: number;
  history: Record<SensorKey, number[]>;
}

export interface DiscoveredCharacteristic {
  serviceUuid: string;
  uuid: string;
  properties: {
    read: boolean;
    write: boolean;
    writeWithoutResponse: boolean;
    notify: boolean;
    indicate: boolean;
  };
}

export interface BleLogEntry {
  id: number;
  timestamp: number;
  direction: 'rx' | 'tx' | 'sys';
  text: string;
}

export interface TelemetryRow {
  timestamp: string;
  distanceCm: number | null;
  temperatureC: number | null;
  humidityPct: number | null;
  lightPct: number | null;
  motorL: number | null;
  motorR: number | null;
  autoMode: boolean | null;
  speed: number | null;
  batteryPct: number | null;
  voltageV: number | null;
}

export const THEME_META: Record<
  ThemeId,
  { name: string; subtitle: string; swatch: string }
> = {
  obsidian: {
    name: 'Obsidian',
    subtitle: 'Monochrome matte',
    swatch: '#F4F4F2',
  },
  field: {
    name: 'TE Field',
    subtitle: 'Slate & signal orange',
    swatch: '#FF5A1F',
  },
  phosphor: {
    name: 'Phosphor',
    subtitle: 'Scope emerald',
    swatch: '#34D399',
  },
  joycon: {
    name: 'Arcade Duo',
    subtitle: 'Crimson & cyan grips',
    swatch: '#00C8FF',
  },
  midnight: {
    name: 'Midnight Blue',
    subtitle: 'Deep navy & ice blue',
    swatch: '#38BDF8',
  },
  retro90s: {
    name: 'Old 90s',
    subtitle: 'DMG plum & laser teal',
    swatch: '#2CE6C8',
  },
};

export const BLE_PROFILES: Record<
  BleProfileId,
  {
    name: string;
    subtitle: string;
    serviceUuid: string;
    rxCharUuid: string;
    txCharUuid: string;
  }
> = {
  makeblock_le: {
    name: 'Makeblock mCore v1.5 (Makeblock_LE)',
    subtitle: 'Service 0xFFE1 · RX 0xFFE2 · TX 0xFFE3',
    serviceUuid: '0000ffe1-0000-1000-8000-00805f9b34fb',
    rxCharUuid: '0000ffe2-0000-1000-8000-00805f9b34fb',
    txCharUuid: '0000ffe3-0000-1000-8000-00805f9b34fb',
  },
  nus: {
    name: 'Nordic UART (ESP32 / BLE)',
    subtitle: '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
    serviceUuid: '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
    txCharUuid: '6e400002-b5a3-f393-e0a9-e50e24dcca9e',
    rxCharUuid: '6e400003-b5a3-f393-e0a9-e50e24dcca9e',
  },
  hm10: {
    name: 'HM-10 / AT-09 BLE UART',
    subtitle: '0000ffe0-0000-1000-8000-00805f9b34fb',
    serviceUuid: '0000ffe0-0000-1000-8000-00805f9b34fb',
    txCharUuid: '0000ffe1-0000-1000-8000-00805f9b34fb',
    rxCharUuid: '0000ffe1-0000-1000-8000-00805f9b34fb',
  },
  standard: {
    name: 'Standard Env + Battery GATT',
    subtitle: '0x181A Environmental · 0x180F Battery',
    serviceUuid: '0000181a-0000-1000-8000-00805f9b34fb',
    rxCharUuid: '00002a6e-0000-1000-8000-00805f9b34fb',
    txCharUuid: '6e400002-b5a3-f393-e0a9-e50e24dcca9e',
  },
  custom: {
    name: 'Custom UUIDs',
    subtitle: 'Define custom service & characteristics',
    serviceUuid: '',
    rxCharUuid: '',
    txCharUuid: '',
  },
};

export const DEFAULT_GAUGES: GaugeConfig[] = [
  {
    id: 'distance',
    label: 'Ultrasonic',
    shortLabel: 'DST',
    order: 0,
    span: 1,
    style: 'arc',
    visible: true,
    min: 0,
    max: 140,
    warnLow: 15,
  },
  {
    id: 'temperature',
    label: 'Temperature',
    shortLabel: 'TMP',
    order: 1,
    span: 1,
    style: 'matrix',
    visible: true,
    min: 0,
    max: 50,
    warnHigh: 45,
  },
  {
    id: 'humidity',
    label: 'Humidity',
    shortLabel: 'HUM',
    order: 2,
    span: 1,
    style: 'spark',
    visible: true,
    min: 0,
    max: 100,
  },
  {
    id: 'light',
    label: 'Light Level',
    shortLabel: 'LDR',
    order: 3,
    span: 1,
    style: 'bar',
    visible: true,
    min: 0,
    max: 100,
  },
  {
    id: 'motors',
    label: 'M1 / M2 Drive',
    shortLabel: 'PWM',
    order: 4,
    span: 1,
    style: 'bar',
    visible: true,
    min: 0,
    max: 100,
  },
  {
    id: 'battery',
    label: 'Battery Level',
    shortLabel: 'BAT',
    order: 5,
    span: 1,
    style: 'battery',
    visible: true,
    min: 0,
    max: 100,
    warnLow: 20,
  },
  {
    id: 'speed',
    label: 'Ground Speed',
    shortLabel: 'SPD',
    order: 6,
    span: 1,
    style: 'arc',
    visible: false,
    min: 0,
    max: 30,
  },
];

export const DEFAULT_SETTINGS: ControllerSettings = {
  theme: 'obsidian',
  colorMode: 'dark',
  transport: 'ble',
  baudRate: 115200,
  controlMode: 'joycon',
  joyConStyle: 'arcade',
  hapticsEnabled: true,
  audioClickEnabled: false,
  springReturnThrottle: true,
  springReturnSteering: true,
  invertThrottle: false,
  speedLimitPct: 60,
  units: {
    temp: 'C',
    distance: 'cm',
    speed: 'kmh',
  },
  ble: {
    profile: 'hm10',
    serviceUuid: BLE_PROFILES.hm10.serviceUuid,
    rxCharUuid: BLE_PROFILES.hm10.rxCharUuid,
    txCharUuid: BLE_PROFILES.hm10.txCharUuid,
    packetFormat: 'auto',
    commandFormat: 'mcore',
    acceptAllDevices: true,
    namePrefix: '',
  },
  mcore: {
    autoSpeed: 150,
    autoThresholdCm: 25,
    blockForward: true,
    muted: false,
    ultrasonicPort: 3,
    dhtPort: 2,
    batteryPack: '4aa_alkaline',
    batteryAnalogPin: -1,
    batteryDividerRatio: 2.0,
    leftMotorPct: 100,
    rightMotorPct: 100,
    minMotorPwm: 0,
    swapMotors: false,
  },
  gauges: DEFAULT_GAUGES,
};

export const INITIAL_TELEMETRY: TelemetryData = {
  temperature: null,
  humidity: null,
  distance: null,
  light: null,
  motorL: null,
  motorR: null,
  motors: null,
  speed: null,
  battery: null,
  voltage: null,
  autoMode: null,
  handshake: null,
  pingMs: null,
  lastPacketAt: null,
  packetCount: 0,
  rxBytes: 0,
  history: {
    distance: [],
    temperature: [],
    humidity: [],
    light: [],
    motors: [],
    speed: [],
    battery: [],
  },
};
