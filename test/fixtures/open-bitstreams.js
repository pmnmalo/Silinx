// Small bitstreams of the open families in their own formats (#2298), for the programming's tests: an ECP5 .bit as ecppack
// writes it (FF 00, its "Part:" comment, FF, the preamble FF FF BD B3, VERIFY_ID with the IDCODE) and a Gowin .fs as gowin_pack
// writes it (lines of 0s and 1s, its IDCODE check 06 00 00 00 <IDCODE>). The real ones, the flows', are read in
// test/ecp5.test.js and test/gowin.test.js.

const be32 = v => [(v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff];

/** An ECP5 .bit of n bytes for part (its comment) and idcode. */
export function ecp5Bit({ part = 'LFE5U-85F-6CABGA381', idcode = 0x41113043, size = 4096 } = {}) {
  const head = [0xff, 0x00, ...Buffer.from(`Part: ${part}`, 'latin1'), 0x00, 0xff,
    0xff, 0xff, 0xbd, 0xb3, 0xff, 0xff, 0xff, 0xff, 0x3b, 0, 0, 0, 0xe2, 0, 0, 0, ...be32(idcode)];
  const b = Buffer.alloc(Math.max(size, head.length), 0);
  b.set(head);
  for (let i = head.length; i < b.length; i++) b[i] = (i * 13) & 0xff;
  return b;
}

// the CRC-16 as prjoxide's source has it, a bit at a time, 16 zero bits at its end (the check's own is by a table, #9212)
function crc16(bytes) {
  let c = 0;
  const shift = bit => { const top = c & 0x8000; c = ((c << 1) | bit) & 0xffff; if (top) c ^= 0x8005; };
  for (const b of bytes) for (let i = 7; i >= 0; i--) shift((b >> i) & 1);
  for (let i = 0; i < 16; i++) shift(0);
  return [c >> 8, c & 0xff];
}

/** A Nexus .bit as prjoxide writes it (#9212), with few frames: its header with no comment, the preamble, LSC_RESET_CRC,
 *  VERIFY_ID, LSC_PROG_CNTRL0, the frames (of the LIFCL-40's and LFD2NX-40's 85 bytes, or `frameBytes`) each with its CRC and a
 *  dummy, a block RAM's bus write (`bus`), the user code, ISC_PROGRAM_DONE. */
export function nexusBit({ idcode = 0x110f1043, frames = 6, frameBytes = 85, bus = true } = {}) {
  const out = [0xff, 0x00, 0x00, 0xff, 0x00, 0xff];
  let sum = [];
  const pad = n => { for (let i = 0; i < n; i++) out.push(0xff); };
  const put = (...v) => { out.push(...v); sum.push(...v); };
  const crc = () => { out.push(...crc16(sum)); sum = []; };
  out.push(0xff, 0xff, 0xbd, 0xb3); pad(20);
  out.push(0x3b, 0, 0, 0); pad(4);
  put(0xe2, 0, 0, 0, ...be32(idcode)); put(0x22, 0, 0, 0, ...be32(0x00000200)); put(0x46, 0, 0, 0);
  put(0x82, 0x91, frames >> 8, frames & 0xff);
  for (let f = 0; f < frames; f++) { put(...Array.from({ length: frameBytes }, (_, i) => (f * 37 + i * 11) & 0xff)); crc(); put(0xff); }
  pad(16);
  if (bus) { put(0xf6, 0, 0, 0, ...be32(0x20000000)); pad(9); put(0x72, 0xd0, 0, 2, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10); crc(); pad(4); }
  put(0x56, 0, 0, 1); pad(16);
  put(0xc2, 0x80, 0, 0, ...be32(0)); crc(); pad(15);
  out.push(0x5e, 0, 0, 0); pad(4);
  return Buffer.from(out);
}

/** A Gowin .fs of frames lines for idcode (its text). */
export function gowinFs({ idcode = 0x1100481b, frames = 8, comment = true } = {}) {
  const bits = bytes => bytes.map(x => x.toString(2).padStart(8, '0')).join('');
  const lines = [...(comment ? ['//Silinx test .fs'] : []), bits(new Array(20).fill(0xff)), bits([0xa5, 0xc3]), bits([0x06, 0, 0, 0, ...be32(idcode)])];
  for (let f = 0; f < frames; f++) lines.push(bits(Array.from({ length: 12 }, (_, i) => (f * 31 + i * 7) & 0xff)));
  return `${lines.join('\n')}\n`;
}

/** A Gowin .fs with the header openFPGALoader reads (#7043): its loading line (0x10: compressed or not), the compression's keys
 *  (0x51), the configuration's length (0x3B: frames lines, its CRC on), then each frame's data bytes (data(f)), its CRC (2
 *  bytes) and 6 bytes of ones, then the footer's checksum command; { text, data } (data: each frame's bytes). */
export function gowinFsConf({ idcode = 0x0001281b, frames = 6, width = 12, compressed = false, keys = [0xfe, 0xfd, 0xfc] } = {}) {
  const bits = bytes => bytes.map(x => x.toString(2).padStart(8, '0')).join('');
  const data = Array.from({ length: frames }, (_, f) => Array.from({ length: width }, (_, i) => (f * 37 + i * 11 + 5) & 0xff));
  const lines = ['//Silinx test .fs (openFPGALoader\'s header)', bits(new Array(20).fill(0xff)), bits([0xa5, 0xc3]), bits([0x06, 0, 0, 0, ...be32(idcode)]),
    bits([0x10, 0, 0, 0, 0, 0, compressed ? 0x20 : 0, 0]), bits([0x51, 0, 0, 0, 0, ...keys]), bits([0x3b, 0x80, frames >> 8, frames & 0xff]),
    ...data.map((d, f) => bits([...d, f, 0xa5, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff])), bits([0x0a, 0, 0, 0, 0, 0, 0x12, 0x34])];
  return { text: `${lines.join('\n')}\n`, data };
}
