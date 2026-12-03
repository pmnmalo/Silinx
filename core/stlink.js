// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// ST's ST-Link debug probe over WebUSB (#6647, phase 4): the Nucleo boards' on-board ST-Link/V2-1 and the ST-Link V2
// dongle a Blue Pill is programmed with. Its USB protocol as stlink-org and OpenOCD document it (read as documentation,
// no code taken): 16-byte commands on a bulk OUT endpoint (the V2's 0x02, the V2-1's 0x01), the replies and the read
// data on the bulk IN 0x81; GET_VERSION (the probe's, its JTAG firmware's), GET_CURRENT_MODE and the mode left (DFU,
// SWIM), the target's voltage, the debug commands of its API v2: SWD entered, the DP's IDCODE, the debug registers read
// and written one word at a time, the memory in 32-bit, 16-bit and 8-bit transfers, each followed by its status
// (GETLASTRWSTATUS2). The 16-bit transfers (the F1's flash is programmed by halfwords) need the JTAG firmware V2J26 or
// later: an older one is refused, with ST's updater named. The ST-Link V3 (its own version command) is not driven yet.
// What the probe does with them (a part halted, identified, its flash erased, programmed, verified, run): core/stm32-program.js.
//
//   const link = await openStLink(usbDevice);   // (web/js/api-local.js asks the browser for it: STLINK_FILTERS)
//   const id = await link.enterSwd();
//   const w = await link.readMem32(0xe0042000, 4);
//
// Isomorphic ES module, no DOM.

export const STLINK_VENDOR = 0x0483;
/** The probes' USB product ids: the V2 dongle's, the V2-1's (the Nucleo-64's, with and without its mass storage). */
const STLINK_PRODUCTS = { 0x3748: 'ST-Link/V2', 0x374b: 'ST-Link/V2-1', 0x3752: 'ST-Link/V2-1' };
const V3 = [0x374e, 0x374f, 0x3753, 0x3754];
export const STLINK_FILTERS = [...Object.keys(STLINK_PRODUCTS), ...V3].map(p => ({ vendorId: STLINK_VENDOR, productId: Number(p) }));

/** The commands (the first byte), the debug command's sub-commands (the second), the modes. */
export const CMD = { GET_VERSION: 0xf1, DEBUG: 0xf2, DFU: 0xf3, SWIM: 0xf4, GET_CURRENT_MODE: 0xf5, GET_TARGET_VOLTAGE: 0xf7 };
export const DBG = {
  READMEM_32BIT: 0x07, WRITEMEM_32BIT: 0x08, READMEM_8BIT: 0x0c, WRITEMEM_8BIT: 0x0d, EXIT: 0x21,
  APIV2_ENTER: 0x30, APIV2_READ_IDCODES: 0x31, APIV2_WRITEDEBUGREG: 0x35, APIV2_READDEBUGREG: 0x36,
  APIV2_DRIVE_NRST: 0x3c, APIV2_GETLASTRWSTATUS2: 0x3e, READMEM_16BIT: 0x47, WRITEMEM_16BIT: 0x48, ENTER_SWD: 0xa3,
};
export const MODE = { DFU: 0, MASS: 1, DEBUG: 2, SWIM: 3, BOOTLOADER: 4 };
const DFU_EXIT = 0x07, SWIM_EXIT = 0x01;
const OK = 0x80;
/** The statuses a debug command answers (stlink-org's names), for its messages. */
const STATUS = {
  0x81: 'a fault', 0x04: 'no JTAG chain', 0x05: 'no target connected', 0x09: 'the AP waited too long', 0x10: 'an AP fault',
  0x11: 'the AP is not ready', 0x12: 'a DP wait', 0x14: 'a DP fault', 0x15: 'a DP error', 0x16: 'a DP parity error',
};
/** The firmware a 16-bit transfer needs (its JTAG version). */
const MIN_JTAG = 26;
/** The largest transfers: 8-bit ones (the V2's 64 bytes), 32-bit and 16-bit ones. */
const CHUNK8 = 64, CHUNK32 = 1024;

const fail = msg => { throw new Error(`ST-Link: ${msg}`); };
const le32 = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
const put32 = (b, i, v) => { b[i] = v & 0xff; b[i + 1] = (v >>> 8) & 0xff; b[i + 2] = (v >>> 16) & 0xff; b[i + 3] = (v >>> 24) & 0xff; };
const hex = v => `0x${(v >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;

/** A command's 16 bytes: `bytes` then zeros. */
function command(...bytes) {
  const c = new Uint8Array(16);
  bytes.forEach((b, i) => { c[i] = b; });
  return c;
}

/** A memory command: its sub-command, the address and the length (little-endian). */
function memCommand(sub, address, length) {
  const c = command(CMD.DEBUG, sub);
  put32(c, 2, address);
  c[6] = length & 0xff; c[7] = (length >>> 8) & 0xff;
  return c;
}

/** GET_VERSION's 6 bytes: { stlink, jtag, swim, vendor, product } (the version's 16 bits big-endian, its ids little). */
export function parseVersion(b) {
  const v = (b[0] << 8) | b[1];
  return { stlink: (v >>> 12) & 15, jtag: (v >>> 6) & 63, swim: v & 63, vendor: b[2] | (b[3] << 8), product: b[4] | (b[5] << 8) };
}

/** The target's voltage (V) from GET_TARGET_VOLTAGE's two ADC readings (the reference's 1.2 V on the first). */
export function targetVoltage(b) {
  const ref = le32(b, 0), adc = le32(b, 4);
  return ref ? (2 * adc * 1.2) / ref : 0;
}

class StLink {
  /** usb: an open WebUSB device (its interface 0 claimed). */
  constructor(usb) {
    this.usb = usb;
    this.name = STLINK_PRODUCTS[usb.productId] || 'ST-Link';
    this.out = usb.productId === 0x3748 ? 2 : 1;
    this.in = 1;
    this.version = null;
  }

  /** A command sent and its reply of `n` bytes read (none: n 0). */
  async xfer(cmd, n = 0, data = null) {
    const o = await this.usb.transferOut(this.out, cmd);
    if (o?.status && o.status !== 'ok') fail(`the command was not sent (${o.status})`);
    if (data) await this.usb.transferOut(this.out, data);
    if (!n) return new Uint8Array(0);
    const r = await this.usb.transferIn(this.in, n);
    if (r?.status && r.status !== 'ok') fail(`no reply (${r.status})`);
    const b = new Uint8Array(r.data.buffer, r.data.byteOffset, r.data.byteLength);
    if (b.length < n) fail(`a reply of ${b.length} bytes, ${n} expected`);
    return b;
  }

  /** A debug command's status byte checked: what failed, said. */
  check(status, what) {
    if (status !== OK) fail(`${what}: ${STATUS[status] || `status 0x${status.toString(16)}`}`);
  }

  async getVersion() {
    this.version = parseVersion(await this.xfer(command(CMD.GET_VERSION, 0x80), 6));
    return this.version;
  }

  async mode() { return (await this.xfer(command(CMD.GET_CURRENT_MODE), 2))[0]; }

  async voltage() { return targetVoltage(await this.xfer(command(CMD.GET_TARGET_VOLTAGE), 8)); }

  /** The probe out of DFU or SWIM mode (a debug session left as it is: entering SWD again resets it). */
  async leaveMode() {
    const m = await this.mode();
    if (m === MODE.DFU) await this.xfer(command(CMD.DFU, DFU_EXIT));
    else if (m === MODE.SWIM) await this.xfer(command(CMD.SWIM, SWIM_EXIT));
    return m;
  }

  /** SWD entered: the DP's IDCODE (0x1BA01477 a Cortex-M3's, 0x2BA01477 a Cortex-M4's). */
  async enterSwd() {
    this.check((await this.xfer(command(CMD.DEBUG, DBG.APIV2_ENTER, DBG.ENTER_SWD), 2))[0], 'SWD not entered');
    const b = await this.xfer(command(CMD.DEBUG, DBG.APIV2_READ_IDCODES), 12);
    this.check(b[0], 'the DP\'s IDCODE not read');
    const id = le32(b, 4);
    if (!id || id === 0xffffffff) fail(`no target answered on SWD (its IDCODE ${hex(id)}): is the board powered and its SWD wired?`);
    return id;
  }

  async exitDebug() { await this.xfer(command(CMD.DEBUG, DBG.EXIT)); }

  /** NRST driven: 0 low, 1 high, 2 a pulse. */
  async driveNrst(level) { this.check((await this.xfer(command(CMD.DEBUG, DBG.APIV2_DRIVE_NRST, level), 2))[0], 'NRST not driven'); }

  async readReg(address) {
    const c = command(CMD.DEBUG, DBG.APIV2_READDEBUGREG); put32(c, 2, address);
    const b = await this.xfer(c, 8);
    this.check(b[0], `${hex(address)} not read`);
    return le32(b, 4);
  }

  async writeReg(address, value) {
    const c = command(CMD.DEBUG, DBG.APIV2_WRITEDEBUGREG); put32(c, 2, address); put32(c, 6, value);
    this.check((await this.xfer(c, 2))[0], `${hex(address)} not written`);
  }

  /** The last memory transfer's status (GETLASTRWSTATUS2: its fault address too). */
  async rwStatus(what, address) {
    const b = await this.xfer(command(CMD.DEBUG, DBG.APIV2_GETLASTRWSTATUS2), 12);
    if (b[0] !== OK) fail(`${what} at ${hex(address)}: ${STATUS[b[0]] || `status 0x${b[0].toString(16)}`}${le32(b, 4) ? ` (at ${hex(le32(b, 4))})` : ''}`);
  }

  /** `n` bytes read from `address`, in transfers of `width` bits (32, 16, 8; 32 and 16 aligned). */
  async readMem(address, n, width = 32) {
    const sub = { 32: DBG.READMEM_32BIT, 16: DBG.READMEM_16BIT, 8: DBG.READMEM_8BIT }[width];
    if (width === 16) this.need16();
    const out = new Uint8Array(n), chunk = width === 8 ? CHUNK8 : CHUNK32;
    for (let off = 0; off < n; off += chunk) {
      const len = Math.min(chunk, n - off);
      const b = await this.xfer(memCommand(sub, address + off, len), len);
      out.set(b.subarray(0, len), off);
      await this.rwStatus('a read', address + off);
    }
    return out;
  }

  async readMem32(address, n) { return this.readMem(address, n, 32); }

  /** `bytes` written at `address`, in transfers of `width` bits. */
  async writeMem(address, bytes, width = 32) {
    const sub = { 32: DBG.WRITEMEM_32BIT, 16: DBG.WRITEMEM_16BIT, 8: DBG.WRITEMEM_8BIT }[width];
    if (width === 16) this.need16();
    const chunk = width === 8 ? CHUNK8 : CHUNK32;
    for (let off = 0; off < bytes.length; off += chunk) {
      const part = bytes.subarray(off, off + chunk);
      await this.xfer(memCommand(sub, address + off, part.length), 0, part);
      await this.rwStatus('a write', address + off);
    }
  }

  need16() {
    if ((this.version?.jtag ?? 0) < MIN_JTAG) fail(`its firmware (V${this.version?.stlink}J${this.version?.jtag}) has no 16-bit transfers: update it with ST's ST-LinkUpgrade (STSW-LINK007), V2J${MIN_JTAG} or later`);
  }
}

/** The probe opened (its configuration, interface 0 claimed), its version read and checked, out of DFU or SWIM mode. */
export async function openStLink(usb) {
  const product = usb.productId;
  if (V3.includes(product)) fail('an ST-Link V3 is not driven by Silinx yet: program the board with STM32CubeProgrammer, or from the local server (OpenOCD)');
  if (usb.vendorId !== STLINK_VENDOR || !STLINK_PRODUCTS[product]) fail(`the USB device ${usb.vendorId?.toString(16)}:${product?.toString(16)} is not an ST-Link V2 or V2-1`);
  try {
    await usb.open();
    if (usb.configuration == null) await usb.selectConfiguration(1);
    await usb.claimInterface(0);
  } catch (e) { fail(`not opened (${e.message}): is another program (STM32CubeProgrammer, OpenOCD) using it?`); }
  const link = new StLink(usb);
  const v = await link.getVersion();
  if (v.stlink < 2) fail(`an ST-Link/V${v.stlink} is not supported: V2 or V2-1`);
  if (v.jtag < 15) fail(`its firmware (V${v.stlink}J${v.jtag}) is too old (API v2's transfer statuses need V2J15): update it with ST's ST-LinkUpgrade (STSW-LINK007)`);
  await link.leaveMode();
  return link;
}
