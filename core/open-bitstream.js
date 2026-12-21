// The open families' bitstreams read before a board is programmed with them (#2298): the ECP5's .bit (ecppack's, Lattice's
// format: no Xilinx header) and the Gowin's .fs (gowin_pack's: text, a line of 0s and 1s per frame), their device found in
// them and checked against the project's, as a Xilinx .bit's header is (server/programmer.js checkBitPart). Isomorphic: the
// server reads them, and the browser edition before it sends them over WebUSB.
//
// The ECP5's .bit: FF 00, comment strings each ending in a 0 ("Part: LFE5U-85F-6CABGA381"), FF, then the configuration: its
// preamble FF FF BD B3, a few FF, then its commands, VERIFY_ID (E2 00 00 00 <IDCODE>) among the first.
// The Gowin's .fs: lines of '0'/'1' (a byte each 8), "//" comments; its commands, among the first the IDCODE check
// (06 00 00 00 <IDCODE>).

/** The JTAG IDCODEs of the ECP5's parts (Lattice's ECP5 sysCONFIG guide, TN1260), by their name in Silinx. */
export const ECP5_IDCODES = {
  'lfe5u-12f': 0x21111043, 'lfe5u-25f': 0x41111043, 'lfe5u-45f': 0x41112043, 'lfe5u-85f': 0x41113043,
  'lfe5um-25f': 0x01111043, 'lfe5um-45f': 0x01112043, 'lfe5um-85f': 0x01113043,
  'lfe5um5g-25f': 0x81111043, 'lfe5um5g-45f': 0x81112043, 'lfe5um5g-85f': 0x81113043,
};
/** The MachXO2's and MachXO3's (#6200), by Silinx's names: Project Trellis's devices.json, the database ecppack writes them from
 *  into the .bit's VERIFY_ID (the 640UHC a 1200HC's die; the 4300C of the BG400 a 6900's). */
export const MACHXO_IDCODES = {
  'lcmxo2-640uhc': 0x012ba043, 'lcmxo2-1200hc': 0x012ba043, 'lcmxo2-1200ze': 0x012b2043,
  'lcmxo3l-4300c': 0xc12bd043, 'lcmxo3lf-4300c': 0xe12bd043, 'lcmxo3l-6900c': 0x412bd043, 'lcmxo3lf-6900c': 0x612bd043, 'lcmxo3lf-6900e': 0x612b5043,
};
/** The Lattice Nexus's (#9212), by Silinx's names: Project Oxide's devices.json, the database prjoxide writes them from into the
 *  .bit's VERIFY_ID: the production silicon's (the LIFCL-40's first engineering samples answer 0x010f1043: another IDCODE,
 *  their board refused). */
export const NEXUS_IDCODES = { 'lifcl-40': 0x110f1043, 'lifcl-17': 0x010f0043, 'lfd2nx-40': 0x310f1043 };
/** The Gowin's (the Tang Nano 9K's GW1NR-9C, the GW1N-9C's die with its PSRAM; #6642, the Tang Primer 20K's GW2A-18C; #6864, the GW5A-25A, its
 *  .fs's as Apicula's bslib reads it). */
export const GOWIN_IDCODES = { 'gw1nr-9c': 0x1100481b, 'gw1n-9c': 0x1100481b, 'gw2ar-18c': 0x0000081b, 'gw2a-18c': 0x0000081b, 'gw5a-25a': 0x0001281b, 'gw1nsr-4c': 0x0100981b, 'gw1nz-1': 0x0100681b };   // (#6641: the Tang Nano 20K's GW2AR-18C, the GW2A-18C's die with its SDRAM; #6961: the Tang Nano 4K's GW1NSR-4C, its .fs's)

const PREAMBLE = [0xff, 0xff, 0xbd, 0xb3];
export const idHex = id => `0x${(id >>> 0).toString(16).padStart(8, '0')}`;
const word = (b, i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
const findSeq = (b, seq, from = 0, to = b.length) => {
  for (let i = from; i + seq.length <= Math.min(to, b.length); i++) if (seq.every((v, k) => b[i + k] === v)) return i;
  return -1;
};

/** An ECP5 .bit: { part (its comment's, e.g. 'LFE5U-85F-6CABGA381', or null), idcode (VERIFY_ID's, or null), size }; not one: an error. */
export function ecp5BitInfo(buf) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let at = 0, part = null;
  if (b[0] === 0xff && b[1] === 0x00) {
    // the comments: strings ending in 0, up to the FF that closes them
    let i = 2;
    while (i < b.length && b[i] !== 0xff) {
      let j = i;
      while (j < b.length && b[j] !== 0) j++;
      const s = new TextDecoder('latin1').decode(b.subarray(i, j)), m = /^Part:\s*(\S+)/.exec(s);
      if (m) part = m[1];
      i = j + 1;
    }
    at = i;
  }
  const pre = findSeq(b, PREAMBLE, at, at + 64);
  if (pre < 0) throw new Error('not an ECP5 bitstream (no Lattice preamble FF FF BD B3)');
  const v = findSeq(b, [0xe2, 0, 0, 0], pre + 4, pre + 64);
  return { part, idcode: v >= 0 && v + 8 <= b.length ? word(b, v + 4) : null, size: b.length, dataOffset: pre };
}

/** A Gowin .fs (its text): { bytes (the configuration, a Uint8Array), idcode (its check's, or null), frames }; not one: an error. */
export function gowinFsInfo(text) {
  const s = typeof text === 'string' ? text : new TextDecoder().decode(text);
  const lines = [];
  for (const [k, raw] of s.split('\n').entries()) {
    const l = raw.trim();
    if (!l || l.startsWith('//')) continue;
    if (!/^[01]+$/.test(l) || l.length % 8) throw new Error(`not a Gowin .fs (line ${k + 1}: not 8-bit groups of 0s and 1s)`);
    lines.push(l);
  }
  if (!lines.length) throw new Error('not a Gowin .fs (no frame)');
  const bits = lines.join(''), bytes = new Uint8Array(bits.length / 8);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(bits.slice(i * 8, i * 8 + 8), 2);
  const v = findSeq(bytes, [0x06, 0, 0, 0], 0, 64);
  return { bytes, idcode: v >= 0 && v + 8 <= bytes.length ? word(bytes, v + 4) : null, frames: lines.length };
}

// openFPGALoader's FsParser (1.2.0): how many configuration lines its checksum reads by the .fs's IDCODE (TN653's counts; the
// GW5A's every one, up to the header's length), and the bits each line starts with that it skips (the GW1N-9's addresses)
const FS_LINES = [[[0x0900281b, 0x0900381b, 0x0100681b], 274, 0], [[0x0100181b, 0x0120681b, 0x0300081b, 0x0300181b, 0x0100981b, 0x0100381b, 0x1100381b], 494, 0],
  [[0x0100481b, 0x1100481b, 0x0100581b, 0x1100581b], 712, 4], [[0x0000081b], 1342, 0], [[0x0000281b], 2038, 0], [[0x0001281b, 0x0001681b, 0x0001481b, 0x0001081b], 65535, 0]];

/**
 * A Gowin .fs's configuration checksum as openFPGALoader computes it (FsParser::parse, 1.2.0) and sends it after the SRAM's
 * data on the GW5A (#7043): the header read up to its 0x3B line (its configuration's length, its CRC on or off), then that many
 * lines (fewer by the IDCODE's count), each without its last 48 bits (and its 16 CRC bits), a compressed line expanded (the
 * 0x51 line's keys for 8, 4 and 2 zero bytes), the first bits of a GW1N-9's skipped; the sum of their bits' 16-bit words, in 16 bits.
 */
export function gowinFsChecksum(text) {
  const s = typeof text === 'string' ? text : new TextDecoder().decode(text);
  const lines = [];
  for (const raw of s.split('\n')) {
    const l = raw.replace(/\r$/, '');
    if (!l) break;
    if (!l.startsWith('/')) lines.push(l);
  }
  let end = -1, idcode = 0, compressed = false, keys = [0, 0, 0], crc = false, length = 0;
  for (let k = 0; k < lines.length && end < 0; k++) {
    const l = lines[k], key = parseInt(l.slice(0, 8), 2) & 0x7f, val = l.length <= 64 ? BigInt(`0b${l}`) : 0n;
    if (key === 0x06 && l.length === 64) idcode = Number(val & 0xffffffffn);
    else if (key === 0x10 && l.length === 64) compressed = !!((val >> 13n) & 1n);
    else if (key === 0x51 && l.length === 64) keys = [16n, 8n, 0n].map(sh => Number((val >> sh) & 0xffn));
    else if (key === 0x3b && l.length === 32) { crc = !!((val >> 23n) & 1n); length = Number(val & 0xffffn); end = k; }
  }
  if (end < 0) throw new Error('not a Gowin .fs openFPGALoader reads (no 0x3B line: its configuration\'s length)');
  const [, count = 0, pad0 = 0] = FS_LINES.find(([ids]) => ids.includes(idcode)) || [];
  const pad = pad0 && compressed ? pad0 + 40 : pad0, drop = 48 + (crc ? 16 : 0);
  let bits = '';
  for (const line of lines.slice(end + 1, end + 1 + Math.min(count, length))) {
    let l = line.slice(0, line.length - drop);
    if (compressed) {
      let x = '';
      for (let i = 0; i < l.length; i += 8) {
        const c = parseInt(l.slice(i, i + 8), 2);
        x += c === keys[0] ? '0'.repeat(64) : c === keys[1] ? '0'.repeat(32) : c === keys[2] ? '0'.repeat(16) : l.slice(i, i + 8);
      }
      l = x;
    }
    bits += l.slice(pad);
  }
  if (bits.length % 16) throw new Error('not a Gowin .fs openFPGALoader reads (its configuration not of 16-bit words)');
  let sum = 0;
  for (let i = 0; i < bits.length; i += 16) sum = (sum + parseInt(bits.slice(i, i + 16), 2)) & 0xffff;
  return sum;
}

/** The open families' bitstreams, by family: Lattice's .bit (ecppack's: the ECP5's, the MachXO2's and MachXO3's, #6200; its
 *  part named in it; prjoxide's, the Nexus's, #9212: its IDCODE alone) or the Gowin's .fs, and their parts' IDCODEs. */
export const OPEN_BITSTREAMS = {
  ecp5: { format: 'lattice', idcodes: ECP5_IDCODES },
  machxo2: { format: 'lattice', idcodes: MACHXO_IDCODES },
  machxo3: { format: 'lattice', idcodes: MACHXO_IDCODES },
  crosslinknx: { format: 'lattice', nexus: true, idcodes: NEXUS_IDCODES },
  certusnx: { format: 'lattice', nexus: true, idcodes: NEXUS_IDCODES },
  gowin: { format: 'fs', idcodes: GOWIN_IDCODES },
};
/** Is this family's bitstream Lattice's .bit (ecppack's or prjoxide's)? */
export const latticeBitFamily = family => OPEN_BITSTREAMS[family]?.format === 'lattice';
/** Is it a Nexus's (prjoxide's), read whole before it is programmed (core/nexus-bitstream.js, #9212)? */
export const nexusBitFamily = family => !!OPEN_BITSTREAMS[family]?.nexus;
/** A family's bitstream read (its bytes, or a .fs's text): ecp5BitInfo's or gowinFsInfo's. */
export const openBitInfo = (family, data) => (latticeBitFamily(family) ? ecp5BitInfo(data) : gowinFsInfo(data));

/** An open family's bitstream against the project's device: a warning's text, or null (an unknown part: not checked). */
export function checkOpenBitstream(family, info, device) {
  const part = String(device?.part || '').toLowerCase(), o = OPEN_BITSTREAMS[family];
  if (!o) return null;
  if (o.format === 'lattice' && info.part && !info.part.toLowerCase().startsWith(`${part}-`)) return `bitstream was built for '${info.part}' but the target device is '${part.toUpperCase()}'`;
  const want = o.idcodes[part];
  if (want != null && info.idcode != null && info.idcode !== want) return `bitstream is for the IDCODE ${idHex(info.idcode)} but the target device '${part.toUpperCase()}' is ${idHex(want)}`;
  return null;
}
