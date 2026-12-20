// silinx-cortexm - the RP2350's ADC (#9139; the RP2350 datasheet's 12.4, the Pico SDK's hardware/regs/adc.h and
// hardware/adc.h): CS (EN, TS_EN, START_ONCE, START_MANY, READY, ERR, ERR_STICKY, AINSEL, RROBIN), RESULT, FCS (EN,
// SHIFT, ERR, DREQ_EN, EMPTY, FULL, UNDER, OVER, LEVEL, THRESH), FIFO (8 samples deep), DIV (INT.FRAC, 16.8), INTR,
// INTE, INTF, INTS (ADC_IRQ_FIFO: IRQ 35). A conversion takes 96 cycles of clk_adc; START_MANY starts one every
// 1 + INT + FRAC / 256 cycles (96 at least, back to back when DIV is 0); after each, RESULT, the FIFO (FCS.EN: the
// result, or its 8 bits with SHIFT), READY, and AINSEL moved on to RROBIN's next input. Its inputs: 0-3 GP26-GP29 (an
// analog pin's voltage, setAnalog, else its level: 0 V or 3.3 V, floating 0 V), 4 the temperature sensor (with TS_EN:
// 0.706 V, 27 °C); the RP2350B's 5-8 not on the RP2350A, said. The FIFO's interrupt, and the DMA's DREQ_ADC (48) with
// DREQ_EN, while its level reaches THRESH.
import { Peripheral } from './rp2350-periph.js';

const VDD = 3.3, CYCLES = 96, DEPTH = 8, SENSOR = 0.706;
const EN = 1, TS_EN = 2, START_ONCE = 4, START_MANY = 8, ERR_STICKY = 0x400;

export class Adc extends Peripheral {
  constructor(soc) {
    super(soc, 'ADC', 0x400a0000, { irq: 35, block: 'ADC' });
    this.reset();
  }

  reset() {
    this.cs = 0; this.result = 0; this.fcs = 0; this.div = 0; this.inte = 0; this.intf = 0;
    this.fifo = [];
    this.flags = 0;         // FCS's UNDER and OVER
    this.busyUntil = null;  // the conversion's end (ps)
    this.nextAt = null;     // START_MANY's next start (ps)
    this.update();
  }

  get ready() { return (this.cs & EN) !== 0 && this.busyUntil === null; }

  // a cycle of clk_adc (ps), 0 with no clock
  cyclePs() { const hz = this.soc.clocks.adc; return hz ? 1e12 / hz : 0; }

  start(t) {
    if (!(this.cs & EN) || this.busyUntil !== null) return;
    const c = this.cyclePs();
    if (!c) { this.soc.say('ADC: a conversion started with clk_adc stopped (CLOCKS\' CLK_ADC_CTRL): it never ends', 'adc-clock'); return; }
    this.busyUntil = t + CYCLES * c;
    if (this.cs & START_MANY) {
      const period = this.div ? Math.max(CYCLES, 1 + (this.div >>> 8) + (this.div & 0xff) / 256) : CYCLES;
      this.nextAt = t + period * c;
    }
    this.soc.cpu.due = 0;
  }

  // input n's 12-bit value
  sample(n) {
    let v;
    if (n < 4) {
      const p = this.soc.pins.get(`GP${26 + n}`);
      v = p?.analog ?? (p?.level === 1 ? VDD : 0);
    } else if (n === 4) v = this.cs & TS_EN ? SENSOR : 0;
    else { this.soc.say(`ADC: input ${n} is the RP2350B's (GPIO ${36 + n}), not on the RP2350A: it reads 0`, `adc-input-${n}`); v = 0; }
    return Math.max(0, Math.min(4095, Math.round(v / VDD * 4095)));
  }

  convert() {
    this.busyUntil = null;
    const n = (this.cs >>> 12) & 0xf;
    this.result = this.sample(n);
    if (this.fcs & 1) {
      if (this.fifo.length >= DEPTH) this.flags |= 0x800;
      else this.fifo.push(this.fcs & 2 ? this.result >>> 4 : this.result);
    }
    const rr = (this.cs >>> 16) & 0x1ff;
    if (rr) for (let k = 1; k <= 9; k++) { const m = (n + k) % 9; if ((rr >>> m) & 1) { this.cs = (this.cs & ~0xf000) | m << 12; break; } }
    this.update();
  }

  tick(cycles, t0) {
    const end = t0 + cycles * this.soc.psPerCycle;
    while (true) {
      if (this.busyUntil !== null && this.busyUntil <= end) this.convert();
      else if (this.busyUntil === null && this.nextAt !== null && this.nextAt <= end) { const at = this.nextAt; this.nextAt = null; this.start(at); }
      else break;
    }
  }

  next() {
    const at = this.busyUntil ?? this.nextAt;
    return at === null ? Infinity : Math.max(1, Math.ceil((at - this.soc.ps) / this.soc.psPerCycle));
  }

  get level() { return this.fifo.length; }
  get thresh() { return (this.fcs >>> 24) & 0xf; }

  /** DREQ_ADC: with DREQ_EN, while the FIFO's level reaches THRESH. */
  dreq() { return (this.fcs & 8) !== 0 && this.level >= this.thresh; }

  intr() { return this.level >= this.thresh ? 1 : 0; }

  update() {
    this.interrupt((this.intr() & this.inte) | this.intf);
    this.soc.dma?.service();
  }

  read(off, peek) {
    switch (off) {
      case 0x00: return (this.cs | (this.ready ? 0x100 : 0)) >>> 0;
      case 0x04: return this.result;
      case 0x08: return (this.fcs | this.flags | (this.level ? 0 : 0x100) | (this.level >= DEPTH ? 0x200 : 0) | this.level << 16) >>> 0;
      case 0x0c: {
        if (peek) return this.fifo[0] ?? 0;
        if (!this.fifo.length) { this.flags |= 0x400; return 0; }
        const v = this.fifo.shift();
        this.update();
        return v;
      }
      case 0x10: return this.div;
      case 0x14: return this.intr();
      case 0x18: return this.inte;
      case 0x1c: return this.intf;
      case 0x20: return (this.intr() & this.inte) | this.intf;
      default: return 0;
    }
  }

  write(off, value, changed = value) {
    switch (off) {
      case 0x00: {
        const was = this.cs;
        this.cs = value & 0x01fff00b & ~ERR_STICKY;
        if (!(this.cs & EN)) { this.busyUntil = null; this.nextAt = null; }
        if (value & START_ONCE || (this.cs & START_MANY && !(was & START_MANY))) this.start(this.soc.time);
        if (!(this.cs & START_MANY)) this.nextAt = null;
        break;
      }
      case 0x08:
        this.flags &= ~(changed & 0xc00);   // (UNDER, OVER: written 1, cleared)
        this.fcs = value & 0x0f00000f;
        break;
      case 0x10: this.div = value & 0xffffff; break;
      case 0x18: this.inte = value & 1; break;
      case 0x1c: this.intf = value & 1; break;
      default: break;
    }
    this.update();
  }
}
