// Silinx - a Lattice Nexus .bit (prjoxide's: the CrossLink-NX's, the Certus-NX's) read whole before a board is programmed with
// it (#9212): its commands walked one by one, the CRC-16 of every frame, of every block of the IP's configuration and of the
// user code computed and compared, its end reached. A file cut short or with a bit changed is refused before anything is sent:
// openFPGALoader checks its IDCODE alone, and the SRAM is erased before the FPGA finds the error. Isomorphic: the local server
// reads it before openFPGALoader runs, the browser edition before it asks for the board's USB. Imported when it programs.
//
// The layout is the one Project Oxide's prjoxide writes and reads (libprjoxide's bitstream.rs, ISC licence; described here, its
// code not taken): after the comments and the preamble FF FF BD B3, commands of an opcode, 3 bytes and their operand; FF: a
// dummy. The CRC-16 (polynomial 0x8005, starting at 0) runs over every byte but the dummies, from the last LSC_RESET_CRC or the
// last CRC on.
import { ecp5BitInfo, idHex } from './open-bitstream.js';

// a frame's bytes by the IDCODE the file checks (prjoxide's devices.json: its bits, its 14 of ECC, padded to a byte); the
// engineering samples' LIFCL-40 too, whose file is then refused by its IDCODE
const FRAME_BYTES = { 0x110f1043: 85, 0x010f1043: 85, 0x310f1043: 85, 0x010f0043: 44 };
// a bus write's unit by its address's top 4 bits: an IP's a byte, the block RAMs' 5, the PCIe's 4
const BUS_BYTES = { 0: 1, 2: 5, 3: 4 };
// the commands with an operand of a known size after their 3 bytes: LSC_RESET_CRC, VERIFY_ID, LSC_PROG_CNTRL0, LSC_INIT_ADDRESS,
// LSC_WRITE_ADDRESS, LSC_POWER_CTRL, LSC_WRITE_COMP_DIC, LSC_BUS_ADDRESS
const OPERAND = { 0x3b: 0, 0xe2: 4, 0x22: 4, 0x46: 0, 0xb4: 4, 0x56: 0, 0x02: 16, 0xf6: 4 };

const CRC_TABLE = Uint16Array.from({ length: 256 }, (_, x) => {
  let c = x << 8;
  for (let i = 0; i < 8; i++) c = c & 0x8000 ? (c << 1) ^ 0x8005 : c << 1;
  return c;
});

/**
 * A Nexus .bit checked whole: { idcode, frames (the configuration's, written), size }; one that is not, is cut short or whose
 * CRC does not match: an error saying where.
 */
export function checkNexusBit(buf) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let info;
  try { info = ecp5BitInfo(b); } catch { throw new Error('not a Nexus bitstream (no Lattice preamble FF FF BD B3)'); }
  let at = info.dataOffset + 4, crc = 0, frames = 0, idcode = null, bus = 1;
  const cut = () => { throw new Error(`the bitstream is cut short (${b.length} bytes): generate it again`); };
  const byte = () => { if (at >= b.length) cut(); const v = b[at++]; crc = ((crc << 8) & 0xffff) ^ CRC_TABLE[(crc >> 8) ^ v]; return v; };
  const num = n => { let v = 0; for (let i = 0; i < n; i++) v = v * 256 + byte(); return v; };
  const skip = n => { if (at + n > b.length) cut(); for (let i = 0; i < n; i++) byte(); };
  const damaged = (what, from) => { throw new Error(`the bitstream is damaged (${what} at byte ${from}): generate it again`); };
  const check = (what, from) => {
    const got = crc;
    if (num(2) !== got) damaged(`the CRC of ${what}`, from);
    crc = 0;
  };
  for (;;) {
    if (at >= b.length) cut();
    if (b[at] === 0xff) { at++; continue; }
    const from = at, op = byte();
    if (op === 0x5e) {   // ISC_PROGRAM_DONE: the end, dummies after it
      skip(3);
      for (let k = at; k < b.length; k++) if (b[k] !== 0xff) damaged('bytes after its end', k);
      if (idcode == null || !frames) damaged('no configuration before its end', from);
      return { idcode, frames, size: b.length };
    }
    if (op === 0x82) {   // LSC_PROG_INCR_RTI: frames, a CRC and a dummy after each
      if (byte() !== 0x91) damaged('an unknown frame format', from);
      const count = num(2), size = FRAME_BYTES[idcode];
      if (idcode == null) damaged('frames before its IDCODE', from);
      for (let k = 0; k < count; k++, frames++) {
        const f = at;
        skip(size);
        check(`frame ${frames}`, f);
        if (byte() !== 0xff) damaged(`the end of frame ${frames}`, at - 1);
      }
    } else if (op === 0x72) {   // LSC_BUS_WRITE: an IP's or a block RAM's configuration
      if (byte() !== 0xd0) damaged('an unknown bus write', from);
      skip(num(2) * bus);
      check('a bus write', from);
    } else if (op === 0xc2) {   // ISC_PROGRAM_USERCODE
      if (num(3) !== 0x800000) damaged('an unknown user code', from);
      skip(4);
      check('the user code', from);
    } else if (op === 0xb8) throw new Error('its frames are compressed: Silinx cannot check them, so it does not program them');
    else if (op in OPERAND) {
      skip(3);
      const v = OPERAND[op] === 4 ? num(4) : (skip(OPERAND[op]), 0);
      if (op === 0x3b) crc = 0;
      if (op === 0xe2) {
        idcode = v;
        if (!FRAME_BYTES[v]) throw new Error(`its IDCODE ${idHex(v)} is no Nexus device's Silinx programs`);
      }
      if (op === 0xf6) { bus = BUS_BYTES[v >>> 28]; if (!bus) damaged('an unknown bus address', from); }
    } else damaged(`an unknown command 0x${op.toString(16).padStart(2, '0')}`, from);
  }
}
