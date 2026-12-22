// silinx-cortexm - a program's image (#6647): an ELF file's loadable segments at their load addresses (the flash's
// for .data's initial values: p_paddr, the LMA) and its symbols; an Intel HEX file's records (data, end of file,
// extended segment and linear address, start linear address); a raw binary at an address. Each is a list of
// { address, bytes } a programmer or the bus writes (bus.load), and the entry point when the file says it. writeHex
// writes an image as Intel HEX (#6647's phase 5: a board's firmware, a project's text file).
//
//   const { segments, entry, symbols } = readElf(bytes);
//   for (const s of segments) bus.load(s.address, s.bytes);

const PT_LOAD = 1, SHT_SYMTAB = 2;

// the machines' names (an ELF's e_machine)
const MACHINES = { 40: 'ARM', 243: 'RISC-V' };

/** An ELF32 little-endian executable of `machine` (its e_machine: ARM's, 40, or another's, RISC-V's 243): { segments:
 *  [{ address, bytes }], entry, symbols: Map(name -> { value, size, type }) }. */
export function readElf(bytes, { machine = 40 } = {}) {
  bytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, false) !== 0x7f454c46) throw new Error('not an ELF file');
  if (bytes[4] !== 1 || bytes[5] !== 1) throw new Error('not a 32-bit little-endian ELF file');
  const u16 = (o) => view.getUint16(o, true), u32 = (o) => view.getUint32(o, true);
  if (u16(18) !== machine) throw new Error(`an ELF file for machine ${u16(18)}, not ${MACHINES[machine] ?? 'machine'} (${machine})`);
  const entry = u32(24), phoff = u32(28), shoff = u32(32), phentsize = u16(42), phnum = u16(44);
  const shentsize = u16(46), shnum = u16(48);
  const segments = [];
  for (let i = 0; i < phnum; i++) {
    const p = phoff + i * phentsize;
    if (u32(p) !== PT_LOAD) continue;
    const offset = u32(p + 4), paddr = u32(p + 12), filesz = u32(p + 16);
    if (filesz) segments.push({ address: paddr, bytes: bytes.slice(offset, offset + filesz) });
  }
  const symbols = new Map();
  for (let i = 0; i < shnum; i++) {
    const s = shoff + i * shentsize;
    if (u32(s + 4) !== SHT_SYMTAB) continue;
    const off = u32(s + 16), size = u32(s + 20), link = u32(s + 24), entsize = u32(s + 36) || 16;
    const strings = shoff + link * shentsize, strOff = u32(strings + 16);
    for (let k = off + entsize; k < off + size; k += entsize) {
      const nameAt = strOff + u32(k);
      let end = nameAt;
      while (bytes[end]) end++;
      const name = new TextDecoder().decode(bytes.subarray(nameAt, end));
      const type = bytes[k + 12] & 15;
      if (name && !name.startsWith('$')) symbols.set(name, { value: u32(k + 4), size: u32(k + 8), type });
    }
  }
  return { segments, entry, symbols };
}

/** An Intel HEX file's text: { segments: [{ address, bytes }] (runs of consecutive bytes), entry (its start linear
 *  address record's, or null) }. Throws on a malformed record, and on a file with no end-of-file record (cut short). */
export function readHex(text) {
  const runs = [];
  let base = 0, entry = null, ended = false, run = null;
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length && !ended; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    if (!/^:([0-9A-Fa-f]{2}){5,}$/.test(line)) throw new Error(`line ${i + 1}: not an Intel HEX record`);
    const rec = new Uint8Array((line.length - 1) / 2);
    for (let k = 0; k < rec.length; k++) rec[k] = parseInt(line.substr(1 + 2 * k, 2), 16);
    if (rec.reduce((a, b) => a + b, 0) & 0xff) throw new Error(`line ${i + 1}: checksum wrong`);
    const count = rec[0], offset = (rec[1] << 8) | rec[2], type = rec[3], data = rec.subarray(4, 4 + count);
    if (rec.length !== count + 5) throw new Error(`line ${i + 1}: a record ${rec.length < count + 5 ? 'shorter' : 'longer'} than its count`);
    switch (type) {
      case 0: {
        const address = (base + offset) >>> 0;
        if (run && run.address + run.bytes.length === address) run.bytes.push(...data);
        else { run = { address, bytes: [...data] }; runs.push(run); }
        break;
      }
      case 1: ended = true; break;
      case 2: base = ((data[0] << 8) | data[1]) << 4; break;
      case 4: base = (((data[0] << 8) | data[1]) << 16) >>> 0; break;
      case 5: entry = ((data[0] << 24) | (data[1] << 16) | (data[2] << 8) | data[3]) >>> 0; break;
      default: break;   // 3, start segment address: no meaning on a Cortex-M
    }
  }
  if (!ended) throw new Error('no end-of-file record: the file is cut short');
  return { segments: runs.map((r) => ({ address: r.address, bytes: Uint8Array.from(r.bytes) })), entry };
}

/** An image's segments written as Intel HEX (objcopy -O ihex's: 16 bytes a record, an extended linear address record
 *  at each 64 KB, the start linear address record when `entry` is given, the end of file). */
export function writeHex(segments, entry = null) {
  const lines = [], h2 = (v) => v.toString(16).toUpperCase().padStart(2, '0');
  const record = (type, address, data) => {
    const r = [data.length, (address >>> 8) & 0xff, address & 0xff, type, ...data];
    lines.push(`:${r.map(h2).join('')}${h2(-r.reduce((x, y) => x + y, 0) & 0xff)}`);
  };
  let upper = -1;
  for (const s of segments) {
    for (let i = 0, n; i < s.bytes.length; i += n) {
      const a = (s.address + i) >>> 0;
      if (a >>> 16 !== upper) { upper = a >>> 16; record(4, 0, [(upper >>> 8) & 0xff, upper & 0xff]); }
      n = Math.min(16, s.bytes.length - i, 0x10000 - (a & 0xffff));
      record(0, a & 0xffff, [...s.bytes.subarray(i, i + n)]);
    }
  }
  if (entry != null) record(5, 0, [(entry >>> 24) & 0xff, (entry >>> 16) & 0xff, (entry >>> 8) & 0xff, entry & 0xff]);
  return `${[...lines, ':00000001FF'].join('\n')}\n`;
}

/** A raw binary (objcopy -O binary) at `address`. */
export function readBinary(bytes, address) {
  return { segments: [{ address, bytes: bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes) }], entry: null };
}
