// JTAG through the ULX3S's FTDI FT231X over WebUSB, for the browser edition (#2298). The FT231X has no MPSSE: its pins are
// driven in bit-bang mode, two bytes a TCK clock (TCK low, then high), as openFPGALoader's ft231X cable and ujprog do. The
// ULX3S's wiring (openFPGALoader's ulx3s board, ujprog's FT231X map): TCK on DSR (0x20), TMS on DCD (0x40), TDI on RI (0x80),
// TDO on CTS (0x08). Without a read, asynchronous bit-bang (mode 1: the bytes only written); with one, synchronous bit-bang
// (mode 4: each byte answered with the pins as they were just before it, so a clock's TDO is the answer to its TCK-high byte),
// in pieces that fit the chip's 512-byte RX FIFO.
// Ft231xJtag is a JTAG port with the Adept's methods (core/adept.js Djtg), so the Adept's Chain and JtagSeq drive it; the ECP5's
// SRAM loaded as Lattice's sysCONFIG says (programEcp5Sram: core/lattice-sram.js loadLatticeSram).
import { Chain } from './adept.js';
import { ecp5BitInfo, idHex } from './open-bitstream.js';
import { loadLatticeSram } from './lattice-sram.js';
import { ftdiInUse } from './webusb-support.js';

export const FT231X_FILTERS = [{ vendorId: 0x0403, productId: 0x6015 }];

const TCK = 0x20, TMS = 0x40, TDI = 0x80, TDO = 0x08, OUTPUTS = TCK | TMS | TDI;
const SIO_RESET = 0x00, SIO_SET_BAUDRATE = 0x03, SIO_SET_LATENCY = 0x09, SIO_SET_BITMODE = 0x0b;
const ASYNC = 0x01, SYNC = 0x04;
const PIECE = 256;   // the bytes of a synchronous write (their answers kept by the 512-byte RX FIFO)
const WRITE = 1 << 14;   // the bytes of an asynchronous write

const fail = msg => { throw new Error(`FT231X USB: ${msg}`); };
const ours = async f => { try { return await f(); } catch (e) { if (/^Adept USB: /.test(e.message)) e.message = e.message.replace(/^Adept USB: /, 'FT231X USB: '); throw e; } };

/** The FT231X as a JTAG port (core/adept.js Djtg's methods). */
export class Ft231xJtag {
  constructor(usb) { Object.assign(this, { usb, mode: null, rx: [] }); }

  async open() {
    const u = this.usb;
    // (Windows: an FTDI driver's board refuses open() itself, "Access denied", #4593)
    try {
      await u.open();
      if (u.configuration == null) await u.selectConfiguration(1);
      await u.claimInterface(0);
    } catch (e) { fail(ftdiInUse(e.message)); }
    this.packet = u.configuration?.interfaces?.[0]?.alternate?.endpoints?.find(e => e.direction === 'in')?.packetSize || 64;
    this.ctrl = (request, value, index = 1) => u.controlTransferOut({ requestType: 'vendor', recipient: 'device', request, value, index });
    await this.ctrl(SIO_RESET, 0);
    await this.ctrl(SIO_RESET, 1);
    await this.ctrl(SIO_RESET, 2);
    await this.ctrl(SIO_SET_LATENCY, 1);
    await this.ctrl(SIO_SET_BAUDRATE, 3, 0);   // (1 MBaud: 3 MHz / 3, as ujprog's)
    await this.setMode(ASYNC);
    return this;
  }
  async close() {
    try { await this.ctrl?.(SIO_SET_BITMODE, 0); await this.usb.releaseInterface(0); } catch { /* gone */ }
    try { await this.usb.close(); } catch { /* gone */ }
  }
  async setMode(m) { if (this.mode !== m) { await this.ctrl(SIO_SET_BITMODE, (m << 8) | OUTPUTS); this.mode = m; } }
  async enable() { /* the pins set by open() */ }
  async disable() { /* close() resets the bit mode */ }

  async read(n) {
    for (let tries = 0; this.rx.length < n; tries++) {
      if (tries > 2000) fail(`no answer from the FT231X (${this.rx.length} of ${n} bytes)`);
      const r = await this.usb.transferIn(1, 512);
      const b = new Uint8Array(r.data.buffer, r.data.byteOffset, r.data.byteLength);
      for (let i = 0; i < b.length; i += this.packet) this.rx.push(...b.subarray(i + 2, Math.min(i + this.packet, b.length)));
    }
    return this.rx.splice(0, n);
  }

  // n clocks, their TMS and TDI from tms(i), tdi(i); read: their TDO, LSB first
  async clocks(n, tms, tdi, read) {
    const bytes = new Uint8Array(n * 2);
    for (let i = 0; i < n; i++) { const v = (tms(i) ? TMS : 0) | (tdi(i) ? TDI : 0); bytes[2 * i] = v; bytes[2 * i + 1] = v | TCK; }
    if (!read) {
      await this.setMode(ASYNC);
      for (let a = 0; a < bytes.length; a += WRITE) await this.usb.transferOut(2, bytes.subarray(a, a + WRITE));
      return null;
    }
    await this.setMode(SYNC);
    const out = new Uint8Array((n + 7) >> 3);
    for (let a = 0; a < bytes.length; a += PIECE) {
      const piece = bytes.subarray(a, a + PIECE);
      await this.usb.transferOut(2, piece);
      const got = await this.read(piece.length);
      // (the answer to a clock's TCK-high byte: the pins with TCK still low, TDO as the TAP drives it before the edge)
      for (let k = 1; k < got.length; k += 2) { const i = (a + k) >> 1; if (got[k] & TDO) out[i >> 3] |= 1 << (i & 7); }
    }
    return out;
  }

  putTmsTdiBits(oe, bits, data) {
    const pair = i => (data[i >> 2] >> ((i & 3) << 1)) & 3;
    return this.clocks(bits, i => pair(i) >> 1, i => pair(i) & 1, oe);
  }
  putTdiBits(oe, tms, bits, data) { return this.clocks(bits, () => tms, i => (data[i >> 3] >> (i & 7)) & 1, oe); }
  getTdoBits(tms, tdi, bits) { return this.clocks(bits, () => tms, () => tdi, true); }
  async clockTck(tms, tdi, bits) { await this.clocks(bits, () => tms, () => tdi, false); }
}

// (the ECP5's sysCONFIG: core/lattice-sram.js, re-exported)
export { ECP5, ECP5_STATUS } from './lattice-sram.js';

/** Open the ULX3S's FT231X and scan its chain: { devices } (nearest TDI first). */
export async function scanFt231x(usb, { log = () => {} } = {}) {
  const port = await new Ft231xJtag(usb).open();
  try {
    log('Programmer: the board\'s FT231X (JTAG, bit-bang), from the browser (WebUSB)');
    const chain = new Chain(port);
    await ours(() => chain.init());
    const devices = [...chain.devices].reverse().map(d => ({ name: d.name, idcode: d.idcode, kind: d.kind }));
    devices.forEach((d, i) => log(`Position ${i + 1}: ${d.name.toUpperCase()} (IDCODE ${idHex(d.idcode)})`));
    return { devices };
  } finally { await port.close(); }
}

/**
 * An ECP5's SRAM loaded with a .bit (ecppack's) through the ULX3S's FT231X (core/lattice-sram.js loadLatticeSram: Lattice's
 * sysCONFIG).
 */
export async function programEcp5Sram(usb, bit, opts = {}) {
  try { ecp5BitInfo(bit); } catch (e) { fail(e.message); }
  const port = await new Ft231xJtag(usb).open();
  return loadLatticeSram(port, bit, { ...opts, programmer: 'the board\'s FT231X (JTAG, bit-bang)', family: 'ECP5', fpga: /^lfe5/, fail, ours });
}
