import React, { useEffect, useState } from 'react';
import { Bluetooth, Usb, X } from 'lucide-react';
import { ElectronBleDevice, ElectronSerialPort } from '../types/electron';
import { HapticPattern } from '../utils/haptics';

interface ElectronDevicePickerProps {
  onHaptic: (kind: HapticPattern) => void;
}

export const ElectronDevicePicker: React.FC<ElectronDevicePickerProps> = ({
  onHaptic,
}) => {
  const [bleDevices, setBleDevices] = useState<ElectronBleDevice[] | null>(null);
  const [serialPorts, setSerialPorts] = useState<ElectronSerialPort[] | null>(null);

  useEffect(() => {
    const api = window.electronAPI;
    if (!api?.isElectron) return;

    const unsubBle = api.onBleDevices((devices) => {
      setBleDevices(devices);
    });
    const unsubSerial = api.onSerialPorts((ports) => {
      setSerialPorts(ports);
    });

    return () => {
      unsubBle();
      unsubSerial();
    };
  }, []);

  if (!bleDevices && !serialPorts) return null;

  const cancelBle = () => {
    onHaptic('tick');
    setBleDevices(null);
    window.electronAPI?.selectBleDevice('');
  };

  const cancelSerial = () => {
    onHaptic('tick');
    setSerialPorts(null);
    window.electronAPI?.selectSerialPort('');
  };

  return (
    <div className="modal-backdrop-in fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="modal-panel-in w-full max-w-md rounded-md bg-[var(--bg-panel)] border border-[var(--border-strong)] shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            {bleDevices ? (
              <Bluetooth className="w-4 h-4 text-[var(--accent)]" />
            ) : (
              <Usb className="w-4 h-4 text-[var(--accent)]" />
            )}
            <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
              {bleDevices ? 'Select Bluetooth Device' : 'Select USB Serial Port'}
            </h2>
          </div>

          <button
            type="button"
            onClick={bleDevices ? cancelBle : cancelSerial}
            aria-label="Cancel selection"
            className="min-h-[34px] min-w-[34px] rounded flex items-center justify-center bg-[var(--bg-control)] border border-[var(--border-subtle)] text-[var(--ink-primary)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 max-h-72 overflow-y-auto space-y-1.5">
          {bleDevices &&
            (bleDevices.length === 0 ? (
              <div className="py-6 text-center font-mono text-xs text-[var(--ink-muted)]">
                Scanning for Bluetooth LE devices...
              </div>
            ) : (
              bleDevices.map((dev) => (
                <button
                  key={dev.deviceId}
                  type="button"
                  onClick={() => {
                    onHaptic('tap');
                    setBleDevices(null);
                    window.electronAPI?.selectBleDevice(dev.deviceId);
                  }}
                  className="w-full p-2.5 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-left flex items-center justify-between gap-2"
                >
                  <span className="text-xs font-medium text-[var(--ink-primary)] truncate">
                    {dev.deviceName}
                  </span>
                  <span className="font-mono text-[10px] text-[var(--ink-muted)] shrink-0">
                    {dev.deviceId.slice(0, 10)}
                  </span>
                </button>
              ))
            ))}

          {serialPorts &&
            (serialPorts.length === 0 ? (
              <div className="py-6 text-center font-mono text-xs text-[var(--ink-muted)]">
                No USB serial ports detected.
              </div>
            ) : (
              serialPorts.map((port) => (
                <button
                  key={port.portId}
                  type="button"
                  onClick={() => {
                    onHaptic('tap');
                    setSerialPorts(null);
                    window.electronAPI?.selectSerialPort(port.portId);
                  }}
                  className="w-full p-2.5 rounded bg-[var(--bg-inset)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-left flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="text-xs font-medium text-[var(--ink-primary)]">
                      {port.displayName}
                    </div>
                    <div className="font-mono text-[10px] text-[var(--ink-muted)]">
                      {port.portName}
                      {port.vendorId ? ` · VID ${port.vendorId}` : ''}
                    </div>
                  </div>
                  <span className="font-mono text-[10px] text-[var(--accent)]">Select</span>
                </button>
              ))
            ))}
        </div>
      </div>
    </div>
  );
};
