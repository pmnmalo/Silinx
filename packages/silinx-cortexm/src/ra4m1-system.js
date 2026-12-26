// silinx-cortexm - the RA4M1's clocks and module stops (#10124): the SYSTEM block's oscillators (HOCO, its frequency the
// option bytes' OFS1.HOCOFRQ1; MOCO, 8 MHz; LOCO and the sub-clock, 32.768 kHz; the main oscillator and the PLL only with
// a crystal), the clock source (SCKSCR), the dividers (SCKDIVCR: ICLK, the core's;
// PCLKA to PCLKD; FCLK), MEMWAIT above 32 MHz, the operating power control modes' limits (OPCCR; the data sheet's tables
// 2.17 to 2.20, at 5 V), the write protection (PRCR), MSTPCRA to MSTPCRD: the manual's (R01UH0887) sections 6, 8, 10, 12.
// The reset flags (RSTSR0 to RSTSR2, section 5): the power-on's and the software reset's, the only two there are here.
// An oscillator is stable, and a mode entered, as soon as asked. Not modelled: the Subosc-speed mode, the oscillation
// stop detection, the ratios the clocks must keep.
import { Block } from './ra4m1-periph.js';

const HOCO_HZ = { 0: 24e6, 2: 32e6, 4: 48e6, 5: 64e6 };
const MODES = [['High-speed', 48e6, 32e6], ['Middle-speed', 12e6, 12e6], ['Low-voltage', 4e6, 4e6], ['Low-speed', 1e6, 1e6]];   // OPCCR's: ICLK's and PCLKB's most
const SOURCES = ['HOCO', 'MOCO', 'LOCO', 'MOSC', 'SOSC', 'PLL'];
const DIV = { ICLK: 24, FCLK: 28, PCLKA: 12, PCLKB: 8, PCLKC: 4, PCLKD: 0 };
const REGS = { 0x00: 1, 0x0c: 2, 0x1c: 4, 0x20: 4, 0x26: 1, 0x2a: 1, 0x2b: 1, 0x31: 1, 0x32: 1, 0x36: 1, 0x38: 1, 0x3c: 1, 0xa0: 1, 0xa2: 1, 0xa5: 1, 0xaa: 1, 0xc0: 2, 0x3fe: 2, 0x410: 1, 0x411: 1, 0x413: 1, 0x480: 1, 0x481: 1, 0x490: 1 };
// the registers PRCR's PRC0 (the clocks') and PRC1 (the low power modes') protect
const PRC0 = new Set([0x00, 0xa2, 0xa5, 0x413, 0x20, 0x26, 0x2a, 0x2b, 0x31, 0x32, 0x36, 0x38, 0x480, 0x481, 0x490]);
const PRC1 = new Set([0x0c, 0xa0, 0xaa]);
// what a software reset keeps: RSTSR1, RSTSR0, RSTSR2 (CWSF), SOSCCR, SOMCR, LOCOCR
const KEPT = [0xc0, 0x410, 0x411, 0x480, 0x481, 0x490], SWRF = 4;
const MHZ = (hz) => `${+(hz / 1e6).toFixed(3)} MHz`;

export class System extends Block {
  constructor(soc, { mosc = null } = {}) {
    super(soc, { name: 'SYSTEM', base: 0x4001e000 }, REGS, 0x800);
    this.mosc = mosc;
    this.mstp = new Block(soc, { name: 'MSTP', base: 0x40047000 }, { 0: 4, 4: 4, 8: 4 }, 0x10);
    this.mstp.read = (off) => this.stops[['MSTPCRB', 'MSTPCRC', 'MSTPCRD'][off / 4]];
    this.mstp.write = (off, v) => { this.stops[['MSTPCRB', 'MSTPCRC', 'MSTPCRD'][off / 4]] = v; soc.gated(); };
    this.reset();
  }

  reset() {
    const ofs1 = this.soc.option(0x404);
    this.stops = { MSTPCRA: 0xffbfffbe, MSTPCRB: 0xffffffff, MSTPCRC: 0xffffffff, MSTPCRD: 0xffffffff };
    this.soc.gated();
    this.r = { 0x00: ((ofs1 >>> 12) & 7) << 3, 0x20: 0x44044444, 0x26: 1, 0x2a: 1, 0x2b: 7, 0x32: 1, 0x36: (ofs1 >>> 8) & 1, 0x38: 0, 0xa0: 2, 0xa5: 5, 0xc0: 0, 0x410: 1, 0x411: 0, 0x480: 1, 0x490: 0 };
    this.prcr = 0;
    this.seen = {};   // the reset flags read as 1, that a 0 then clears
    this.update();
  }

  /** The software reset: what it keeps (tables 5.2, 5.3), RSTSR1's SWRF set. */
  softwareReset() {
    const kept = Object.fromEntries(KEPT.map((off) => [off, this.r[off]]));
    this.reset();
    Object.assign(this.r, kept);
    this.r[0xc0] |= SWRF;
    this.update();
  }

  /** Whether a module's stop bit is set. */
  stopped({ reg, bit }) { return ((this.stops[reg] >>> bit) & 1) === 1; }

  /** An oscillator's frequency now, 0 when it does not run. */
  hz(source) {
    const on = (off) => !(this.r[off] & 1);
    if (source === 'HOCO') return on(0x36) ? HOCO_HZ[(this.r[0] >>> 3) & 7] ?? 0 : 0;
    if (source === 'MOCO') return on(0x38) ? 8e6 : 0;
    if (source === 'LOCO') return on(0x490) ? 32768 : 0;
    if (source === 'SOSC') return on(0x480) ? 32768 : 0;
    if (source === 'MOSC') return on(0x32) ? this.mosc ?? 0 : 0;
    if (!on(0x2a) || !this.hz('MOSC')) return 0;
    return (this.mosc * ((this.r[0x2b] & 31) + 1)) / [1, 2, 4, 4][this.r[0x2b] >>> 6];
  }

  update() {
    const source = SOURCES[this.r[0x26]], hz = this.hz(source), d = this.r[0x20];
    const c = { source, system: hz };
    for (const [name, at] of Object.entries(DIV)) c[name] = hz / 2 ** Math.min(6, (d >>> at) & 7);
    this.clocks = c;
    const [mode, iclk, pclkb] = MODES[this.r[0xa0] & 3];
    if (c.ICLK > iclk) this.soc.say(`ICLK at ${MHZ(c.ICLK)}, past the ${MHZ(iclk)} of the ${mode} mode (OPCM in OPCCR)`, `max-${c.ICLK}-${mode}`);
    if (this.r[0x31] & 1 && mode !== 'High-speed') this.soc.say(`MEMWAIT is 1 in the ${mode} mode: only the High-speed mode allows it (OPCM in OPCCR)`, 'memwait-mode');
    if (c.ICLK > 32e6 && !(this.r[0x31] & 1)) this.soc.say(`ICLK at ${MHZ(c.ICLK)} needs a flash wait (MEMWAIT = 1): the part would fetch wrong instructions`, 'memwait');
    if (c.PCLKB > pclkb) this.soc.say(`PCLKB at ${MHZ(c.PCLKB)}, past the ${MHZ(pclkb)} of the ${mode} mode (OPCM in OPCCR)`, `max-pclkb-${c.PCLKB}-${mode}`);
    this.soc.clocksChanged(c);
  }

  read(off) {
    if (off === 0x1c) return this.stops.MSTPCRA;
    if (off === 0x3fe) return this.prcr;
    if (off === 0x3c) return (this.hz('HOCO') ? 1 : 0) | (this.hz('MOSC') ? 8 : 0) | (this.hz('PLL') ? 0x20 : 0);
    if (off === 0xc0 || off === 0x410) this.seen[off] |= this.r[off];
    return this.r[off] ?? 0;
  }

  write(off, v) {
    if (off === 0x3fe) { if (v >>> 8 === 0xa5) this.prcr = v & 0x0b; return; }
    if (off === 0x3c) return;
    if (off === 0xc0 || off === 0x410) { this.r[off] &= v | ~this.seen[off]; this.seen[off] = 0; return; }
    if (off === 0x411) { this.r[off] |= v & 1; return; }
    const lock = PRC0.has(off) ? 0 : PRC1.has(off) ? 1 : null;
    if (lock !== null && !((this.prcr >>> lock) & 1)) {
      this.soc.say(`SYSTEM's register at 0x${(0x4001e000 + off).toString(16).toUpperCase()} written while PRCR protects it (PRC${lock} is 0): the write is lost`, `prcr-${lock}`);
      return;
    }
    if (off === 0x1c) { this.stops.MSTPCRA = v; this.soc.gated(); return; }
    if (off === 0x26 && !this.hz(SOURCES[v & 7])) {
      this.soc.say(`SCKSCR selects ${SOURCES[v & 7] ?? 'no clock'}, which does not run: the clock is kept`, `source-${v & 7}`);
      return;
    }
    const was = this.r[off];
    this.r[off] = v;
    if (!this.hz(SOURCES[this.r[0x26]])) {
      this.r[off] = was;
      this.soc.say(`${this.clocks.source} is the system clock: it is not stopped`, 'source-stopped');
      return;
    }
    if (PRC0.has(off) || off === 0xa0) this.update();
  }
}

/** The flash cache's registers (44.4): FCACHEE kept, FCACHEIV back to 0 at once. The emulator's fetches take no wait. */
export class Fcache extends Block {
  constructor(soc) { super(soc, { name: 'FCACHE', base: 0x4001c100 }, { 0: 2, 4: 2 }, 0x10); this.reset(); }
  reset() { this.enabled = 0; }
  read(off) { return off === 0 ? this.enabled : 0; }
  write(off, v) { if (off === 0) this.enabled = v & 1; }
}
