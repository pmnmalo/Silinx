// silinx-cortexm - the RA4M1's serial peripheral interfaces (#10124), SPI0 and SPI1: a master (single or multi-master) and a
// slave, with their slave selects (the SPI operation, 4 wires) or without (the clock synchronous one, 3 wires); 8 to 16, 20, 24
// or 32 bits, the most or the least significant first, CPOL and CPHA; the parity and its self-diagnosis; the loopbacks; one
// frame waiting in the transmit buffer while another is shifted; the clock's auto-stop; the errors; the five events.
// The manual's (R01UH0887) section 31: RSPCK is PCLKA / (2 (SPBR + 1) 2^BRDV); a master's frame is SSL asserted, t1 (1 to 8 RSPCK,
// table 31.8), the clock's edges, t2 from the last one (31.9), SSL negated, t3 (1 to 8 RSPCK and 2 PCLKA, 31.10). A frame ends
// at its last sampling: the receive buffer filled, the next one taken from the transmit buffer (31.3.7). The error flags are
// cleared by a 0 written after they are read at 1 (31.2.4's note 1).
// A slave: each of its bits at the master's own edges, no delay; with CPHA 0 a frame starts at SSL0's assertion alone (31.3.10 (2)).
// Said once: a frame lost, a setting changed while the SPI is on, one the manual prohibits. Not modelled: the DTC and the DMAC.
import { Block } from './ra4m1-periph.js';
import { EVENTS } from './ra4m1-maps.js';

const SPMS = 1, TXMD = 2, MODFEN = 4, MSTR = 8, SPEIE = 0x10, SPTIE = 0x20, SPE = 0x40, SPRIE = 0x80;   // SPCR
const OVRF = 1, IDLNF = 2, MODF = 4, PERF = 8, UDRF = 0x10, SPTEF = 0x20, SPRF = 0x80, ERRORS = OVRF | MODF | PERF | UDRF;   // SPSR
const SPLP = 1, SPLP2 = 2, MOIFV = 0x10, MOIFE = 0x20;                              // SPPCR
const SPRDTD = 0x10, SPLW = 0x20, SPBYT = 0x40;                                     // SPDCR
const SPPE = 1, SPOE = 2, SPIIE = 4, PTE = 8, SCKASE = 0x10;                        // SPCR2
const CPHA = 1, CPOL = 2, LSBF = 0x1000, SPNDEN = 0x2000, SLNDEN = 0x4000, SCKDEN = 0x8000;   // SPCMD0
const CR = 0, SSLP = 1, PCR = 2, SR = 3, DR = 4, BR = 10, DCR = 11, CKD = 12, SSLND = 13, ND = 14, CR2 = 15, CMD = 16;
const REGS = { [CR]: 1, [SSLP]: 1, [PCR]: 1, [SR]: 1, [DR]: 4, [BR]: 1, [DCR]: 1, [CKD]: 1, [SSLND]: 1, [ND]: 1, [CR2]: 1, [CMD]: 2 };
const BITS = { [CR]: 0xff, [SSLP]: 0xf, [PCR]: 0x33, [BR]: 0xff, [DCR]: 0x70, [CKD]: 7, [SSLND]: 7, [ND]: 7, [CR2]: 0x1f, [CMD]: 0xff7f };
const NAMES = { [CR]: 'SPCR', [SSLP]: 'SSLP', [PCR]: 'SPPCR', [BR]: 'SPBR', [CKD]: 'SPCKD', [SSLND]: 'SSLND', [ND]: 'SPND', [CR2]: 'SPCR2', [CMD]: 'SPCMD0' };
// (what of each register is not to be changed while SPE is 1; a slave's rate and delays are not used)
const FIXED = { [CR]: MSTR | MODFEN | TXMD, [SSLP]: 0xf, [PCR]: 0x33, [CR2]: SPPE | SPOE | SCKASE, [CMD]: 0xff7f }, MASTERS = { [BR]: 0xff, [CKD]: 7, [SSLND]: 7, [ND]: 7 };
const LENGTHS = [20, 24, 32, 32, 8, 8, 8, 8, 9, 10, 11, 12, 13, 14, 15, 16];        // (SPCMD0's SPB)
const maskOf = (n) => (n === 32 ? 0xffffffff : 2 ** n - 1);
const ones = (v) => { let n = 0; for (let x = v >>> 0; x; x = (x & (x - 1)) >>> 0) n++; return n; };

export class Spi extends Block {
  constructor(soc, spec) {
    super(soc, spec, REGS, 0x100);
    soc.onLevel((pin, level) => this.edge(pin, level));
    this.reset();
  }

  reset() {
    this.r = Object.fromEntries(Object.keys(REGS).map((o) => [o, 0]));
    this.r[BR] = 0xff; this.r[CMD] = 0x070d;
    this.sr = SPTEF;
    this.seen = 0;          // (the error flags read at 1)
    this.tx = null;         // the transmit buffer's frame, waiting
    this.last = 0;          // what was last written to it
    this.rx = 0;            // the receive buffer
    this.shift = null;      // the frame in the shift register: { word, n, k (its next bit), in }
    this.steps = null;      // a master's sequence: [{ after (cycles), do }], its next one's `left`
    this.stalled = false;   // (the clock's auto-stop)
    this.sck = 0;           // the clock's phase: 1 between a leading edge and its trailing one
    this.data = 0;          // the output's level: MOSI's, or a slave's MISO's
    this.select = false;    // a master's SSL asserted
    this.busy = false;      // a slave's frame begun
    this.chosen = false;    // a slave's SSL0 asserted
  }

  get cr() { return this.r[CR]; }
  get on() { return !!(this.cr & SPE); }
  get master() { return !!(this.cr & MSTR); }
  get wires3() { return !!(this.cr & SPMS); }
  get multi() { return (this.cr & (MSTR | MODFEN | SPMS)) === (MSTR | MODFEN); }
  get bits() { return LENGTHS[(this.r[CMD] >>> 8) & 15]; }
  event(name) { this.soc.icu.event(EVENTS[`${this.name}_${name}`], name === 'SPTI' || name === 'SPRI'); }

  /** A PCLKA's, and half an RSPCK's, time in the core's cycles. */
  get pclka() { const c = this.soc.system.clocks; return c.ICLK / c.PCLKA; }
  get half() { return (this.r[BR] + 1) * 2 ** ((this.r[CMD] >>> 2) & 3) * this.pclka; }

  // the pins

  /** SSL0's level asserted from outside: a slave's, or another master's. */
  selected() {
    const pin = this.soc.io.pinFor(this.name, 'SSL0'), level = pin ? this.soc.pinLevel(pin) : null;
    return level !== null && level === (this.r[SSLP] & 1);
  }

  output(signal) {
    if (!this.clocked) return null;
    const polarity = this.r[CMD] & CPOL ? 1 : 0;
    if (!this.master) return signal === 'MISO' && this.on && (this.wires3 || this.selected()) ? this.data : null;
    if (signal === 'MISO' || (this.multi && (signal === 'SSL0' || this.selected()))) return null;
    if (signal === 'RSPCK') return this.sck ^ polarity;
    if (signal === 'MOSI') return !this.wires3 && !this.select && this.r[PCR] & MOIFE ? (this.r[PCR] & MOIFV ? 1 : 0) : this.data;
    if (this.wires3) return null;
    const n = Number(signal[3]), active = (this.r[SSLP] >>> n) & 1;
    return this.select && ((this.r[CMD] >>> 4) & 7) === n ? active : 1 - active;
  }

  drive(t) { this.soc.eventTime = t; this.soc.io.refreshOf(this.name); }

  // the frames

  /** The transmit buffer's frame taken by the shift register, when it is empty. */
  take() {
    if (this.shift || this.tx === null || !this.on) return;
    const n = this.bits, lsb = !!(this.r[CMD] & LSBF), c2 = this.r[CR2];
    let word = this.tx;
    if (c2 & SPPE && !(c2 & PTE)) {   // (its last bit sent the parity's: 31.3.4 (2))
      const at = lsb ? n - 1 : 0, rest = (word & maskOf(n) & ~(2 ** at)) >>> 0;
      word = ((word & ~(2 ** at)) | (((ones(rest) & 1) ^ (c2 & SPOE ? 1 : 0)) ? 2 ** at : 0)) >>> 0;
    }
    this.shift = { word, n, lsb, k: 0, in: 0 };
    this.tx = null;
    this.sr |= SPTEF;
    if (this.cr & SPTIE) this.event('SPTI');
    if (this.master) this.begin();
  }

  /** The place of the frame's bit `k`, in the order they are sent. */
  place(f, k) { return 2 ** (f.lsb ? k : f.n - 1 - k); }
  put() { const f = this.shift; this.data = (f.word & this.place(f, f.k)) ? 1 : 0; }

  /** A bit sampled; the last one ends the frame. */
  sample() {
    const f = this.shift, loop = this.r[PCR] & (SPLP | SPLP2);
    const pin = loop ? null : this.soc.io.pinFor(this.name, this.master ? 'MISO' : 'MOSI');
    const level = loop ? (loop & SPLP2 ? this.data : 1 - this.data) : (pin && this.soc.pinLevel(pin)) ?? 0;
    if (level) f.in = (f.in | this.place(f, f.k)) >>> 0;
    if (++f.k === f.n) this.ended();
  }

  ended() {
    const f = this.shift, c2 = this.r[CR2];
    this.shift = null;
    this.busy = false;
    if (!(this.cr & TXMD)) {
      if (this.sr & SPRF) this.raise(OVRF);
      else if (!(this.sr & OVRF)) {
        this.rx = ((f.word & ~maskOf(f.n)) | f.in) >>> 0;
        this.sr |= SPRF;
        if (this.cr & SPRIE) this.event('SPRI');
        if (c2 & SPPE && (ones(f.in) & 1) !== (c2 & SPOE ? 1 : 0)) this.raise(PERF);
      }
    }
    this.take();
  }

  raise(flags) {
    this.sr |= flags;
    this.soc.icu.hold(EVENTS[`${this.name}_SPEI`], !!(this.cr & SPEIE));
  }

  // the master

  /** The shift register's frame sent: its steps, after those of the frame before it. */
  begin() {
    if (this.steps) return;
    const c = this.r[CMD], h = this.half, delay = (on, off) => 2 * h * (c & on ? this.r[off] + 1 : 1);
    const t1 = delay(SCKDEN, CKD), t2 = delay(SLNDEN, SSLND), t3 = delay(SPNDEN, ND) + 2 * this.pclka;
    this.sr |= IDLNF;
    this.steps = [{ after: t1, do: 'edge' }, ...Array(2 * this.shift.n - 1).fill({ after: h, do: 'edge' }), { after: t2, do: 'negate' }, { after: t3, do: 'next' }];
    this.left = t1;
    this.select = true;
    if (!(c & CPHA)) this.put();
    this.soc.io.refreshOf(this.name);
  }

  /** The clock's next edge: a leading one, or a trailing one. */
  clock(t) {
    const leading = !this.sck, samples = leading === !(this.r[CMD] & CPHA);
    if (samples && this.shift?.k === this.shift?.n - 1 && this.sr & SPRF && this.r[CR2] & SCKASE && !(this.cr & TXMD)) { this.stalled = true; return false; }
    this.soc.eventTime = t;
    // (the last trailing edge with CPHA 0: its frame over, the next one's bits not yet out)
    if (samples) this.sample(); else if (this.steps.length > 3) this.put();
    this.sck ^= 1;
    this.drive(t);
    return true;
  }

  tick(cycles, t0) {
    if (!this.clocked) return;
    let done = 0;
    while (this.steps && !this.stalled) {
      const step = Math.min(this.left, cycles - done);
      done += step;
      this.left -= step;
      if (this.left > 1e-9) break;
      const t = t0 + done * this.soc.psPerCycle, what = this.steps[0].do;
      if (what === 'edge' && !this.clock(t)) break;
      if (!this.steps) break;   // (a mode fault its own edge made)
      this.steps.shift();
      if (what === 'negate') { this.select = false; this.drive(t); }
      if (this.steps.length) { this.left = this.steps[0].after; continue; }
      this.steps = null;
      this.soc.eventTime = t;
      if (this.shift) this.begin(); else this.idle();
    }
  }

  idle() {
    this.sr &= ~IDLNF;
    if (this.r[CR2] & SPIIE) this.event('SPII');
    this.event('SPTEND');
  }

  next() { return this.steps && !this.stalled && this.clocked ? Math.max(1, Math.ceil(this.left)) : Infinity; }

  // the slave, and another master's select

  edge(pin, level) {
    if (!this.clocked || (this.master && !this.multi)) return;
    if (!this.wires3 && this.soc.io.pinFor(this.name, 'SSL0') === pin) {
      const chosen = this.selected();
      if (this.master) { if (chosen && this.on) this.modeFault(); else this.soc.io.refreshOf(this.name); return; }
      if (!this.on || chosen === this.chosen) return;
      this.chosen = chosen;
      if (!chosen) this.deselected(); else if (!(this.r[CMD] & CPHA) && this.start()) this.put();
      this.soc.io.refreshOf(this.name);
      return;
    }
    if (!this.on || this.master || level === null || !(this.wires3 || this.chosen) || this.soc.io.pinFor(this.name, 'RSPCK') !== pin) return;
    const leading = level !== (this.r[CMD] & CPOL ? 1 : 0), cpha = !!(this.r[CMD] & CPHA);
    if (leading && !this.busy) {
      if (cpha) this.start();
      else this.soc.say(`${this.name}: a slave with CPHA 0 takes one frame at each assertion of SSL0: the clock that follows it is ignored`, `cpha-${this.name}`);
    }
    if (!this.busy) return;
    if (leading !== cpha) { this.sample(); if (!this.shift && this.wires3) this.event('SPTEND'); } else { this.put(); this.soc.io.refreshOf(this.name); }
  }

  /** A slave's frame begun: its data must be there. */
  start() {
    if (!this.shift) { this.raise(MODF | UDRF); this.fault(); return false; }
    this.busy = true;
    return true;
  }

  deselected() {
    if (this.busy) {
      if (this.cr & MODFEN) { this.modeFault(); return; }
      this.soc.say(`${this.name}: SSL0 negated in the middle of a frame (SPCR's MODFEN is 0: no mode fault): the frame is lost`, `cut-${this.name}`);
      this.shift = null;
      this.busy = false;
      this.take();
    } else if (!this.shift) this.event('SPTEND');
  }

  modeFault() { this.raise(MODF); this.fault(); }

  /** SPE cleared by an error. */
  fault() { this.r[CR] &= ~SPE; this.drop(); if (this.cr & SPTIE) this.event('SPTI'); }

  /** The function is off (31.3.9 (1)): the transfer dropped, the transmit buffer emptied, the flags but SPTEF's kept. */
  drop() {
    const was = this.sr & IDLNF;
    this.shift = this.tx = this.steps = null;
    this.stalled = this.select = this.busy = this.chosen = false;
    this.sck = 0;
    this.sr = (this.sr | SPTEF) & ~IDLNF;
    if (was && this.r[CR2] & SPIIE) this.event('SPII');
    this.soc.io.refreshOf(this.name);
  }

  // the registers

  /** SPDR as SPDCR says it is accessed: a word, a halfword (SPDR_HA) or a byte. */
  width(n) {
    const c = this.r[DCR], w = c & SPBYT ? 1 : c & SPLW ? 4 : 2;
    if (n !== w) this.soc.say(`${this.name}: SPDR accessed by ${8 * n} bits where SPDCR (SPBYT, SPLW) says ${8 * w}: prohibited`, `width-${this.name}`);
    return Math.min(n, 4);
  }

  load(off, n, peek) {
    if (off < DR || off >= DR + 4) return super.load(off, n, peek);
    const size = peek ? n : this.width(n), v = this.r[DCR] & SPRDTD ? (this.sr & SPTEF ? this.last : 0) : this.rx;
    if (!peek && !(this.r[DCR] & SPRDTD)) {
      this.sr &= ~SPRF;
      if (this.stalled) { this.stalled = false; this.left = 1; this.soc.cpu.due = 0; }
    }
    return ((v >>> (8 * (off - DR))) & maskOf(8 * size)) >>> 0;
  }

  store(off, n, value) {
    if (off < DR || off >= DR + 4) { super.store(off, n, value); return; }
    this.width(n);
    if (!this.on) { this.soc.say(`${this.name}: SPDR written with the SPI off (SPCR's SPE): the frame is lost`, `off-${this.name}`); return; }
    if (!(this.sr & SPTEF)) { this.soc.say(`${this.name}: SPDR written while its transmit buffer is full (SPSR's SPTEF is 0): the frame is lost`, `full-${this.name}`); return; }
    this.lengths();
    this.tx = this.last = (value & maskOf(8 * n)) >>> 0;
    this.sr &= ~SPTEF;
    this.take();
  }

  read(off, peek) {
    if (off !== SR) return this.r[off];
    if (!peek) this.seen |= this.sr & ERRORS;
    return this.sr;
  }

  write(off, v) {
    if (off === SR) {
      this.sr &= ~(~v & this.seen & ERRORS);
      this.seen &= this.sr;
      if (!(this.sr & ERRORS)) this.soc.icu.hold(EVENTS[`${this.name}_SPEI`], false);
      return;
    }
    const was = this.r[off];
    v &= BITS[off];
    if (off === CR) { this.control(was, v); return; }
    if (this.on && (was ^ v) & ((FIXED[off] ?? 0) | (this.master ? MASTERS[off] ?? 0 : 0))) this.changed(off);
    this.r[off] = v;
    if (off === CMD) this.lengths();
    this.soc.io.refreshOf(this.name);
  }

  control(was, v) {
    if (v & SPE && this.sr & MODF) {
      this.soc.say(`${this.name}: SPCR's SPE set while SPSR's MODF is 1: it stays 0`, `modf-${this.name}`);
      v &= ~SPE;
    }
    if (was & v & SPE && (was ^ v) & FIXED[CR]) this.changed(CR);
    this.r[CR] = v;
    if (!(v & SPTIE)) this.soc.icu.discard(EVENTS[`${this.name}_SPTI`]);
    if (!(v & SPRIE)) this.soc.icu.discard(EVENTS[`${this.name}_SPRI`]);
    this.soc.icu.hold(EVENTS[`${this.name}_SPEI`], !!(v & SPEIE) && !!(this.sr & ERRORS));
    if (!((was ^ v) & SPE)) { this.soc.io.refreshOf(this.name); return; }
    if (v & SPE) {
      if (!this.master) { this.sr |= IDLNF; this.chosen = !this.wires3 && this.selected(); }
      if (!this.master && this.wires3 && !(this.r[CMD] & CPHA)) this.soc.say(`${this.name}: a slave without SSL0 (SPCR's SPMS) with CPHA 0: prohibited`, `spms-${this.name}`);
      this.soc.io.refreshOf(this.name);
      if (this.multi && this.selected()) { this.modeFault(); return; }
    } else this.drop();
    if (v & SPTIE) this.event('SPTI');
  }

  changed(off) { this.soc.say(`${this.name}: ${NAMES[off]} changed while the SPI is on (SPCR's SPE is 1): prohibited`, `on-${this.name}`); }

  /** The length and the select SPCMD0 asks for, against SPDCR's access. */
  lengths() {
    const c = this.r[DCR], n = this.bits, sel = (this.r[CMD] >>> 4) & 7;
    if (this.on && c & SPBYT ? n !== 8 : this.on && !(c & SPLW) && n > 16) this.soc.say(`${this.name}: ${n} bits (SPCMD0's SPB) with SPDR accessed by ${c & SPBYT ? 8 : 16} (SPDCR): prohibited`, `length-${this.name}`);
    if (sel > 3 && this.on && this.master && !this.wires3) this.soc.say(`${this.name}: SPCMD0's SSLA ${sel}: prohibited, no slave is selected`, `ssla-${this.name}`);
  }
}
