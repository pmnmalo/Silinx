// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Zynq's PL in its boot image (#4692; core/zynq-ps-boot.js): the device's bitstream read, checked and packed, and the register
// operations with which the first stage configures the PL before the program starts. Not tried on a board.
//
// The boot ROM loads 192 KB; a .bit is 2 MB (XC7Z010, XC7Z007S) or 4 MB (XC7Z020), nearly all of it zeros: it is packed, the runs
// of zero words counted and the zero bytes of the others left out, and the stage unpacks it 4 KB at a time into the on-chip memory's
// upper 64 KB, from where the device configuration's DMA sends each piece to the PL (the PCAP).
//
// From UG585 v1.15 (Zynq 7000 TRM): "Configure the PL via PCAP Bridge Example" (the operations and their order, the errors), "PCAP
// Bridge to PL" (the DMA's registers, the last one its start; 64-byte aligned, inside 4 KB), "Status Interrupts Bits" (a transfer of
// several commands), "Initial View" (0xFFFF0000 is on-chip memory after the boot ROM, the DevC's DMA's too), "Example: Power-up
// Sequence" (the level shifters 0xA before the PL is programmed, 0xF after DONE), "PCAP Clocking" (PCAP_2x at 200 MHz for the PCAP's
// 100, DS187's FPCAPCK at most). Each command's destination is 0xFFFFFFFF, the PCAP: the low bits 01 that mark a transfer's
// last command cannot be in it, so the end is PCFG_DONE's, not that mark's.
// The words' order: a .bit's are big-endian; the PCAP takes each as a 32-bit word of the memory, the sync word 0xAA995566, as
// AMD's driver sends them (embeddedsw, devcfg's xdevcfg_reg_readback_example.c, MIT, read, no code of it here) and as UG909 asks
// of a .bin for the PCAP (SMAPx32, its bits not swapped). Isomorphic module (browser + Node).
import { ps7Init, slcrOps, SLCR_LOCK_KEY, SLCR_UNLOCK_KEY } from './zynq-ps7.js';

/** The device configuration's registers the first stage may write, and the bits of them (UG585, "Device Configuration
 *  Interface (devcfg)"); STATUS (0xF8007014) is only read. No other bit is: not the AES's, the security's, the debug's, the
 *  lock's (CTRL's others, LOCK, CFG, MULTIBOOT, UNLOCK). */
export const DEVCFG_WRITES = Object.freeze({
  0xF8007000: 0x4E000000,   // CTRL: PCFG_PROG_B (30), PCAP_PR (27), PCAP_MODE (26), QUARTER_PCAP_RATE_EN (25)
  0xF800700C: 0xFFFFFFFF,   // INT_STS: its flags, a 1 clears one
  0xF8007018: 0xFFFFFFFF, 0xF800701C: 0xFFFFFFFF, 0xF8007020: 0xFFFFFFFF, 0xF8007024: 0xFFFFFFFF,   // the DMA's addresses, lengths
  0xF8007080: 0x00000010,   // MCTRL: INT_PCAP_LPBK (4)
});
const CTRL = 0xF8007000, INT_STS = 0xF800700C, STATUS = 0xF8007014, MCTRL = 0xF8007080;
const PROG_B = 0x40000000, PCAP = 0x0C000000, QUARTER = 0x02000000, INIT = 0x10, QUEUE_FULL = 0x80000000, LOOPBACK = 0x10;
const DONE = 0x4;
// (INT_STS's errors: AXI_WERR, AXI_RTO, AXI_RERR, RX_FIFO_OV, DMA_CMD_ERR, DMA_Q_OV, P2D_LEN_ERR, PCFG_HMAC_ERR)
const ERRORS = 0x0074C840;
const PCAP_2X_HZ = 200e6;

/** The PL's ID codes (UG470's IDCODE, the revision's 4 top bits not compared), by the device's name. */
const IDCODES = { xc7z007s: 0x03723093, xc7z010: 0x03722093, xc7z020: 0x03727093 };
const hex = (n) => `0x${(n >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;

/** A .bit's words for the PL of `device` (its part, xc7z020): { words } or { error }: not a 7-series bitstream, encrypted, another
 *  device's, or cut short. */
export function bitWords(bytes, device) {
  const no = (why) => ({ error: `its bitstream ${why}` });
  const want = IDCODES[/^xc7z\d+s?/i.exec(device ?? '')?.[0].toLowerCase()];
  if (!want) return no(`is for ${device || 'no device'}, whose ID code is not known`);
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let sync = 0;
  while (sync + 4 <= bytes.length && v.getUint32(sync) !== 0xAA995566) sync++;
  if (sync + 4 > bytes.length) return no('has no sync word: not a 7-series .bit');
  // (the words before it, the bus width's among them: the header's field e, its length then the data)
  let start = sync;
  while (start >= 4 && [0xFFFFFFFF, 0x11220044, 0x000000BB].includes(v.getUint32(start - 4))) start -= 4;
  if (start < 5 || bytes[start - 5] !== 0x65 || v.getUint32(start - 4) !== bytes.length - start) return no('is cut short: its length is not its header\'s');
  if ((bytes.length - start) % 4) return no('is not of whole 32-bit words');
  const words = Uint32Array.from({ length: (bytes.length - start) / 4 }, (_, i) => v.getUint32(start + 4 * i));
  // the packets (UG470): the ID code it is for; the decryptor's use refused (CTL0's DEC, CBC's initial vector, DWC's length)
  let id = null, reg = 0;
  for (let k = (sync - start) / 4 + 1; k < words.length;) {
    const h = words[k++], kind = h >>> 29, n = kind === 1 ? h & 0x7FF : kind === 2 ? h & 0x7FFFFFF : 0;
    if (kind === 1) reg = (h >>> 13) & 0x3FFF;
    if (((h >>> 27) & 3) === 2 && n) {
      if (reg === 0x0B || reg === 0x1A || (reg === 0x05 && words[k] & 0x40)) return no('is encrypted: not put in a boot image');
      if (reg === 0x0C) id = words[k];
    }
    k += n;
  }
  if (id === null) return no('has no ID code');
  return ((id ^ want) & 0x0FFFFFFF) === 0 ? { words } : no(`is another device's: its ID code is ${hex(id)}, not ${hex(want)}`);
}

/** The words packed, bytes: before each word that is not zero (or the last one), a byte of the zero words before it (its high 4 bits, 0 to
 *  14; 15: 15 more than the number that follows, 7 bits a byte, the low ones first, bit 7 set but on its last) and of which of its
 *  bytes are not zero (its low 4 bits, bit 0 the lowest's), then those bytes, the lowest first. */
export function packWords(words) {
  const out = [];
  let zeros = 0;
  words.forEach((w, k) => {
    if (!w && k < words.length - 1) { zeros++; return; }
    const own = [w & 0xFF, (w >>> 8) & 0xFF, (w >>> 16) & 0xFF, w >>> 24];
    out.push((Math.min(zeros, 15) << 4) | own.reduce((m, b, i) => m | (b ? 1 << i : 0), 0));
    if (zeros >= 15) {
      let n = zeros - 15;
      for (; n > 0x7F; n >>>= 7) out.push(0x80 | (n & 0x7F));
      out.push(n);
    }
    for (const b of own) if (b) out.push(b);
    zeros = 0;
  });
  return Uint8Array.from(out);
}

/** The operations around the PL's configuration for PS `ps`: { before, after } (core/zynq-ps7.js's: a write, a mask or a poll; an
 *  error, or a PL not done, is a poll that never ends). */
export function plOps(ps) {
  const { write, mask } = slcrOps, { clocks, post } = ps7Init(ps);
  const at = (op, reg, addr, m, value) => ({ op, addr, mask: m >>> 0, value: value >>> 0, reg });
  const ctrl = (m, v) => at('mask', 'CTRL', CTRL, m, v), clear = (v) => at('write', 'INT_STS', INT_STS, 0xFFFFFFFF, v);
  const init = (v) => at('poll', 'STATUS', STATUS, INIT, v);
  return {
    before: [
      write('SLCR_UNLOCK', SLCR_UNLOCK_KEY),
      mask('PCAP_CLK_CTRL', 0x3F31, (Math.ceil(clocks.ioPll / PCAP_2X_HZ - 1e-6) << 8) | 1),   // (from the IO PLL, on)
      mask('FPGA_RST_CTRL', 0xFFFFFFFF, 0xF),   // (the PL's four resets held; its reserved bits "always write with 0")
      mask('LVL_SHFTR_EN', 0xF, 0x0), mask('LVL_SHFTR_EN', 0xF, 0xA),   // (the PS to the PL alone)
      write('SLCR_LOCK', SLCR_LOCK_KEY),
      ctrl(PCAP | QUARTER | PROG_B, PCAP | PROG_B),   // (the PCAP chosen, a word every clock: not encrypted)
      clear(0xFFFFFFFF),
      ctrl(PROG_B, 0), init(0), ctrl(PROG_B, PROG_B),   // (what the PL had cleared)
      clear(DONE), init(INIT),
      at('poll', 'STATUS', STATUS, QUEUE_FULL, 0),
      at('mask', 'MCTRL', MCTRL, LOOPBACK, 0),
    ],
    after: [at('poll', 'INT_STS', INT_STS, ERRORS | DONE, DONE), ...post],
  };
}
