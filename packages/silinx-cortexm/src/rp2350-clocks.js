// silinx-cortexm - the RP2350's clocks (#7038, phase 2; the RP2350 datasheet's chapter 8, the Pico SDK's
// hardware/regs/clocks.h, xosc.h, pll.h, rosc.h, ticks.h): the oscillators (XOSC, the Pico 2's 12 MHz crystal, stable
// once enabled; the ROSC at its nominal 11 MHz; the LPOSC's 32.768 kHz), PLL_SYS and PLL_USB (12 MHz / REFDIV × FBDIV /
// POSTDIV1 / POSTDIV2, locked once powered up), CLOCKS (clk_ref, clk_sys, clk_peri, clk_usb, clk_adc, clk_hstx: their
// sources, auxiliary sources, dividers and enables; SELECTED one-hot of the source, as the SDK polls it; the frequency
// counter FC0), and TICKS (the six tick generators: clk_ref divided by CYCLES, the timers', the watchdog's, the cores'
// SysTick reference). The frequencies are soc.clocks' ({ ref, sys, peri, usb, adc, hstx } Hz); a change of one tells
// the part (soc.clocksChanged()). The oscillators' start-up times and the PLLs' lock time are not modelled (each is
// ready at once); the GPIN inputs and the resus are not either.
import { Peripheral } from './rp2350-periph.js';

const ROSC_HZ = 11e6, XOSC_HZ = 12e6, LPOSC_HZ = 32768;
const ENABLE_KEY = 0xfab;
const TICK_NAMES = ['proc0', 'proc1', 'timer0', 'timer1', 'watchdog', 'riscv'];

/** XOSC (0x40048000): CTRL's ENABLE (0xfab on, 0xd1e off), STATUS (STABLE, ENABLED), STARTUP, COUNT. */
export class Xosc extends Peripheral {
  constructor(soc) { super(soc, 'XOSC', 0x40048000); this.reset(); }
  reset() { this.ctrl = 0; this.startup = 0xc4; this.count = 0; }
  get hz() { return ((this.ctrl >>> 12) & 0xfff) === ENABLE_KEY ? XOSC_HZ : 0; }
  read(off) {
    switch (off) {
      case 0x00: return this.ctrl;
      case 0x04: return this.hz ? (1 << 31) | (1 << 12) | (this.ctrl & 3) : this.ctrl & 3;
      case 0x0c: return this.startup;
      case 0x10: return this.count;
      default: return 0;
    }
  }
  write(off, value) {
    if (off === 0x00) { this.ctrl = value & 0xffffff; this.soc.clocksChanged(); }
    else if (off === 0x0c) this.startup = value & 0x113fff;
    else if (off === 0x10) this.count = 0;   // (a delay counter: done at once)
  }
}

/** ROSC (0x400e8000): its registers kept, its frequency the nominal one while enabled. */
export class Rosc extends Peripheral {
  constructor(soc) { super(soc, 'ROSC', 0x400e8000); this.reset(); }
  reset() { this.r = new Map([[0x00, 0xaa0], [0x04, 0x88], [0x18, 0x8]]); this.lfsr = 0xace1; }
  get hz() { return ((this.r.get(0) >>> 12) & 0xfff) === 0xd1e ? 0 : ROSC_HZ; }
  read(off) {
    if (off === 0x1c) return this.hz ? (1 << 31) | (1 << 12) : 0;   // STATUS: STABLE, ENABLED
    if (off === 0x20) {                                             // RANDOMBIT: a fixed LFSR's, runs repeatable
      this.lfsr = ((this.lfsr >>> 1) ^ (-(this.lfsr & 1) & 0xb400)) & 0xffff;
      return this.lfsr & 1;
    }
    return this.r.get(off) ?? 0;
  }
  write(off, value) { this.r.set(off, value >>> 0); if (off === 0) this.soc.clocksChanged(); }
}

/** A PLL (PLL_SYS 0x40050000, PLL_USB 0x40058000): CS (LOCK, BYPASS, REFDIV), PWR (PD, VCOPD, POSTDIVPD), FBDIV_INT,
 *  PRIM (POSTDIV1, POSTDIV2); its output from the XOSC. */
export class Pll extends Peripheral {
  constructor(soc, name, base) { super(soc, name, base); this.reset(); }
  reset() { this.cs = 1; this.pwr = 0x2d; this.fbdiv = 0; this.prim = 0x77000; }
  get vco() {
    const ref = this.soc.xosc.hz / (this.cs & 0x3f || 1);
    return (this.pwr & 0x21) || !this.fbdiv ? 0 : ref * this.fbdiv;
  }
  get locked() { return this.vco > 0; }
  get hz() {
    if (this.cs & 0x100) return this.soc.xosc.hz / (this.cs & 0x3f || 1);
    const p1 = (this.prim >>> 16) & 7, p2 = (this.prim >>> 12) & 7;
    return this.locked && !(this.pwr & 8) && p1 && p2 ? this.vco / (p1 * p2) : 0;
  }
  read(off) {
    switch (off) {
      case 0x00: return (this.cs | (this.locked ? 1 << 31 : 0)) >>> 0;
      case 0x04: return this.pwr;
      case 0x08: return this.fbdiv;
      case 0x0c: return this.prim;
      default: return 0;
    }
  }
  write(off, value) {
    switch (off) {
      case 0x00: this.cs = value & 0x13f; break;
      case 0x04: this.pwr = value & 0x2d; break;
      case 0x08: this.fbdiv = value & 0xfff; break;
      case 0x0c: this.prim = value & 0x77000; break;
      default: return;
    }
    this.soc.clocksChanged();
  }
}

// the clocks' registers: CTRL, DIV, SELECTED, 0xc apart
const CLOCK = { gpout0: 0x00, gpout1: 0x0c, gpout2: 0x18, gpout3: 0x24, ref: 0x30, sys: 0x3c, peri: 0x48, hstx: 0x54, usb: 0x60, adc: 0x6c };
const CTRL_RESET = { sys: 0x41 };

/** CLOCKS (0x40010000): the clock generators and FC0; soc.clocks the frequencies. */
export class Clocks extends Peripheral {
  constructor(soc) { super(soc, 'CLOCKS', 0x40010000, { irq: 30 }); this.reset(); }

  reset() {
    this.ctrl = {}; this.div = {};
    for (const k of Object.keys(CLOCK)) { this.ctrl[k] = CTRL_RESET[k] ?? 0; this.div[k] = 0x10000; }
    this.fc = { ref: 0, min: 0, max: 0x1ffffff, delay: 1, interval: 8, src: 0, result: 0 };
    this.other = new Map();
  }

  /** The frequencies of the generators, from their sources (Hz). */
  frequencies() {
    const s = this.soc, rosc = s.rosc.hz, xosc = s.xosc.hz, psys = s.pllSys.hz, pusb = s.pllUsb.hz;
    const aux = (k) => (this.ctrl[k] >>> 5) & 7, on = (k) => (this.ctrl[k] & (1 << 11)) !== 0;
    const intDiv = (k, bits) => { const d = (this.div[k] >>> 16) & ((1 << bits) - 1); return d || (1 << bits); };
    const refSrc = this.ctrl.ref & 3;
    const refIn = [rosc, [pusb, 0, 0, pusb][aux('ref') & 3], xosc, LPOSC_HZ][refSrc];
    const ref = refIn / intDiv('ref', 8);
    const sysIn = (this.ctrl.sys & 1) ? [psys, pusb, rosc, xosc, 0, 0, 0, 0][aux('sys')] : ref;
    const sysDiv = ((this.div.sys >>> 16) || 0x10000) + (this.div.sys & 0xffff) / 65536;
    const sys = sysIn / sysDiv;
    const peri = on('peri') ? [sys, psys, pusb, rosc, xosc, 0, 0, 0][aux('peri')] / intDiv('peri', 2) : 0;
    const usb = on('usb') ? [pusb, psys, rosc, xosc, 0, 0, 0, 0][aux('usb')] / intDiv('usb', 4) : 0;
    const adc = on('adc') ? [pusb, psys, rosc, xosc, 0, 0, 0, 0][aux('adc')] / intDiv('adc', 4) : 0;
    const hstx = on('hstx') ? [sys, psys, pusb, 0, 0, 0, 0, 0][aux('hstx')] / intDiv('hstx', 2) : 0;
    return { ref, sys, peri, usb, adc, hstx, rosc, xosc, pllSys: psys, pllUsb: pusb, lposc: LPOSC_HZ };
  }

  read(off) {
    for (const [k, base] of Object.entries(CLOCK)) {
      if (off === base) return k === 'sys' || k === 'ref' ? this.ctrl[k] : (this.ctrl[k] | (this.ctrl[k] & (1 << 11) ? 1 << 28 : 0)) >>> 0;
      if (off === base + 4) return this.div[k];
      if (off === base + 8) return k === 'ref' ? 1 << (this.ctrl.ref & 3) : k === 'sys' ? 1 << (this.ctrl.sys & 1) : 1;
    }
    switch (off) {
      case 0x8c: return this.fc.ref;
      case 0x90: return this.fc.min;
      case 0x94: return this.fc.max;
      case 0x98: return this.fc.delay;
      case 0x9c: return this.fc.interval;
      case 0xa0: return this.fc.src;
      case 0xa4: return this.fc.src ? 0x11 : 0;   // STATUS: DONE, PASS
      case 0xa8: return this.fc.result;
      default: return this.other.get(off) ?? 0;
    }
  }

  write(off, value) {
    for (const [k, base] of Object.entries(CLOCK)) {
      if (off === base) { this.ctrl[k] = value & ~(1 << 28); this.soc.clocksChanged(); return; }
      if (off === base + 4) { this.div[k] = value >>> 0; this.soc.clocksChanged(); return; }
      if (off === base + 8) return;
    }
    switch (off) {
      case 0x8c: this.fc.ref = value & 0xfffff; return;
      case 0x90: this.fc.min = value & 0x1ffffff; return;
      case 0x94: this.fc.max = value & 0x1ffffff; return;
      case 0x98: this.fc.delay = value & 7; return;
      case 0x9c: this.fc.interval = value & 15; return;
      case 0xa0: this.fc.src = value & 0xff; this.fc.result = this.count(this.fc.src); return;
      default: this.other.set(off, value >>> 0);
    }
  }

  /** FC0's result for source `src` (KHZ 29:5, FRAC 4:0), measured at once. */
  count(src) {
    const f = this.frequencies();
    const hz = [0, f.pllSys, f.pllUsb, f.rosc, f.rosc, f.xosc, 0, 0, f.ref, f.sys, f.peri, f.usb, f.adc, f.hstx, f.lposc][src] ?? 0;
    const khz = hz / 1000;
    return ((Math.floor(khz) << 5) | Math.round((khz % 1) * 32) & 31) >>> 0;
  }
}

/** TICKS (0x40108000): six generators of a tick every CYCLES of clk_ref while ENABLE (CTRL's RUNNING too). */
export class Ticks extends Peripheral {
  constructor(soc) { super(soc, 'TICKS', 0x40108000); this.reset(); }
  reset() { this.ctrl = new Uint32Array(6); this.cycles = new Uint32Array(6); }

  /** Generator `name`'s ticks per second (0: stopped). */
  rate(name) {
    const i = TICK_NAMES.indexOf(name);
    return this.ctrl[i] & 1 && this.cycles[i] ? this.soc.clocks.ref / this.cycles[i] : 0;
  }

  read(off) {
    const i = Math.floor(off / 12), r = off % 12;
    if (i >= 6) return 0;
    if (r === 0) return this.ctrl[i] & 1 ? 3 : 0;
    if (r === 4) return this.cycles[i];
    return 0;   // (COUNT: the count to the next tick, not kept)
  }

  write(off, value) {
    const i = Math.floor(off / 12), r = off % 12;
    if (i >= 6) return;
    if (r === 0) this.ctrl[i] = value & 1;
    else if (r === 4) this.cycles[i] = value & 0x1ff;
    else return;
    this.soc.clocksChanged();
  }
}
