// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A simulated ST-Link (#6647, phase 4): a WebUSB device, as core/stlink.js drives one, in front of an emulated STM32
// (packages/silinx-cortexm: its bus as the probe's AHB-AP sees it, privileged; its halting debug's DHCSR, DCRSR,
// DCRDR; its flash interface). The tests program it as a board is programmed; options make it a probe that fails as
// real ones do: an old firmware, a V3, no target, a target with no power, a busy probe.
//
//   const sim = new StLinkSim(createStm32('stm32f401re'), { product: 0x374b });
//   const link = await openStLink(sim);
//
// Isomorphic ES module, no DOM.
import { CMD, DBG, MODE, STLINK_VENDOR } from './stlink.js';

const OK = 0x80, FAULT = 0x81, NO_DEVICE = 0x05;
const le32 = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
const put32 = (b, i, v) => { b[i] = v & 0xff; b[i + 1] = (v >>> 8) & 0xff; b[i + 2] = (v >>> 16) & 0xff; b[i + 3] = (v >>> 24) & 0xff; };
const DP_IDCODE = { 'cortex-m3': 0x1ba01477, 'cortex-m4': 0x2ba01477 };

export class StLinkSim {
  /**
   * soc: an Stm32 (createStm32) or null (no target on its SWD); product: the USB product id (0x3748 a V2, 0x374b a
   * V2-1); jtag: its firmware's JTAG version; mode: the mode it starts in; volts: the target's voltage; busy: its
   * interface claimed by another program.
   */
  constructor(soc, { product = 0x374b, jtag = 37, mode = MODE.MASS, volts = 3.27, busy = false } = {}) {
    this.soc = soc;
    this.vendorId = STLINK_VENDOR;
    this.productId = product;
    this.jtag = jtag;
    this.modeNow = mode;
    this.volts = soc ? volts : 0;
    this.busy = busy;
    this.configuration = null;
    this.opened = false;
    this.replies = [];
    this.pendingWrite = null;   // a write command waiting for its data
    this.rw = { status: OK, address: 0 };
    this.commands = [];         // every command's first two bytes, for the tests
  }

  async open() { if (this.busy) throw new Error('Access denied'); this.opened = true; }
  async selectConfiguration() { this.configuration = { configurationValue: 1 }; }
  async claimInterface() {}
  async releaseInterface() {}
  async close() { this.opened = false; }

  get outEndpoint() { return this.productId === 0x3748 ? 2 : 1; }

  async transferOut(ep, data) {
    if (ep !== this.outEndpoint) return { status: 'stall' };
    const b = data instanceof Uint8Array ? data : new Uint8Array(data);
    if (this.pendingWrite) { this.writeData(b); return { status: 'ok', bytesWritten: b.length }; }
    this.commands.push([b[0], b[1]]);
    this.command(b);
    return { status: 'ok', bytesWritten: b.length };
  }

  async transferIn(ep, n) {
    const r = this.replies.shift() || new Uint8Array(0);
    return { status: 'ok', data: new DataView(r.buffer, r.byteOffset, Math.min(n, r.length)) };
  }

  reply(...bytes) { this.replies.push(Uint8Array.from(bytes)); }
  replyWord(status, value) { const b = new Uint8Array(8); b[0] = status; put32(b, 4, value); this.replies.push(b); }

  command(b) {
    switch (b[0]) {
      case CMD.GET_VERSION: {
        const v = (2 << 12) | (this.jtag << 6) | (this.productId === 0x3748 ? 7 : 0);
        this.reply(v >> 8, v & 0xff, STLINK_VENDOR & 0xff, STLINK_VENDOR >> 8, this.productId & 0xff, this.productId >> 8);
        return;
      }
      case CMD.GET_CURRENT_MODE: this.reply(this.modeNow, 0); return;
      case CMD.DFU: case CMD.SWIM: this.modeNow = MODE.MASS; return;
      case CMD.GET_TARGET_VOLTAGE: {
        const ref = 1560, adc = Math.round((this.volts * ref) / 2.4), r = new Uint8Array(8);
        put32(r, 0, ref); put32(r, 4, adc);
        this.replies.push(r);
        return;
      }
      case CMD.DEBUG: this.debug(b); return;
      default: this.reply(FAULT, 0);
    }
  }

  /** The target's bus, as the AHB-AP's: privileged, a fault its status. */
  access(fn) {
    try { return { value: this.soc.cpu.dbg.probe(fn), status: OK }; } catch (e) { return { value: 0, status: FAULT, error: e }; }
  }

  debug(b) {
    const sub = b[1], soc = this.soc;
    const noTarget = !soc && sub !== DBG.EXIT;
    switch (sub) {
      case DBG.APIV2_ENTER: this.modeNow = MODE.DEBUG; this.reply(noTarget ? NO_DEVICE : OK, 0); return;
      case DBG.EXIT: this.modeNow = MODE.MASS; return;
      case DBG.APIV2_READ_IDCODES: {
        const r = new Uint8Array(12); r[0] = noTarget ? NO_DEVICE : OK;
        if (soc) put32(r, 4, DP_IDCODE[soc.mcu.part.core]);
        this.replies.push(r);
        return;
      }
      case DBG.APIV2_READDEBUGREG: {
        if (noTarget) { this.replyWord(NO_DEVICE, 0); return; }
        const a = this.access(bus => bus.read(le32(b, 2), 4));
        this.replyWord(a.status, a.value);
        return;
      }
      case DBG.APIV2_WRITEDEBUGREG: {
        if (noTarget) { this.reply(NO_DEVICE, 0); return; }
        const a = this.access(bus => bus.write(le32(b, 2), 4, le32(b, 6)));
        this.resetIfAsked();
        this.reply(a.status, 0);
        return;
      }
      case DBG.APIV2_DRIVE_NRST: if (soc && b[2] !== 1) this.pinReset(); this.reply(noTarget ? NO_DEVICE : OK, 0); return;
      case DBG.APIV2_GETLASTRWSTATUS2: {
        const r = new Uint8Array(12); r[0] = this.rw.status;
        if (this.rw.status !== OK) put32(r, 4, this.rw.address);
        this.replies.push(r);
        return;
      }
      case DBG.READMEM_32BIT: case DBG.READMEM_16BIT: case DBG.READMEM_8BIT: this.readMem(b); return;
      case DBG.WRITEMEM_32BIT: case DBG.WRITEMEM_16BIT: case DBG.WRITEMEM_8BIT:
        this.pendingWrite = { width: sub === DBG.WRITEMEM_32BIT ? 4 : sub === DBG.WRITEMEM_16BIT ? 2 : 1, address: le32(b, 2), length: b[6] | (b[7] << 8) };
        return;
      default: this.reply(FAULT, 0);
    }
  }

  /** A read command's width in bytes. */
  widthOf(sub) { return sub === DBG.READMEM_32BIT ? 4 : sub === DBG.READMEM_16BIT ? 2 : 1; }

  readMem(b) {
    const width = this.widthOf(b[1]), address = le32(b, 2), n = b[6] | (b[7] << 8), out = new Uint8Array(n);
    this.rw = { status: OK, address: 0 };
    if (!this.soc || (width === 2 && this.jtag < 26)) { this.rw = { status: FAULT, address }; this.replies.push(out); return; }
    for (let off = 0; off < n; off += width) {
      const a = this.access(bus => bus.read(address + off, width));
      if (a.status !== OK) { this.rw = { status: a.status, address: address + off }; break; }
      for (let i = 0; i < width; i++) out[off + i] = (a.value >>> (8 * i)) & 0xff;
    }
    this.replies.push(out);
  }

  writeData(data) {
    const { width, address, length } = this.pendingWrite;
    this.pendingWrite = null;
    this.rw = { status: OK, address: 0 };
    if (!this.soc || (width === 2 && this.jtag < 26) || data.length !== length) { this.rw = { status: FAULT, address }; return; }
    for (let off = 0; off < length; off += width) {
      let v = 0;
      for (let i = width - 1; i >= 0; i--) v = (v << 8) | data[off + i];
      const a = this.access(bus => bus.write(address + off, width, v >>> 0));
      if (a.status !== OK) { this.rw = { status: a.status, address: address + off }; return; }
    }
  }

  /** AIRCR's SYSRESETREQ: the whole part reset (the core's halting debug kept). */
  resetIfAsked() { if (this.soc?.cpu.resetRequest) this.soc.cpu.takeReset(); }

  /** NRST driven low: a system reset, the pin's. */
  pinReset() {
    this.soc.cpu.reset();
    this.soc.systemReset({ pin: true });
  }
}
