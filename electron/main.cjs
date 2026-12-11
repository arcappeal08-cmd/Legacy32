const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');

// Ensure Web Bluetooth & Web Serial flags are active in Chromium/Electron
app.commandLine.appendSwitch('enable-experimental-web-platform-features');
app.commandLine.appendSwitch('enable-web-bluetooth');

let mainWindow = null;
let pendingBleCallback = null;
let pendingSerialCallback = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 680,
    minHeight: 480,
    backgroundColor: '#09090A',
    autoHideMenuBar: true,
    title: 'Mosaico BLE — Rover Controller',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  const ses = mainWindow.webContents.session;

  // Grant Bluetooth, Serial, and Gamepad/HID permissions cleanly
  ses.setPermissionCheckHandler((_webContents, permission) => {
    if (['bluetooth', 'serial', 'hid', 'usb'].includes(permission)) {
      return true;
    }
    return false;
  });

  ses.setDevicePermissionHandler((details) => {
    if (['bluetooth', 'serial', 'hid', 'usb'].includes(details.deviceType)) {
      return true;
    }
    return false;
  });

  // Bridge Chromium Web Bluetooth device discovery to the React UI
  mainWindow.webContents.on('select-bluetooth-device', (event, deviceList, callback) => {
    event.preventDefault();
    pendingBleCallback = callback;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(
        'electron:ble-devices',
        deviceList.map((d) => ({
          deviceId: d.deviceId,
          deviceName: d.deviceName || 'Unnamed BLE Device',
        })),
      );
    }
  });

  // Bridge Chromium Web Serial port discovery to the React UI
  ses.on('select-serial-port', (event, portList, _webContents, callback) => {
    event.preventDefault();
    pendingSerialCallback = callback;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(
        'electron:serial-ports',
        portList.map((p) => ({
          portId: p.portId,
          portName: p.portName,
          displayName: p.displayName || p.portName,
          vendorId: p.vendorId || '',
          productId: p.productId || '',
        })),
      );
    }
  });

  const devUrl = process.env.ELECTRON_DEV_URL;
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    if (pendingBleCallback) {
      pendingBleCallback('');
      pendingBleCallback = null;
    }
    if (pendingSerialCallback) {
      pendingSerialCallback('');
      pendingSerialCallback = null;
    }
    mainWindow = null;
  });
}

ipcMain.on('electron:select-ble-device', (_event, deviceId) => {
  if (pendingBleCallback) {
    const cb = pendingBleCallback;
    pendingBleCallback = null;
    cb(deviceId || '');
  }
});

ipcMain.on('electron:select-serial-port', (_event, portId) => {
  if (pendingSerialCallback) {
    const cb = pendingSerialCallback;
    pendingSerialCallback = null;
    cb(portId || '');
  }
});

ipcMain.handle('electron:get-app-info', () => ({
  platform: process.platform,
  electron: process.versions.electron,
  chrome: process.versions.chrome,
  version: app.getVersion(),
}));

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
