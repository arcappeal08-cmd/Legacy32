export interface ElectronBleDevice {
  deviceId: string;
  deviceName: string;
}

export interface ElectronSerialPort {
  portId: string;
  portName: string;
  displayName: string;
  vendorId: string;
  productId: string;
}

export interface ElectronAppInfo {
  platform: string;
  electron: string;
  chrome: string;
  version: string;
}

export interface ElectronBridge {
  isElectron: boolean;
  getAppInfo: () => Promise<ElectronAppInfo>;
  onBleDevices: (callback: (devices: ElectronBleDevice[]) => void) => () => void;
  selectBleDevice: (deviceId: string) => void;
  onSerialPorts: (callback: (ports: ElectronSerialPort[]) => void) => () => void;
  selectSerialPort: (portId: string) => void;
}

declare global {
  interface Window {
    electronAPI?: ElectronBridge;
  }
}
