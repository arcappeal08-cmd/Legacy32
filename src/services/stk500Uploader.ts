export interface ParsedIntelHex {
  image: Uint8Array;
  byteCount: number;
  pageCount: number;
  startAddress: number;
}

export interface Stk500UploadOptions {
  baudRate?: number;
  verify?: boolean;
  onProgress?: (pct: number, phase: string) => void;
  onLog?: (line: string) => void;
}

export interface Stk500UploadResult {
  signature: string;
  chipName: string;
  bytesWritten: number;
  pagesWritten: number;
  elapsedMs: number;
}

const STK_OK = 0x10;
const STK_INSYNC = 0x14;
const CRC_EOP = 0x20;
const STK_GET_SYNC = 0x30;
const STK_ENTER_PROGMODE = 0x50;
const STK_LEAVE_PROGMODE = 0x51;
const STK_LOAD_ADDRESS = 0x55;
const STK_PROG_PAGE = 0x64;
const STK_READ_PAGE = 0x74;
const STK_READ_SIGN = 0x75;

const ATMEGA328P_PAGE_SIZE = 128;

/**
 * Parses an Intel HEX string into a flat contiguous flash byte buffer padded to 128-byte pages.
 */
export function parseIntelHex(hexText: string): ParsedIntelHex {
  const lines = hexText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) {
    throw new Error('HEX file is empty.');
  }

  let upperAddr = 0;
  let minAddr = Infinity;
  let maxAddr = 0;
  let dataByteCount = 0;
  let sawEof = false;
  const sparse = new Map<number, number>();

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const line = lines[lineIdx];
    if (!line.startsWith(':')) {
      throw new Error(`Invalid Intel HEX syntax at line ${lineIdx + 1}.`);
    }
    const rawHex = line.slice(1);
    if (rawHex.length < 10 || rawHex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(rawHex)) {
      throw new Error(`Malformed HEX record at line ${lineIdx + 1}.`);
    }

    const bytes = new Uint8Array(rawHex.length / 2);
    let checksumSum = 0;
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = parseInt(rawHex.slice(i * 2, i * 2 + 2), 16);
      checksumSum += bytes[i];
    }
    if ((checksumSum & 0xff) !== 0) {
      throw new Error(`Checksum mismatch at HEX line ${lineIdx + 1}.`);
    }

    const byteCount = bytes[0];
    const addr16 = (bytes[1] << 8) | bytes[2];
    const recordType = bytes[3];
    if (bytes.length !== byteCount + 5) {
      throw new Error(`Record length mismatch at HEX line ${lineIdx + 1}.`);
    }

    if (recordType === 0x00) {
      const base = upperAddr + addr16;
      for (let i = 0; i < byteCount; i++) {
        const abs = base + i;
        if (abs > 32768) {
          throw new Error(`Program exceeds ATmega328P 32KB flash limit at 0x${abs.toString(16)}.`);
        }
        sparse.set(abs, bytes[4 + i]);
        if (abs < minAddr) minAddr = abs;
        if (abs + 1 > maxAddr) maxAddr = abs + 1;
        dataByteCount++;
      }
    } else if (recordType === 0x01) {
      sawEof = true;
      break;
    } else if (recordType === 0x02) {
      upperAddr = ((bytes[4] << 8) | bytes[5]) << 4;
    } else if (recordType === 0x04) {
      upperAddr = ((bytes[4] << 8) | bytes[5]) << 16;
    }
  }

  if (!sawEof || dataByteCount === 0) {
    throw new Error('No flash payload found in Intel HEX file.');
  }

  const startAddress = Math.floor(minAddr / ATMEGA328P_PAGE_SIZE) * ATMEGA328P_PAGE_SIZE;
  const totalSpan = maxAddr - startAddress;
  const pageCount = Math.ceil(totalSpan / ATMEGA328P_PAGE_SIZE);
  const image = new Uint8Array(pageCount * ATMEGA328P_PAGE_SIZE);
  image.fill(0xff);

  for (const [addr, val] of sparse.entries()) {
    image[addr - startAddress] = val;
  }

  return {
    image,
    byteCount: dataByteCount,
    pageCount,
    startAddress,
  };
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, ms));
}

class SerialByteStream {
  private reader: ReadableStreamDefaultReader<Uint8Array>;
  private queue: number[] = [];
  private closed = false;
  private loopPromise: Promise<void>;

  constructor(readable: ReadableStream<Uint8Array>) {
    this.reader = readable.getReader();
    this.loopPromise = this.pump();
  }

  private async pump() {
    try {
      while (!this.closed) {
        const { value, done } = await this.reader.read();
        if (done) break;
        if (value) {
          for (let i = 0; i < value.length; i++) {
            this.queue.push(value[i]);
          }
        }
      }
    } catch {
      // Cancelled or closed during cleanup
    }
  }

  flush() {
    this.queue = [];
  }

  async readExact(count: number, timeoutMs: number): Promise<Uint8Array> {
    const deadline = performance.now() + timeoutMs;
    while (this.queue.length < count) {
      if (performance.now() > deadline) {
        throw new Error(`Bootloader response timeout (expected ${count} bytes, got ${this.queue.length}).`);
      }
      await sleep(8);
    }
    return new Uint8Array(this.queue.splice(0, count));
  }

  async dispose() {
    this.closed = true;
    try {
      await this.reader.cancel();
    } catch {
      // Ignore
    }
    try {
      this.reader.releaseLock();
    } catch {
      // Ignore
    }
    await this.loopPromise.catch(() => {});
  }
}

async function stkTransact(
  writer: WritableStreamDefaultWriter<Uint8Array>,
  stream: SerialByteStream,
  command: Uint8Array,
  extraBytes = 0,
  timeoutMs = 700,
): Promise<Uint8Array> {
  stream.flush();
  await writer.write(command);
  const resp = await stream.readExact(2 + extraBytes, timeoutMs);
  if (resp[0] !== STK_INSYNC || resp[resp.length - 1] !== STK_OK) {
    throw new Error(
      `STK500 protocol error: received [${Array.from(resp)
        .map((b) => `0x${b.toString(16).padStart(2, '0')}`)
        .join(' ')}]`,
    );
  }
  return resp.slice(1, 1 + extraBytes);
}

/**
 * Flashes a compiled Intel HEX firmware image to a Makeblock mCore / Arduino Uno (ATmega328P)
 * over Web Serial using the STK500v1 Optiboot bootloader protocol.
 */
export async function flashHexViaWebSerial(
  hexText: string,
  options: Stk500UploadOptions = {},
): Promise<Stk500UploadResult> {
  if (typeof navigator === 'undefined' || !('serial' in navigator) || !navigator.serial) {
    throw new Error('Web Serial API unavailable. Open Mosaico in Chrome or Edge over HTTPS.');
  }

  const { baudRate = 115200, verify = true, onProgress, onLog } = options;
  const log = (msg: string) => onLog?.(msg);
  const progress = (pct: number, phase: string) => onProgress?.(pct, phase);

  const parsed = parseIntelHex(hexText);
  log(
    `Parsed Intel HEX: ${parsed.byteCount} bytes across ${parsed.pageCount} flash pages (start 0x${parsed.startAddress
      .toString(16)
      .padStart(4, '0')}).`,
  );

  progress(4, 'Select USB Serial port');
  const port = await navigator.serial.requestPort();
  const startedAt = performance.now();

  let writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
  let stream: SerialByteStream | null = null;

  try {
    progress(8, `Opening port @ ${baudRate} baud`);
    await port.open({ baudRate });
    if (!port.readable || !port.writable) {
      throw new Error('Selected serial port does not expose readable/writable streams.');
    }

    writer = port.writable.getWriter();
    stream = new SerialByteStream(port.readable);

    // Hardware DTR/RTS pulse to reset ATmega328P into Optiboot bootloader
    progress(12, 'Resetting mCore into Optiboot');
    log('Pulsing DTR/RTS to trigger ATmega328P bootloader reset...');
    try {
      if (port.setSignals) {
        await port.setSignals({ dataTerminalReady: false, requestToSend: false });
        await sleep(220);
        await port.setSignals({ dataTerminalReady: true, requestToSend: true });
        await sleep(60);
      } else {
        log('Warning: port.setSignals unsupported by adapter; attempting sync directly.');
      }
    } catch {
      log('Warning: port.setSignals unsupported by adapter; attempting sync directly.');
    }

    stream.flush();

    // Sync with STK_GET_SYNC
    progress(18, 'Syncing with bootloader');
    let synced = false;
    for (let attempt = 1; attempt <= 10; attempt++) {
      try {
        await stkTransact(writer, stream, new Uint8Array([STK_GET_SYNC, CRC_EOP]), 0, 260);
        synced = true;
        log(`Optiboot synced on attempt ${attempt}.`);
        break;
      } catch {
        await sleep(80);
      }
    }
    if (!synced) {
      throw new Error(
        'Failed to sync with bootloader. Make sure the Bluetooth/2.4G module is unplugged from pins 0/1 during USB upload.',
      );
    }

    // Read silicon signature
    const sigBytes = await stkTransact(
      writer,
      stream,
      new Uint8Array([STK_READ_SIGN, CRC_EOP]),
      3,
      500,
    );
    const sigHex = Array.from(sigBytes)
      .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
      .join(' ');
    const chipName =
      sigHex === '1E 95 0F'
        ? 'ATmega328P (Arduino Uno / mCore)'
        : sigHex === '1E 95 14'
          ? 'ATmega328'
          : `AVR (${sigHex})`;
    log(`Device signature: ${sigHex} -> ${chipName}`);

    // Enter programming mode
    await stkTransact(writer, stream, new Uint8Array([STK_ENTER_PROGMODE, CRC_EOP]), 0, 500);

    // Program 128-byte flash pages
    for (let pageIdx = 0; pageIdx < parsed.pageCount; pageIdx++) {
      const byteAddr = parsed.startAddress + pageIdx * ATMEGA328P_PAGE_SIZE;
      const wordAddr = byteAddr >> 1;
      const addrLo = wordAddr & 0xff;
      const addrHi = (wordAddr >> 8) & 0xff;

      await stkTransact(
        writer,
        stream,
        new Uint8Array([STK_LOAD_ADDRESS, addrLo, addrHi, CRC_EOP]),
        0,
        500,
      );

      const pageSlice = parsed.image.subarray(
        pageIdx * ATMEGA328P_PAGE_SIZE,
        (pageIdx + 1) * ATMEGA328P_PAGE_SIZE,
      );
      const progCmd = new Uint8Array(4 + ATMEGA328P_PAGE_SIZE + 1);
      progCmd[0] = STK_PROG_PAGE;
      progCmd[1] = (ATMEGA328P_PAGE_SIZE >> 8) & 0xff;
      progCmd[2] = ATMEGA328P_PAGE_SIZE & 0xff;
      progCmd[3] = 0x46; // 'F' Flash
      progCmd.set(pageSlice, 4);
      progCmd[progCmd.length - 1] = CRC_EOP;

      await stkTransact(writer, stream, progCmd, 0, 900);

      const pct = Math.round(22 + ((pageIdx + 1) / parsed.pageCount) * (verify ? 46 : 74));
      progress(pct, `Writing page ${pageIdx + 1}/${parsed.pageCount}`);
    }
    log(`Wrote ${parsed.pageCount} pages (${parsed.image.length} bytes).`);

    // Optional flash verification pass
    if (verify) {
      for (let pageIdx = 0; pageIdx < parsed.pageCount; pageIdx++) {
        const byteAddr = parsed.startAddress + pageIdx * ATMEGA328P_PAGE_SIZE;
        const wordAddr = byteAddr >> 1;
        await stkTransact(
          writer,
          stream,
          new Uint8Array([STK_LOAD_ADDRESS, wordAddr & 0xff, (wordAddr >> 8) & 0xff, CRC_EOP]),
          0,
          500,
        );

        const readBack = await stkTransact(
          writer,
          stream,
          new Uint8Array([
            STK_READ_PAGE,
            (ATMEGA328P_PAGE_SIZE >> 8) & 0xff,
            ATMEGA328P_PAGE_SIZE & 0xff,
            0x46,
            CRC_EOP,
          ]),
          ATMEGA328P_PAGE_SIZE,
          800,
        );

        const expected = parsed.image.subarray(
          pageIdx * ATMEGA328P_PAGE_SIZE,
          (pageIdx + 1) * ATMEGA328P_PAGE_SIZE,
        );
        for (let i = 0; i < ATMEGA328P_PAGE_SIZE; i++) {
          if (readBack[i] !== expected[i]) {
            throw new Error(
              `Verification failed at byte 0x${(byteAddr + i).toString(16)} (expected 0x${expected[i].toString(
                16,
              )}, read 0x${readBack[i].toString(16)}).`,
            );
          }
        }
        const pct = Math.round(68 + ((pageIdx + 1) / parsed.pageCount) * 28);
        progress(pct, `Verifying page ${pageIdx + 1}/${parsed.pageCount}`);
      }
      log('Flash verification passed 100%.');
    }

    await stkTransact(writer, stream, new Uint8Array([STK_LEAVE_PROGMODE, CRC_EOP]), 0, 500);
    progress(100, 'Upload complete');
    const elapsedMs = Math.round(performance.now() - startedAt);
    log(`Upload complete in ${(elapsedMs / 1000).toFixed(2)}s. Board resetting into sketch.`);

    return {
      signature: sigHex,
      chipName,
      bytesWritten: parsed.byteCount,
      pagesWritten: parsed.pageCount,
      elapsedMs,
    };
  } finally {
    if (stream) {
      await stream.dispose();
    }
    if (writer) {
      try {
        writer.releaseLock();
      } catch {
        // Ignore
      }
    }
    try {
      await port.close();
    } catch {
      // Ignore
    }
  }
}
