// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A micro:bit's .hex for its USB drive (#6646's phase 4): MicroPython's firmware for the micro:bit v2
// (core/microbit-firmware.js) with a node's program and its folder's files written into its file system, as the
// micro:bit's own editors do (the micro:bit Foundation's microbit-fs, MIT: its format, not its code). The firmware's
// flash-regions table (a 4 KiB page ending with its two magic words, its header and its rows: the SoftDevice's, MicroPython's,
// the file system's) says where the file system is; a file is a chain of 128-byte chunks from the file system's start (a
// marker: 0xFE a file's first, else the index of the chunk before; 126 bytes; the next chunk's index, 0xFF the last),
// its first chunk's data its length's end in its last chunk, its name's length and its name; the file system's last
// page marked as MicroPython's persistent page (0xFD). The .hex is the firmware's records as they are, then the chunks'.
//
//   const r = microbitHex(firmwareText, [{ name: 'main.py', data: bytes }])   // { hex, used, size } or throws
//   readMicrobitFiles(hex) -> [{ name, data }]
//
// Isomorphic ES module, no DOM, no imports.

const FLASH = 512 * 1024;
const CHUNK = 128, DATA = CHUNK - 2, MAX_NAME = 120, MAX_CHUNKS = 256 - 4;
const MAGIC1 = 0x597f30fe, MAGIC2 = 0xc1b1d79d;
const FILE_START = 0xfe, PERSISTENT = 0xfd, UNUSED = 0xff;

/** An Intel HEX text read: { bytes (the flash's 512 KiB, 0xFF where nothing is written), used (which of them are),
 *  records (its lines, its end of file left out) }; throws at a malformed line, and with no end-of-file record. */
export function readIntelHex(text) {
  const bytes = new Uint8Array(FLASH).fill(0xff), used = new Uint8Array(FLASH), records = [];
  let base = 0, ended = false;
  String(text).split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return;
    const m = /^:([0-9a-f]{2})([0-9a-f]{4})([0-9a-f]{2})([0-9a-f]*)([0-9a-f]{2})$/i.exec(line.trim());
    if (!m || m[4].length !== parseInt(m[1], 16) * 2) throw new Error(`line ${i + 1} is no Intel HEX record`);
    const type = parseInt(m[3], 16), data = m[4].match(/../g)?.map(h => parseInt(h, 16)) ?? [];
    const sum = [parseInt(m[1], 16), parseInt(m[2].slice(0, 2), 16), parseInt(m[2].slice(2), 16), type, ...data, parseInt(m[5], 16)].reduce((a, b) => a + b, 0);
    if (sum & 0xff) throw new Error(`line ${i + 1}: its checksum is wrong`);
    if (type === 1) { ended = true; return; }
    records.push(line.trim());
    if (type === 4) base = ((data[0] << 8) | data[1]) << 16;
    else if (type === 2) base = ((data[0] << 8) | data[1]) << 4;
    else if (type === 0) data.forEach((b, k) => { const a = base + parseInt(m[2], 16) + k; if (a < FLASH) { bytes[a] = b; used[a] = 1; } });
  });
  if (!ended) throw new Error('no end-of-file record: the file is cut short');
  return { bytes, used, records };
}

const u16 = (b, a) => b[a] | (b[a + 1] << 8);
const u32 = (b, a) => (b[a] | (b[a + 1] << 8) | (b[a + 2] << 16) | (b[a + 3] << 24)) >>> 0;
const cstring = (b, a) => { let s = ''; for (let i = a; i < b.length && b[i]; i++) s += String.fromCharCode(b[i]); return s; };

/** The firmware's flash regions (its table, read from `bytes`): { pageSize, regions: [{ id (1 the SoftDevice, 2
 *  MicroPython, 3 the file system), start, length, hash }], version (MicroPython's, its region's pointed string),
 *  fsStart, fsEnd }; throws when it has none (not MicroPython's for the micro:bit v2). */
export function flashRegions(bytes) {
  for (let end = 4096; end <= FLASH; end += 4096) {
    if (u32(bytes, end - 4) !== MAGIC2 || u32(bytes, end - 16) !== MAGIC1) continue;
    const pageSize = 2 ** u16(bytes, end - 6), count = u16(bytes, end - 8), top = end - 16, regions = [];
    for (let i = 0; i < count; i++) {
      const r = top - i * 16;
      const id = bytes[r - 16], hashType = bytes[r - 15], start = u16(bytes, r - 14) * pageSize, length = u32(bytes, r - 12);
      regions.push({ id, start, length, hash: hashType === 2 ? cstring(bytes, u32(bytes, r - 8)) : null });
    }
    const fs = regions.find(r => r.id === 3), mp = regions.find(r => r.id === 2);
    if (!fs || !mp) break;
    return { pageSize, regions, version: mp.hash, fsStart: fs.start, fsEnd: fs.start + fs.length };
  }
  throw new Error('no flash-regions table: not MicroPython\'s firmware for the micro:bit v2');
}

// the file system's chunks: the first one's address, the last page's (MicroPython's persistent page), how many
function fsLayout(t) {
  const start = Math.max(t.fsStart, t.fsEnd - CHUNK * MAX_CHUNKS), last = t.fsEnd - t.pageSize;
  if (start % t.pageSize) throw new Error('its file system does not start on a page');
  return { start, last, count: Math.floor((last - start) / CHUNK) };
}

/** The bytes a file of `name` and `data` takes in the file system (its chunks'). */
export const fileChunksBytes = (name, data) => Math.ceil((2 + new TextEncoder().encode(name).length + data.length + 1) / DATA) * CHUNK;

// a file's chunks, from the free chunk indexes `free` (1-based), as microbit-fs writes them
function fileChunks(name, data, free) {
  const nameBytes = new TextEncoder().encode(name);
  if (!nameBytes.length) throw new Error('a file has to have a name');
  if (nameBytes.length > MAX_NAME) throw new Error(`the file name ${name} is too long (at most ${MAX_NAME} characters)`);
  if (!data.length) throw new Error(`the file ${name} is empty: the micro:bit's file system keeps no empty file`);
  const head = 2 + nameBytes.length;
  const all = new Uint8Array(head + data.length + 1).fill(UNUSED);
  all[0] = (head + data.length) % DATA;
  all[1] = nameBytes.length;
  all.set(nameBytes, 2);
  all.set(data, head);
  const chunks = [];
  for (let at = 0, k = 0; at < all.length; at += DATA, k++) {
    if (k >= free.length) throw new Error(`no room left for ${name} in the micro:bit's file system`);
    const c = new Uint8Array(CHUNK).fill(UNUSED);
    c[0] = k ? free[k - 1] : FILE_START;
    c.set(all.subarray(at, at + DATA), 1);
    if (chunks.length) chunks.at(-1).c[CHUNK - 1] = free[k];
    chunks.push({ index: free[k], c });
  }
  return chunks;
}

// data records of `bytes` at `address`, 16 bytes a line, an extended linear address first
function hexRecords(address, bytes) {
  const rec = (type, a, data) => {
    const body = [data.length, (a >> 8) & 0xff, a & 0xff, type, ...data];
    const sum = (0x100 - (body.reduce((x, y) => x + y, 0) & 0xff)) & 0xff;
    return `:${[...body, sum].map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
  };
  const out = [];
  let high = -1;
  for (let i = 0; i < bytes.length; i += 16) {
    const a = address + i;
    if (a >>> 16 !== high) { high = a >>> 16; out.push(rec(4, 0, [(high >> 8) & 0xff, high & 0xff])); }
    out.push(rec(0, a & 0xffff, [...bytes.subarray(i, i + 16)]));
  }
  return out;
}

/** The micro:bit's .hex of the firmware `firmware` (its Intel HEX text) with the files `files` ([{ name, data (bytes or a
 *  string) }]) in its file system: { hex, used (bytes of its file system), size (its file system's), version }; throws
 *  why it cannot be (not the micro:bit v2's MicroPython, a file system already written, a name too long, no room). */
export function microbitHex(firmware, files) {
  const fw = readIntelHex(firmware), t = flashRegions(fw.bytes), L = fsLayout(t);
  for (let a = L.start; a < t.fsEnd; a++) if (fw.used[a]) throw new Error('its firmware has files already: a .hex of MicroPython alone is needed');
  const free = Array.from({ length: L.count }, (_, i) => i + 1), out = [];
  for (const f of files) {
    const data = typeof f.data === 'string' ? new TextEncoder().encode(f.data) : Uint8Array.from(f.data ?? []);
    const chunks = fileChunks(f.name, data, free);
    free.splice(0, chunks.length);
    out.push(...chunks);
  }
  const lines = [...fw.records];
  for (const { index, c } of out) lines.push(...hexRecords(L.start + (index - 1) * CHUNK, c));
  lines.push(...hexRecords(L.last, Uint8Array.of(PERSISTENT)), ':00000001FF');
  return { hex: `${lines.join('\n')}\n`, used: out.length * CHUNK, size: L.last - L.start, version: t.version };
}

/** The files of a micro:bit's .hex's file system (its chunks followed from each file's first): [{ name, data }], in
 *  their chunks' order; throws at a chain that does not link. */
export function readMicrobitFiles(hex) {
  const { bytes } = readIntelHex(hex), t = flashRegions(bytes), L = fsLayout(t);
  const chunk = i => bytes.subarray(L.start + (i - 1) * CHUNK, L.start + i * CHUNK), files = [];
  for (let i = 1; i <= L.count; i++) {
    let c = chunk(i);
    if (c[0] !== FILE_START) continue;
    const end = c[1], nameLen = c[2], name = new TextDecoder().decode(c.subarray(3, 3 + nameLen)), parts = [];
    let from = 3 + nameLen, at = i;
    for (let n = 0; n <= L.count; n++) {
      const next = c[CHUNK - 1];
      if (next === UNUSED) { parts.push(c.subarray(from, 1 + end)); break; }
      parts.push(c.subarray(from, CHUNK - 1));
      const nc = chunk(next);
      if (nc[0] !== at) throw new Error(`${name}: chunk ${next} does not follow chunk ${at}`);
      c = nc; at = next; from = 1;
    }
    const data = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
    parts.reduce((o, p) => { data.set(p, o); return o + p.length; }, 0);
    files.push({ name, data });
  }
  return files;
}
