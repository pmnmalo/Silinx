// silinx-cortexm - the RP2350's USB controller in device mode (#7038, phase 3; the RP2350 datasheet's 12.7, the Pico
// SDK's hardware/regs/usb.h; as rp2040js, MIT, Wokwi's, models the RP2040's, whose registers these are): its DPRAM
// (0x50100000: the SETUP packet at 0, the endpoints' control words at 0x08-0x7c, their buffer control words at
// 0x80-0xfc, the buffers from 0x100, EP0's at 0x100) and its registers (USBCTRL_REGS, 0x50110000: ADDR_ENDP, MAIN_CTRL,
// SIE_CTRL, SIE_STATUS, BUFF_STATUS, the interrupts, USB_MUXING, USB_PWR…; USBCTRL_IRQ 14). The bus side is a host's
// (rp2350-usb-host.js): it sees the device's pull-up and resets the bus, sends SETUP packets, takes the data of an IN
// buffer the program made available and fills an OUT buffer it armed, each transfer a few µs later (its frame time not
// modelled, nor SOF, isochronous transfers, the host mode).
import { Peripheral } from './rp2350-periph.js';

const DPRAM = 0x50100000, DPRAM_SIZE = 0x1000;
const AVAILABLE = 1 << 10, FULL = 1 << 15, LEN = 0x3ff, DOUBLE_BUF = 1 << 30;
const PULLUP_EN = 1 << 16, CONTROLLER_EN = 1;
const SIE_SETUP_REC = 1 << 17, SIE_BUS_RESET = 1 << 19, SIE_CONNECTED = 1 << 16, SIE_VBUS = 1;
const SIE_W1C = 0xff0e0800 | SIE_SETUP_REC | SIE_BUS_RESET | SIE_CONNECTED;
const INTR_BUFF_STATUS = 1 << 4, INTR_BUS_RESET = 1 << 12, INTR_DEV_CONN_DIS = 1 << 13, INTR_SETUP_REQ = 1 << 16, INTR_VBUS = 1 << 11;
export const TRANSFER_PS = 10e6;   // a transfer's time (10 µs), as rp2040js's

/** USBCTRL_REGS (0x50110000) and its DPRAM (0x50100000). */
export class Usb extends Peripheral {
  constructor(soc) {
    super(soc, 'USBCTRL_REGS', 0x50110000, { irq: 14, block: 'USBCTRL' });
    this.dpram = new Uint8Array(DPRAM_SIZE);
    this.view = new DataView(this.dpram.buffer);
    soc.bus.device('USBCTRL_DPRAM', DPRAM, 0x10000, {
      read: (off, n) => this.dpramRead(off & 0xfff, n),
      write: (off, n, value) => this.dpramWrite(off & 0xfff, n, value),
    });
    this.host = null;
    this.reset();
  }

  reset() {
    this.dpram.fill(0);
    this.addr = 0; this.main = 0; this.sie = 0x8000; this.status = 0;   // (SIE_CTRL: PULLDOWN_EN) this.buff = 0;
    this.inte = 0; this.intf = 0; this.muxing = 0; this.pwr = 0; this.other = new Map();
    this.events = [];      // { at (ps), fn }
    this.wasAttached = false;
    this.update();
  }

  get attached() { return (this.main & CONTROLLER_EN) && (this.sie & PULLUP_EN); }

  // the interrupts: INTR's bits from SIE_STATUS and BUFF_STATUS
  get intr() {
    let v = 0;
    if (this.buff) v |= INTR_BUFF_STATUS;
    if (this.status & SIE_SETUP_REC) v |= INTR_SETUP_REQ;
    if (this.status & SIE_BUS_RESET) v |= INTR_BUS_RESET;
    if (this.status & SIE_VBUS) v |= INTR_VBUS;
    return v >>> 0;
  }

  update() { this.interrupt((((this.intr & this.inte) | this.intf) >>> 0) !== 0); }

  // the DPRAM

  dpramRead(off, n) {
    if (off + n > DPRAM_SIZE) return 0;
    return n === 4 ? this.view.getUint32(off, true) : n === 2 ? this.view.getUint16(off, true) : this.dpram[off];
  }

  dpramWrite(off, n, value) {
    if (off + n > DPRAM_SIZE) return;
    if (n === 4) this.view.setUint32(off, value >>> 0, true);
    else if (n === 2) this.view.setUint16(off, value & 0xffff, true);
    else this.dpram[off] = value & 0xff;
    if (off >= 0x80 && off < 0x100) this.bufferControl(off & ~3);
  }

  word(off) { return this.view.getUint32(off, true); }
  setWord(off, v) { this.view.setUint32(off, v >>> 0, true); }

  /** Endpoint `ep`'s buffer in the DPRAM (`out`: its OUT one): EP0's at 0x100, the others' from their control word. */
  bufferOffset(ep, out) { return ep === 0 ? 0x100 : this.word(0x08 + 8 * (ep - 1) + (out ? 4 : 0)) & 0xffc0; }

  /** A buffer control word written: a buffer made available, the transfer started. */
  bufferControl(off) {
    const ep = (off - 0x80) >> 3, out = (off & 4) !== 0;
    let v = this.word(off);
    const double = ep !== 0 && (this.word(0x08 + 8 * (ep - 1) + (out ? 4 : 0)) & DOUBLE_BUF) !== 0;
    for (const half of double ? [0, 1] : [0]) {
      const bits = (v >>> (16 * half)) & 0xffff;
      if (!(bits & AVAILABLE)) continue;
      v &= ~(AVAILABLE << (16 * half));
      this.setWord(off, v);
      const at = this.bufferOffset(ep, out) + 64 * half, len = bits & LEN;
      if (out) this.host?.armed(ep, len, (data) => this.filled(off, half, at, data));
      else {
        const data = this.dpram.slice(at, at + len);
        this.later(TRANSFER_PS, () => {
          this.setWord(off, this.word(off) & ~(FULL << (16 * half)));
          this.done(ep, false);
          this.host?.received(ep, data);
        });
      }
    }
  }

  /** The host's data for an OUT buffer: written, FULL, its length; the buffer's status. */
  filled(off, half, at, data) {
    const v = this.word(off), shift = 16 * half, len = Math.min(data.length, (v >>> shift) & LEN);
    this.dpram.set(data.subarray(0, len), at);
    this.setWord(off, (v & ~(LEN << shift)) | ((len | FULL) << shift));
    this.done((off - 0x80) >> 3, true);
  }

  done(ep, out) { this.buff = (this.buff | (1 << (2 * ep + (out ? 1 : 0)))) >>> 0; this.update(); }

  // the bus, the host's side

  /** A SETUP packet from the host: in the DPRAM's first 8 bytes, SIE_STATUS's SETUP_REC. */
  setup(packet) {
    this.dpram.set(packet, 0);
    this.status |= SIE_SETUP_REC;
    this.update();
  }

  /** A bus reset by the host. */
  busReset() { this.status |= SIE_BUS_RESET | SIE_CONNECTED; this.update(); }

  /** `fn` run `ps` from now. */
  later(ps, fn) { this.events.push({ at: this.soc.time + ps, fn }); this.events.sort((a, b) => a.at - b.at); this.soc.cpu.due = 0; }

  tick(cycles, t0) {
    const end = t0 + cycles * this.soc.psPerCycle;
    while (this.events.length && this.events[0].at <= end) {
      const e = this.events.shift();
      this.soc.eventTime = e.at;
      e.fn();
    }
  }

  next() {
    return this.events.length ? Math.max(1, Math.ceil((this.events[0].at - this.soc.ps) / this.soc.psPerCycle)) : Infinity;
  }

  // the registers

  read(off) {
    switch (off) {
      case 0x00: return this.addr;
      case 0x40: return this.main;
      case 0x4c: return this.sie;
      case 0x50: return this.status | (this.attached ? SIE_CONNECTED | (1 << 2) : 0);   // (LINE_STATE J)
      case 0x58: return this.buff;
      case 0x5c: return 0;
      case 0x74: return this.muxing;
      case 0x78: return this.pwr;
      case 0x8c: return this.intr;
      case 0x90: return this.inte;
      case 0x94: return this.intf;
      case 0x98: return ((this.intr & this.inte) | this.intf) >>> 0;
      default: return this.other.get(off) ?? 0;
    }
  }

  write(off, value, raw) {
    const bits = raw ?? value;   // (a write-1-to-clear register's bits, through an alias too)
    switch (off) {
      case 0x00: this.addr = value & 0xf007f; break;
      case 0x40: this.main = value & 0x80000003; this.connect(); break;
      case 0x4c: this.sie = value; this.connect(); break;
      case 0x50: this.status &= ~(bits & SIE_W1C); if (bits & SIE_BUS_RESET) this.host?.resetDone(); break;
      case 0x58: this.buff &= ~bits; break;
      case 0x74: this.muxing = value; break;
      case 0x78: this.pwr = value; if (value & (1 << 2)) this.status |= SIE_VBUS; break;   // VBUS_DETECT (its override)
      case 0x90: this.inte = value & 0xffffff; break;
      case 0x94: this.intf = value & 0xffffff; break;
      default: this.other.set(off, value >>> 0);
    }
    this.update();
  }

  /** The device attached (its controller on, its pull-up): the host sees it. */
  connect() {
    const now = !!this.attached;
    if (now !== this.wasAttached) { this.wasAttached = now; if (now) this.host?.attach(); else this.host?.detach(); }
  }
}
