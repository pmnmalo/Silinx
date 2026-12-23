// silinx-cortexm - the RA4M1's clocks and module stops (#10124): the SYSTEM block's oscillators (HOCO, its frequency the
// option bytes' OFS1.HOCOFRQ1; MOCO, 8 MHz; LOCO and the sub-clock, 32.768 kHz; the main oscillator and the PLL only with
// a crystal, which the Uno R4 Minima has none of), the clock source (SCKSCR), the dividers (SCKDIVCR: ICLK, the core's;
// PCLKA to PCLKD; FCLK), MEMWAIT above 32 MHz, the write protection (PRCR), MSTPCRA to MSTPCRD.
// An oscillator is stable as soon as it is on. Not modelled: the power modes' limits, the oscillation stop detection.
import { Block } from './ra4m1-periph.js';

const HOCO_HZ = { 0: 24e6, 2: 32e6, 4: 48e6, 5: 64e6 };
const SOURCES = ['HOCO', 'MOCO', 'LOCO', 'MOSC', 'SOSC', 'PLL'];
const DIV = { ICLK: 24, FCLK: 28, PCLKA: 12, PCLKB: 8, PCLKC: 4, PCLKD: 0 };
const REGS = { 0x0c: 2, 0x1c: 4, 0x20: 4, 0x26: 1, 0x2a: 1, 0x2b: 1, 0x31: 1, 0x32: 1, 0x36: 1, 0x38: 1, 0x3c: 1, 0xa0: 1, 0xa5: 1, 0xaa: 1, 0x3fe: 2, 0x410: 1, 0x480: 1, 0x481: 1, 0x490: 1 };
// the registers PRCR's PRC0 (the clocks') and PRC1 (the low power modes') protect
const PRC0 = new Set([0x20, 0x26, 0x2a, 0x2b, 0x31, 0x32, 0x36, 0x38, 0x480, 0x481, 0x490]);
const PRC1 = new Set([0x0c, 0xa0, 0xaa]);
const MHZ = (hz) => `${+(hz / 1e6).toFixed(3)} MHz`;

export class System extends Block {
  constructor(soc, { mosc = null } = {}) {
    super(soc, { name: 'SYSTEM', base: 0x4001e000 }, REGS, 0x800);
    this.mosc = mosc;
    this.mstp = new Block(soc, { name: 'MSTP', base: 0x40047000 }, { 0: 4, 4: 4, 8: 4 }, 0x10);
    this.mstp.read = (off) => this.stops[['MSTPCRB', 'MSTPCRC', 'MSTPCRD'][off / 4]];
    this.mstp.write = (off, v) => { this.stops[['MSTPCRB', 'MSTPCRC', 'MSTPCRD'][off / 4]] = v; };
    this.reset();
  }

  reset() {
    const ofs1 = this.soc.option(0x404);
    this.hoco = HOCO_HZ[(ofs1 >>> 12) & 7] ?? 24e6;
    this.stops = { MSTPCRA: 0xffbfff1c, MSTPCRB: 0xffffffff, MSTPCRC: 0xffffffff, MSTPCRD: 0xffffffff };
    this.r = { 0x20: 0x44044444, 0x26: 1, 0x2a: 1, 0x2b: 7, 0x32: 1, 0x36: (ofs1 >>> 8) & 1, 0x38: 0, 0xa0: 2, 0xa5: 5, 0x410: 1, 0x480: 1, 0x490: 0 };
    this.prcr = 0;
    this.update();
  }

  /** Whether a module's stop bit is set. */
  stopped({ reg, bit }) { return ((this.stops[reg] >>> bit) & 1) === 1; }

  /** An oscillator's frequency now, 0 when it does not run. */
  hz(source) {
    const on = (off) => !(this.r[off] & 1);
    if (source === 'HOCO') return on(0x36) ? this.hoco : 0;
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
    if (c.ICLK > 48e6) this.soc.say(`ICLK at ${MHZ(c.ICLK)}, past the RA4M1's 48 MHz`, `max-${c.ICLK}`);
    else if (c.ICLK > 32e6 && !(this.r[0x31] & 1)) this.soc.say(`ICLK at ${MHZ(c.ICLK)} needs a flash wait (MEMWAIT = 1): the part would fetch wrong instructions`, 'memwait');
    if (c.PCLKB > 32e6) this.soc.say(`PCLKB at ${MHZ(c.PCLKB)}, past the RA4M1's 32 MHz`, `max-pclkb-${c.PCLKB}`);
    this.soc.clocksChanged(c);
  }

  read(off) {
    if (off === 0x1c) return this.stops.MSTPCRA;
    if (off === 0x3fe) return this.prcr;
    if (off === 0x3c) return (this.hz('HOCO') ? 1 : 0) | (this.hz('MOSC') ? 8 : 0) | (this.hz('PLL') ? 0x20 : 0);
    return this.r[off] ?? 0;
  }

  write(off, v) {
    if (off === 0x3fe) { if (v >>> 8 === 0xa5) this.prcr = v & 0x0b; return; }
    if (off === 0x3c) return;
    const lock = PRC0.has(off) ? 0 : PRC1.has(off) ? 1 : null;
    if (lock !== null && !((this.prcr >>> lock) & 1)) {
      this.soc.say(`SYSTEM's register at 0x${(0x4001e000 + off).toString(16).toUpperCase()} written while PRCR protects it (PRC${lock} is 0): the write is lost`, `prcr-${lock}`);
      return;
    }
    if (off === 0x1c) { this.stops.MSTPCRA = v; return; }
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
    if (PRC0.has(off)) this.update();
  }
}
