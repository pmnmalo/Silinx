// silinx-cortexm - the RP2350's DMA (#9095, phase 2b; the RP2350 datasheet's 12.6, the Pico SDK's hardware/regs/dma.h
// and hardware/dma.h): its 16 channels, each READ_ADDR, WRITE_ADDR, TRANS_COUNT (its count, reloaded at each trigger;
// read: the transfers left) and CTRL_TRIG (EN, DATA_SIZE, INCR_READ and its _REV, INCR_WRITE and its _REV, RING_SIZE and
// RING_SEL, CHAIN_TO, TREQ_SEL, IRQ_QUIET, BSWAP, BUSY, the errors) at their four alias layouts (a write to each layout's
// last register triggering the channel, a null trigger, 0, not); INTR and the four IRQs' INTE, INTF and INTS (DMA_IRQ_0
// to 3: IRQs 10 to 13; a write to INTR or an INTS clearing its bits), MULTI_CHAN_TRIGGER, CHAN_ABORT, N_CHANNELS; the
// others kept. A channel triggered moves its transfers as its DREQ allows: the SPIs' (TX: the transmit FIFO not full; RX:
// the receive FIFO not empty, each with SSPDMACR's enable), the I²Cs' (TX: the transmit FIFO not full; RX: the receive
// FIFO not empty, with IC_DMA_CR's), the UARTs' (#9133; TX: the transmit FIFO not full; RX: the receive FIFO not
// empty, each with UARTDMACR's enable, RX held by DMAONERR on an error), the PWM's (#9138: each slice's wrap a pulse,
// counted by the channels it paces, a transfer each), the ADC's (#9139: its FIFO's level at FCS.THRESH, with
// DREQ_EN), its pacing timers' (#9144: TIMER0-3 at 0x440, TREQ_SEL 0x3b-0x3e, each a pulse at X / Y of clk_sys's rate, none
// while X or Y is 0, counted as the PWM's at its time), or none (TREQ_SEL 0x3f: all at once); each transfer a read and a
// write on the bus, done when its DREQ is up (each peripheral's change asks again: `service`), with no time of its own.
// Its end: BUSY clear, its INTR bit (but IRQ_QUIET), the channel it chains to triggered.
//
// Not modelled, said once: the other DREQs (PIO, HSTX, XIP, SHA-256…: the channel waits), TRANS_COUNT's modes (trigger self, endless: a normal count), the CRC sniffer; a bus error ends
// the channel with READ_ERROR or WRITE_ERROR, said.
import { Peripheral } from './rp2350-periph.js';
import { BusError } from './bus.js';

const CHANNELS = 16;
const EN = 1, BUSY = 1 << 26, WRITE_ERROR = 1 << 29, READ_ERROR = 1 << 30, AHB_ERROR = 1 << 31;
const PERMANENT = 0x3f;
// each alias layout's registers, by their offset in the channel's 0x10 bytes: 'read', 'write', 'count', 'ctrl'
const LAYOUTS = [['read', 'write', 'count', 'ctrl'], ['ctrl', 'read', 'write', 'count'], ['ctrl', 'count', 'read', 'write'], ['ctrl', 'write', 'count', 'read']];

export class Dma extends Peripheral {
  constructor(soc) {
    super(soc, 'DMA', 0x50000000, { irq: 10, block: 'DMA' });
    this.servicing = false;
    this.reset();
  }

  reset() {
    this.ch = Array.from({ length: CHANNELS }, () => ({ read: 0, write: 0, count: 0, reload: 0, ctrl: 0, busy: false, credit: 0 }));
    this.intr = 0;
    this.inte = [0, 0, 0, 0];
    this.intf = [0, 0, 0, 0];
    this.other = new Map();
    this.timers = [0, 0, 0, 0];   // TIMER0-3: X << 16 | Y
    this.phase = [0, 0, 0, 0];    // each timer's count toward its next pulse (X a cycle, a pulse at Y)
    this.update();
  }

  /** Channel n's CTRL_TRIG as read: its BUSY bit live, its errors' summary. */
  ctrl(n) {
    const c = this.ch[n];
    let v = (c.ctrl & ~(BUSY | AHB_ERROR)) | (c.busy ? BUSY : 0);
    if (v & (READ_ERROR | WRITE_ERROR)) v |= AHB_ERROR;
    return v >>> 0;
  }

  trigger(n) {
    const c = this.ch[n];
    if (!(c.ctrl & EN)) return;
    if (c.reload >>> 28) this.soc.say(`DMA: channel ${n}'s TRANS_COUNT mode ${c.reload >>> 28} (trigger self, endless) is not modelled: a normal count`, 'dma-mode');
    c.count = c.reload & 0x0fffffff;
    c.busy = true;
    c.credit = 0;
    if (!c.count) { this.finish(n); return; }
    this.service();
  }

  // whether DREQ `treq` is up (unknown ones said, and down)
  dreq(treq) {
    if (treq === PERMANENT) return true;
    const soc = this.soc;
    if (treq >= 24 && treq <= 27) {
      const spi = soc.spis[(treq - 24) >> 1], rx = treq & 1;
      return rx ? !!(spi.dmacr & 1) && spi.rxq.length > 0 : !!(spi.dmacr & 2) && spi.txq.length < 8;
    }
    if (treq >= 28 && treq <= 31) return soc.uarts[(treq - 28) >> 1].dreq(treq & 1);
    if (treq >= 32 && treq <= 43) return false;   // (PWM_WRAP: its pulses counted, pulse)
    if (treq >= 44 && treq <= 47) {
      const i2c = soc.i2cs[(treq - 44) >> 1], rx = treq & 1, cr = i2c.other.get(0x88) ?? 0;
      return rx ? !!(cr & 1) && i2c.rxq.length > 0 : !!(cr & 2) && i2c.txq.length < 16;
    }
    if (treq === 48) return soc.adc.dreq();
    if (treq >= 0x3b && treq <= 0x3e) return false;   // (a pacing timer: its pulses counted, tick)
    soc.say(`DMA: the DREQ ${treq} (TREQ_SEL) is not modelled: the channel waits`, `dma-treq-${treq}`);
    return false;
  }

  /** A DREQ's pulse (a PWM slice's wrap, PWM_WRAP0-11): each busy channel paced by it counts it (up to 63), a
   *  transfer each. */
  pulse(treq) {
    for (const c of this.ch) if (c.busy && ((c.ctrl >>> 17) & 0x3f) === treq) c.credit = Math.min(63, c.credit + 1);
    this.service();
  }

  // whether a busy channel is paced by pacing timer k
  paced(k) { return this.ch.some((c) => c.busy && ((c.ctrl >>> 17) & 0x3f) === 0x3b + k); }

  /** The pacing timers advanced `cycles` of clk_sys from t0 (ps): each pulse, at its cycle, to the channels it paces. */
  tick(cycles, t0) {
    const ps = this.soc.psPerCycle;
    for (let k = 0; k < 4; k++) {
      const x = this.timers[k] >>> 16, y = this.timers[k] & 0xffff;
      if (!x || !y) continue;
      if (!this.paced(k)) { this.phase[k] = (this.phase[k] + cycles * x) % y; continue; }
      let left = cycles, t = t0;
      while (left > 0) {
        const j = Math.max(1, Math.ceil((y - this.phase[k]) / x));   // (the cycle of its next pulse)
        if (j > left) { this.phase[k] += left * x; break; }
        left -= j;
        t += j * ps;
        this.phase[k] = Math.min(this.phase[k] + j * x - y, y - 1);   // (X above Y: a pulse each cycle)
        const was = this.soc.eventTime;
        this.soc.eventTime = t;
        this.pulse(0x3b + k);
        this.soc.eventTime = was;
        if (!this.paced(k)) { this.phase[k] = (this.phase[k] + left * x) % y; break; }
      }
    }
  }

  next() {
    let n = Infinity;
    for (let k = 0; k < 4; k++) {
      const x = this.timers[k] >>> 16, y = this.timers[k] & 0xffff;
      if (x && y && this.paced(k)) n = Math.min(n, Math.max(1, Math.ceil((y - this.phase[k]) / x)));
    }
    return n;
  }

  /** The channels' transfers their DREQs allow now (a peripheral's FIFO changed, a channel triggered). */
  service() {
    if (this.servicing) return;
    this.servicing = true;
    try {
      for (let moved = true; moved;) {
        moved = false;
        for (let n = 0; n < CHANNELS; n++) {
          const c = this.ch[n];
          while (c.busy && c.count > 0 && (c.credit > 0 || this.dreq((c.ctrl >>> 17) & 0x3f))) {
            if (c.credit > 0) c.credit--;
            this.transfer(n);
            moved = true;
          }
        }
      }
    } finally { this.servicing = false; }
  }

  // one transfer of channel n: its read, its write, its addresses moved on
  transfer(n) {
    const c = this.ch[n], size = 1 << ((c.ctrl >>> 2) & 3), bus = this.soc.bus;
    let v;
    try { v = bus.read(c.read, size); } catch (e) { if (e instanceof BusError) { this.error(n, READ_ERROR, c.read, 'read'); return; } throw e; }
    if (c.ctrl & (1 << 24) && size > 1) v = size === 2 ? ((v & 0xff) << 8) | ((v >>> 8) & 0xff) : ((v & 0xff) << 24 | (v & 0xff00) << 8 | (v >>> 8) & 0xff00 | v >>> 24) >>> 0;
    try { bus.write(c.write, size, v); } catch (e) { if (e instanceof BusError) { this.error(n, WRITE_ERROR, c.write, 'written'); return; } throw e; }
    c.read = this.step(c, c.read, size, 4, 5, 0);
    c.write = this.step(c, c.write, size, 6, 7, 1);
    c.count--;
    if (!c.count) this.finish(n);
  }

  // an address after a transfer: incremented (or decremented: _REV), wrapped in its ring (RING_SEL: 0 read, 1 write)
  step(c, addr, size, incr, rev, sel) {
    if (!((c.ctrl >>> incr) & 1)) return addr;
    const next = (addr + ((c.ctrl >>> rev) & 1 ? -size : size)) >>> 0, ring = (c.ctrl >>> 8) & 0xf;
    if (!ring || ((c.ctrl >>> 12) & 1) !== sel) return next;
    const mask = (1 << ring) - 1;
    return ((addr & ~mask) | (next & mask)) >>> 0;
  }

  error(n, bit, addr, what) {
    const c = this.ch[n];
    this.soc.say(`DMA: channel ${n}'s ${what} at 0x${(addr >>> 0).toString(16).toUpperCase()} failed (no memory or device there): the channel stopped`, `dma-error-${n}`);
    c.ctrl |= bit;
    c.busy = false;
    this.done(n);
  }

  finish(n) {
    this.ch[n].busy = false;
    this.done(n);
    const to = (this.ch[n].ctrl >>> 13) & 0xf;
    if (to !== n) this.trigger(to);
  }

  done(n) {
    if (!((this.ch[n].ctrl >>> 23) & 1)) this.intr = (this.intr | (1 << n)) >>> 0;
    this.update();
  }

  ints(k) { return ((this.intr & this.inte[k]) | this.intf[k]) >>> 0; }

  update() { for (let k = 0; k < 4; k++) this.interrupt(this.ints(k) !== 0, 10 + k); }

  read(off) {
    if (off < 0x400) {
      const n = off >> 6, reg = LAYOUTS[(off >> 4) & 3][(off >> 2) & 3], c = this.ch[n];
      return reg === 'ctrl' ? this.ctrl(n) : reg === 'count' ? (c.count | (c.reload & 0xf0000000)) >>> 0 : c[reg];
    }
    if (off === 0x400) return this.intr;
    if (off >= 0x404 && off < 0x440) {
      const k = (off - 0x404) >> 4, r = (off - 0x404) & 0xf;
      return r === 0 ? this.inte[k] : r === 4 ? this.intf[k] : r === 8 ? this.ints(k) : 0;
    }
    if (off === 0x450 || off === 0x464) return 0;   // (MULTI_CHAN_TRIGGER; CHAN_ABORT: done at once)
    if (off === 0x468) return CHANNELS;
    if (off >= 0x440 && off < 0x450) return this.timers[(off - 0x440) >> 2];
    return this.other.get(off) ?? 0;
  }

  write(off, value) {
    if (off < 0x400) {
      const n = off >> 6, layout = (off >> 4) & 3, i = (off >> 2) & 3, reg = LAYOUTS[layout][i], c = this.ch[n];
      if (reg === 'ctrl') {
        c.ctrl = (value & ~(BUSY | AHB_ERROR | READ_ERROR | WRITE_ERROR)) | (c.ctrl & ~value & (READ_ERROR | WRITE_ERROR));
        if ((value >>> 25) & 1) this.soc.say('DMA: the CRC sniffer (CTRL_TRIG\'s SNIFF_EN) is not modelled', 'dma-sniff');
        if (!(c.ctrl & EN) && c.busy) c.busy = false;   // (disabled: paused, as the DMA's; its count kept)
      } else if (reg === 'count') c.reload = value >>> 0;
      else c[reg] = value >>> 0;
      if (i === 3 && value !== 0) this.trigger(n);
      return;
    }
    if (off === 0x400) { this.intr = (this.intr & ~value) >>> 0; this.update(); return; }
    if (off >= 0x404 && off < 0x440) {
      const k = (off - 0x404) >> 4, r = (off - 0x404) & 0xf;
      if (r === 0) this.inte[k] = value & 0xffff;
      else if (r === 4) this.intf[k] = value & 0xffff;
      else if (r === 8) this.intr = (this.intr & ~value) >>> 0;
      this.update();
      return;
    }
    if (off === 0x450) { for (let n = 0; n < CHANNELS; n++) if ((value >>> n) & 1) this.trigger(n); return; }
    if (off === 0x464) { for (let n = 0; n < CHANNELS; n++) if ((value >>> n) & 1) this.ch[n].busy = false; return; }
    if (off === 0x454 && (value & 1)) this.soc.say('DMA: the CRC sniffer (SNIFF_CTRL) is not modelled', 'dma-sniff');
    if (off >= 0x440 && off < 0x450) { this.timers[(off - 0x440) >> 2] = value >>> 0; return; }
    this.other.set(off, value >>> 0);
  }
}
