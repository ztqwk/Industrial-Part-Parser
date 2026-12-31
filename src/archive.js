// Minimal in-memory ZIP transport for ordinary XLSX packages. No filesystem extraction.
// ZIP64, split archives and encryption are outside this reader's input contract.
import { ParseError } from './parser.js';
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const MiB = 1024 * 1024;
const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let bit = 0; bit < 8; bit++) i = (i >>> 1) ^ (i & 1 ? 0xedb88320 : 0);
  return i >>> 0;
});
function checksum(bytes) {
  let crc = 0xffffffff;
  for (const b of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ b) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}
function check(ok, code = 'badXlsx') {
  if (!ok) throw new ParseError(code);
}

async function inflate(bytes, size) {
  let stream;
  try {
    stream = new DecompressionStream('deflate-raw');
  } catch {
    throw new ParseError('unsupportedBrowser');
  }
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const out = new Uint8Array(size);
  let written = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      check(written + value.length <= out.length, 'fileSize');
      out.set(value, written);
      written += value.length;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  check(written === size);
  return out;
}

export function openZip(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  check(bytes.length <= 10 * MiB, 'fileSize');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = i => view.getUint16(i, true),
    u32 = i => view.getUint32(i, true);
  check(bytes.length >= 22 && u32(0) === 0x04034b50);
  let end = bytes.length - 22;
  while (end >= 0 && end >= bytes.length - 65557 && u32(end) !== 0x06054b50) end--;
  check(end >= 0 && u32(end) === 0x06054b50 && u16(end + 20) + end + 22 === bytes.length);
  const n = u16(end + 10);
  check(!u32(end + 4) && n === u16(end + 8) && n > 0 && n <= 1500);
  let pos = u32(end + 16),
    total = 0;
  check(pos + u32(end + 12) === end);
  const parts = new Map();
  for (let i = 0; i < n; i++) {
    check(pos + 46 <= end && u32(pos) === 0x02014b50);
    const flags = u16(pos + 8),
      method = u16(pos + 10),
      crc = u32(pos + 16);
    const packed = u32(pos + 20),
      size = u32(pos + 24),
      length = u16(pos + 28),
      local = u32(pos + 42);
    total += size;
    check(size <= 20 * MiB && total <= 56 * MiB, 'fileSize');
    check(!(flags & 1) && (method === 0 || method === 8));
    check(local + 30 <= end && u32(local) === 0x04034b50 && u16(local + 8) === method);
    const start = local + 30 + u16(local + 26) + u16(local + 28);
    check(start + packed <= end && pos + 46 + length <= end);
    const name = decoder.decode(bytes.subarray(pos + 46, pos + 46 + length));
    check(!parts.has(name) && !/(?:^|\/)\.\.(?:\/|$)|\\|\0/.test(name));
    check(!/vbaProject\.bin$/i.test(name), 'unsupportedFile');
    parts.set(name, { start, packed, size, method, crc });
    pos += 46 + length + u16(pos + 30) + u16(pos + 32);
  }
  check(pos === end);
  return {
    has: name => parts.has(name),
    async read(name) {
      check(parts.has(name));
      const { start, packed, size, method, crc } = parts.get(name);
      const data = bytes.subarray(start, start + packed);
      const output = method === 8 ? await inflate(data, size) : data;
      check(output.length === size && checksum(output) === crc);
      return decoder.decode(output);
    },
  };
}

// The writer uses STORE so exported files have no runtime compression dependency.
export function zipFiles(files) {
  const parts = [],
    central = [];
  let offset = 0,
    directoryLength = 0;
  function header(size, signature) {
    const h = new DataView(new ArrayBuffer(size));
    h.setUint32(0, signature, true);
    return h;
  }
  for (const [path, content] of Object.entries(files)) {
    const name = encoder.encode(path),
      body = encoder.encode(content);
    check(offset + body.length < 96 * MiB, 'exportSize');
    const crc = checksum(body);
    const local = header(30, 0x04034b50),
      entry = header(46, 0x02014b50);
    const set = (h, index, n) => h.setUint16(index, n, true);
    for (const [h, delta] of [
      [local, 0],
      [entry, 2],
    ]) {
      set(h, 4 + delta, 20);
      set(h, 6 + delta, 0x800);
      set(h, 12 + delta, 0x21); // 1980-01-01
      h.setUint32(14 + delta, crc, true);
      h.setUint32(18 + delta, body.length, true);
      h.setUint32(22 + delta, body.length, true);
      set(h, 26 + delta, name.length);
    }
    set(entry, 4, 20);
    entry.setUint32(42, offset, true);
    offset += 30 + name.length + body.length;
    directoryLength += 46 + name.length;
    parts.push(local.buffer, name, body);
    central.push(entry.buffer, name);
  }
  const end = header(22, 0x06054b50);
  end.setUint16(8, central.length / 2, true);
  end.setUint16(10, central.length / 2, true);
  end.setUint32(12, directoryLength, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end.buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
