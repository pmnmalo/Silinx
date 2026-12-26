// silinx-cortexm - the RA4M1's I²C bus interfaces (#10124), IIC0 and IIC1: a master and a slave, by the levels of their SCL and
// SDA pins (open drain: each pulled low or released to the bus's pull-up), so that a slave's clock stretching, another master's
// clock and an arbitration are what the bus makes of them; the start, restart and stop conditions; the acknowledge; one byte waiting
// in ICDRT or ICDRR; the automatic low-holds; three slave addresses of 7 or 10 bits, the general call, the device ID and SMBus's
// host; the timeout; the extra clock; the four events.
// The manual's (R01UH0887) section 29. SCL is counted from its own edges (29.4): high for BRH + n, low for BRL + n cycles of
// IICφ, PCLKB / 2^CKS, n the formulas' of 29.2.16: 1 with no synchronization (SCLE 0), else 3 (CKS 0) or 2, and the noise filter's
// stages; the bus's rise and fall times are the bench's. SDA changes after SCL's fall by the filter's and ICMR2's delay (29.5).
// A flag is cleared by a 0 written after it is read at 1.
// Said once: a line without its pull-up or its pin, a byte lost, a setting the manual prohibits. Not modelled: the wakeup, the
// noise filter's rejection of a glitch, ICMR1's BC written, the DTC and the DMAC.
import { Block } from './ra4m1-periph.js';
import { EVENTS } from './ra4m1-maps.js';

const CR1 = 0, CR2 = 1, MR1 = 2, MR2 = 3, MR3 = 4, FER = 5, SER = 6, IER = 7, SR1 = 8, SR2 = 9, SARL = 10, BRL = 16, BRH = 17, DRT = 18, DRR = 19, WUR = 22, WUR2 = 23;
const CLO = 0x20, SOWP = 0x10, SCLO = 8, SDAO = 4, IICRST = 0x40, ICE = 0x80;        // ICCR1
const ST = 2, RS = 4, SP = 8, TRS = 0x20, MST = 0x40, BBSY = 0x80;                   // ICCR2
const BCWP = 8, MTWP = 0x80;                                                         // ICMR1
const TMOS = 1, TMOL = 2, TMOH = 4, DLCS = 0x80;                                     // ICMR2
const ACKBR = 4, ACKBT = 8, ACKWP = 0x10, RDRFS = 0x20, WAIT = 0x40, SMBS = 0x80;    // ICMR3
const TMOE = 1, MALE = 2, NALE = 4, SALE = 8, NACKE = 0x10, NFE = 0x20, SCLE = 0x40; // ICFER
const GCAE = 8, DIDE = 0x20, HOAE = 0x80, GCA = 8, DID = 0x20, HOA = 0x80;           // ICSER, ICSR1
const TMOF = 1, AL = 2, START = 4, STOP = 8, NACKF = 0x10, RDRF = 0x20, TEND = 0x40, TDRE = 0x80;   // ICSR2; ICIER's enables, bit by bit
const ERRORS = TMOF | AL | START | STOP | NACKF;
const RESET = { [CR1]: 0, [MR1]: 0, [MR2]: 6, [MR3]: 0, [FER]: 0x72, [SER]: 9, [IER]: 0, [BRL]: 31, [BRH]: 31, [WUR]: 0x10, [WUR2]: 1 };
const BITS = { [MR1]: 0xf0, [MR2]: 0xf7, [FER]: 0x7f, [SER]: 0xaf, [IER]: 0xff, [BRL]: 31, [BRH]: 31, [WUR]: 0xf1, [WUR2]: 1 };
const REGS = Object.fromEntries([...Array.from({ length: 20 }, (_, o) => o), WUR, WUR2].map((o) => [o, 1]));

export class Iic extends Block {
  constructor(soc, spec) {
    super(soc, spec, REGS, 0x100);
    soc.onLevel((pin, level) => this.edge(pin, level));
    this.scl = this.sda = 1;   // (the lines, as last seen)
    this.reset();
  }

  reset() {
    this.r = { ...RESET };
    for (let y = 0; y < 6; y++) this.r[SARL + y] = 0;
    this.drt = 0xff; this.drr = 0;
    this.cr2 = 0;
    this.quiet();
  }

  /** The internal reset's part (table 29.11): the flags, the transfer, the lines released; BBSY and the settings kept. */
  quiet() {
    this.cr2 &= BBSY;
    this.sr1 = this.sr2 = 0;
    this.seen1 = this.seen2 = 0;   // (the flags read at 1)
    this.out = { SCL: 1, SDA: 1 };
    this.t = { clk: undefined, sda: undefined, free: undefined, timeout: undefined };   // the counts, in the core's cycles (undefined: none): clk (its end this.then), sda (this.level), free, timeout
    this.then = null;
    this.level = 1;                // SDA's next level
    this.k = 0;                    // SCL's rises since the frame's start
    this.in = 0;                   // the bits seen
    this.shift = null;             // ICDRS, to send
    this.cond = null;              // a condition being made: 'start', 'restart', 'stop'
    this.extra = false;            // CLO's clock
    this.addr = false;             // the frame after a start condition: an address
    this.fresh = false;            // (no byte since it)
    this.more = null;              // a slave's address going on: 'ten' (a 10-bit one's lower bits), 'did'
    this.ten = 0;                  // the slave addresses whose upper bits matched
    this.found = null;             // the address's match: { ack, flags, tx, rx, more }
    this.active = false;           // a slave addressed
    this.first = false;            // a master's read: the address's RDRF not yet read
    this.waits = false;            // WAIT holds after this byte
    this.acked = false;            // RDRFS's hold released
    this.done = false;             // a slave's transmission over
    this.events();
  }

  get on() { return this.clocked && (this.r[CR1] & (ICE | IICRST)) === ICE; }
  get master() { return !!(this.cr2 & MST); }
  get sends() { return !!(this.cr2 & TRS); }
  get busy() { return !!(this.cr2 & BBSY); }
  get mine() { return this.master || this.active; }

  // the times, in the core's cycles

  get pclkb() { const c = this.soc.system.clocks; return c.ICLK / c.PCLKB; }
  get phi() { return this.pclkb * 2 ** ((this.r[MR1] >>> 4) & 7); }
  get stages() { return this.r[FER] & NFE ? (this.r[MR3] & 3) + 1 : 0; }
  /** SCL's low or high time (29.2.16's expressions). */
  period(reg) { return ((this.r[reg] & 31) + (this.r[FER] & SCLE ? (this.r[MR1] & 0x70 ? 2 : 3) + this.stages : 1)) * this.phi; }
  get delay() { return ((this.r[MR2] >>> 4) & 7) * (this.r[MR2] & DLCS ? 2 : 1) * this.phi; }

  clk(cycles, then) { this.t.clk = cycles; this.then = then; }

  // the pins

  output(signal) { return this.clocked && this.r[CR1] & ICE && !this.out[signal] ? 0 : null; }
  drive(line, v) { if (this.out[line] === v) return; this.out[line] = v; this.soc.io.refreshOf(this.name); }
  pin(line) { return this.soc.io.pinFor(this.name, line); }

  /** SDA's next level, after its delay: after SCL's fall as the filter sees it, or alone for a condition's. */
  put(v, after = this.pclkb + this.stages * this.phi) {
    this.level = v;
    const wait = after + this.delay;
    if (this.t.clk <= wait && this.then === 'rise') this.t.clk = this.period(BRL);   // (its setup kept)
    if (wait) this.t.sda = wait; else { this.t.sda = undefined; this.drive('SDA', v); }
  }

  edge(pin, level) {
    if (!this.clocked || !(this.r[CR1] & ICE)) return;
    if (level === null) { if (this.pin('SCL') === pin && this.out.SCL && !this.scl && this.t.clk === undefined) this.clk(this.period(BRL), 'pull-up'); return; }
    const line = this.pin('SCL') === pin ? 'scl' : this.pin('SDA') === pin ? 'sda' : null;
    if (!line || this[line] === level) return;
    this[line] = level;
    if (this.r[CR1] & IICRST) return;
    if (line === 'scl') { this.t.timeout = undefined; if (level) this.rose(); else this.fell(); } else if (this.scl) { if (level) this.stopped(); else this.began(); }
    this.update();
  }

  // the conditions

  /** ST: a start condition, once the bus is free. */
  start() {
    if (this.cond || !this.on || this.busy || !(this.cr2 & ST) || !this.scl) return;
    const lost = ['SCL', 'SDA'].filter((l) => !this.pin(l));
    if (lost.length) { this.soc.say(`${this.name}: a start condition asked with no pin given to its ${lost.join(' nor its ')} (PmnPFS): it is not sent`, `pin-${this.name}`); return; }
    for (const [reg, name] of [[BRL, 'ICBRL'], [BRH, 'ICBRH']]) {
      if (this.stages && (this.r[reg] & 31) <= this.stages) this.soc.say(`${this.name}: ${name}'s ${this.r[reg] & 31} with ${this.stages} noise filter stages (ICMR3's NF): it is to be at least ${this.stages + 1}`, `br-${this.name}`);
    }
    if (!this.sda) { if (this.r[FER] & MALE) this.lose(); return; }
    this.cond = 'start';
    this.put(0, 0);
  }

  /** A start or restart condition seen: this one's own, or another master's. */
  began() {
    const own = !this.out.SDA && (this.cond === 'start' || this.cond === 'restart');
    this.t.free = undefined;
    this.cond = null;
    this.cr2 = (this.cr2 | BBSY) & ~SP;
    this.sr2 |= START;
    Object.assign(this, { k: 0, in: 0, shift: null, addr: true, fresh: true, more: null, found: null, active: false, first: false, waits: false, acked: false, done: false });
    if (own) {
      this.cr2 = (this.cr2 & ~(ST | RS)) | MST | TRS;
      this.empty();
      this.clk(this.period(BRH), 'fall');
      return;
    }
    if (this.master || this.cr2 & ST) { if (this.r[FER] & MALE) this.lose(); return; }
    this.cr2 &= ~TRS;
    this.sr2 &= ~TDRE;
  }

  stopped() {
    if (!this.busy) return;
    if (this.cr2 & SP) this.r[MR3] &= ~ACKBT;
    this.cr2 &= BBSY | ST | RS;
    this.sr1 = 0;
    this.sr2 = (this.sr2 & ~(TDRE | TEND | START)) | STOP;
    Object.assign(this, { cond: null, k: 0, shift: null, addr: false, found: null, active: false, first: false, extra: false });
    this.t.clk = undefined;
    this.release();
    this.t.free = this.period(BRL);   // (the bus free time: BBSY then 0)
  }

  /** A restart or a stop condition asked, between two bytes. */
  asked() {
    if (!this.master || this.k || this.scl || this.cond || this.extra || !(this.cr2 & (SP | RS))) return;
    if (!this.sends && !(this.sr2 & NACKF) && (this.first || this.waiting)) return;   // (29.3.4: once ICDRR is read)
    this.cond = this.cr2 & RS ? 'restart' : 'stop';
    this.drive('SCL', 0);
    this.put(this.cond === 'restart' ? 1 : 0);
    this.clk(this.period(BRL), 'rise');
  }

  /** The arbitration lost: the lines released, a slave from now on. */
  lose() {
    this.cr2 &= ~(MST | TRS | ST | RS | SP);
    this.sr2 = (this.sr2 | AL) & ~TDRE;
    this.cond = this.shift = null;
    this.active = this.first = this.extra = false;
    this.t.clk = undefined;
    this.release();
  }

  release() { this.t.sda = undefined; this.level = 1; this.drive('SDA', 1); this.drive('SCL', 1); }

  // the clock

  /** What holds SCL low (29.9): a byte to send not written, a byte received not read, an acknowledge not chosen. */
  get holds() {
    if (!this.busy) return false;
    const { k } = this, full = !!(this.sr2 & RDRF), late = !!(this.r[MR3] & RDRFS);
    if (this.addr && !this.master) return k === 8 && !!this.found?.rx && full;
    if (!this.mine) return false;
    if (this.sends) return k === 0 && !this.done && (!!(this.sr2 & NACKF) || this.shift === null);
    if (k === 0) return this.first || this.waiting;
    return k === 8 ? (late ? !this.acked : full) : k === 7 && late && full;
  }
  get waiting() { return this.waits && !!(this.r[MR3] & WAIT) && !!(this.sr2 & RDRF); }

  /** SCL high: the end of its high time, or the condition it was raised for. */
  high() {
    if (this.t.clk !== undefined && this.then !== 'pull-up') return;
    if (this.extra || this.master) this.clk(this.period(this.cond === 'restart' ? BRL : BRH), this.cond === 'stop' || this.cond === 'restart' ? this.cond : 'fall');
    else this.t.clk = undefined;
  }

  rose() {
    this.high();
    if (this.extra || this.cond === 'stop' || this.cond === 'restart') return;
    if (!this.busy) { this.start(); return; }
    this.k++;
    if (this.k === 9) { this.ninth(); return; }
    this.in = ((this.in << 1) | this.sda) & 0xff;
    if (this.sends && this.mine && this.out.SDA && !this.sda && this.r[FER] & (this.master ? MALE : SALE)) this.lose();
    if (this.k !== 8) return;
    if (this.addr && !this.master) this.found = this.match(this.in);
    else if (this.mine && !this.sends && this.r[MR3] & RDRFS) this.received();
  }

  fell() {
    if (this.extra) this.extra = !this.busy;   // (on a free bus, over once SCL is high again)
    else {
      if (!this.busy) return;
      if (this.k === 9) { this.k = 0; this.in = 0; this.fresh = false; }
      this.bit();
    }
    if (this.master) { this.drive('SCL', 0); this.clk(this.period(BRL), 'rise'); this.asked(); } else if (this.holds) { this.drive('SCL', 0); this.t.clk = undefined; }
  }

  /** SDA's level for the clock to come. */
  bit() {
    const { k } = this;
    if (this.cond) return;
    if (this.addr && !this.master) this.put(k === 8 && this.found?.ack ? this.ack : 1);
    else if (!this.mine) this.put(1);
    else if (!this.sends) this.put(k === 8 ? this.ack : 1);
    else if (k === 8 || this.done || (k === 0 && this.sr2 & NACKF)) this.put(1);   // (29.9.2: no bit of the byte suspended)
    else if (this.shift !== null) this.put((this.shift >> (7 - k)) & 1);
    else if (!this.fresh || !this.master) this.put(1);
  }
  get ack() { return this.r[MR3] & ACKBT ? 1 : 0; }

  /** A low-hold over, or a condition asked: SCL goes on after ICBRL's time again, the data's setup. */
  resume() {
    if (this.scl || !this.on) return;
    this.asked();
    if (this.out.SCL || this.t.clk !== undefined || this.cond || this.holds) return;
    this.bit();
    this.clk(this.period(BRL), 'rise');
  }

  expired() {
    const what = this.then;
    this.t.clk = undefined;
    if (what === 'rise') {
      this.asked();
      if (this.t.clk !== undefined || (!this.extra && !this.cond && this.holds)) return;
      this.drive('SCL', 1);
      if (this.scl) return;
      if (!(this.r[FER] & SCLE)) this.high();
      else this.clk(this.period(BRL), 'pull-up');   // (its level then: a circuit's comes after a while)
    } else if (what === 'pull-up') this.floats('SCL');
    else if (what === 'fall') {
      if (this.extra && !this.busy) { this.extra = false; return; }
      this.drive('SCL', 0);
      if (this.t.clk === undefined) this.clk(this.period(BRL), 'rise');   // (SCLE 0: a line held low)
    } else if (what === 'stop') this.put(1, 0);
    else if (this.sda) this.put(0, 0);
    else if (this.r[FER] & MALE) this.lose();
  }

  floats(line) { if (this.pin(line) && this.soc.pinLevel(this.pin(line)) === null) this.soc.say(`${this.name}: its ${line} (${this.pin(line)}) has no pull-up: released, it does not rise`, `float-${line}-${this.name}`); }

  // the bytes

  /** ICDRT empty. */
  empty() { this.sr2 |= TDRE; if (this.r[IER] & TDRE) this.event('TXI', true); }
  full() { this.sr2 |= RDRF; if (this.r[IER] & RDRF) this.event('RXI', true); }

  received() { this.drr = this.in; this.waits = true; this.full(); }

  /** The acknowledge's clock. */
  ninth() {
    this.floats('SDA');
    if (this.addr && !this.master) { this.addressed(); return; }
    if (!this.mine) return;
    this.acked = false;
    if (!this.sends) {
      if (!(this.r[MR3] & RDRFS)) this.received();
      if (this.out.SDA && !this.sda && this.r[FER] & NALE) this.lose();
      return;
    }
    this.r[MR3] = (this.r[MR3] & ~ACKBR) | (this.sda ? ACKBR : 0);
    if (this.sda && this.r[FER] & NACKE) this.sr2 |= NACKF;
    const reads = this.master && this.addr && this.in & 1;
    this.addr = false;
    if (reads) { this.cr2 &= ~TRS; this.sr2 &= ~TDRE; this.shift = null; this.first = true; this.full(); return; }
    if (this.sr2 & TDRE) { this.shift = null; this.sr2 |= TEND; return; }
    this.shift = this.drt;
    if (!(this.sr2 & NACKF)) this.empty();
  }

  // a slave's address

  match(byte) {
    const a = byte >> 1, read = byte & 1, on = this.r[SER], hit = { ack: true, flags: 0, tx: !!read, rx: !read, more: null }, sar = (y) => [this.r[SARL + 2 * y], this.r[SARL + 2 * y + 1]];
    const ys = [0, 1, 2].filter((y) => on & (1 << y));
    if (this.more === 'ten') {
      for (const y of ys) if (this.ten & (1 << y) && sar(y)[0] === byte) hit.flags |= 1 << y;
      return hit.flags ? { ...hit, flags: hit.flags | (this.sr1 & DID), tx: false, rx: true } : null;
    }
    for (const y of ys) if (!(sar(y)[1] & 1) && sar(y)[0] >> 1 === a) hit.flags |= 1 << y;
    const upper = ys.filter((y) => a >> 2 === 0x1e && sar(y)[1] & 1 && ((sar(y)[1] >> 1) & 3) === (a & 3)).reduce((m, y) => m | (1 << y), 0);
    if (this.more === 'did') {
      if (hit.flags) return { ...hit, flags: hit.flags | DID, tx: false, rx: true };
      return upper ? { ...hit, flags: DID, tx: false, rx: false, more: 'ten', ten: upper } : null;
    }
    if (byte === 0 && on & GCAE) hit.flags |= GCA;
    if (a === 8 && on & HOAE && this.r[MR3] & SMBS) hit.flags |= HOA;
    if (hit.flags) return hit;
    if (a === 0x7c && on & DIDE) return !read ? { ...hit, flags: DID, rx: false, more: 'did' } : this.sr1 & DID && this.sr1 & 7 ? { ...hit, flags: this.sr1 } : null;
    if (upper && read) return this.sr1 & upper ? { ...hit, flags: this.sr1 & upper } : null;   // (after its two bytes: 29.3.1)
    return upper ? { ...hit, rx: false, more: 'ten', ten: upper } : null;
  }

  addressed() {
    const f = this.found;
    this.found = null;
    this.sr1 = f?.flags ?? 0;
    this.addr = !!f?.more;
    this.more = f?.more ?? null;
    this.ten = f?.ten ?? 0;
    if (!f || f.more) return;
    this.active = true;
    if (f.tx) { this.cr2 |= TRS; this.shift = null; this.empty(); } else { this.drr = this.in; this.full(); }
  }

  // the time

  /** The timeout's count (29.12.1): while SCL stays at a level it watches. */
  watch() {
    const waits = this.busy ? this.master || this.sr1 : this.cr2 & ST;
    if (!(this.on && this.r[FER] & TMOE && waits && this.r[MR2] & (this.scl ? TMOH : TMOL))) this.t.timeout = undefined;
    else this.t.timeout ??= (this.r[MR2] & TMOS ? 0x4000 : 0x10000) * this.phi;
  }

  /** The count that ends first, or null; at one time SDA's before SCL's (29.5: SDA's level is out while SCL is low; a delay
   *  as long as SCL's low time, over what 29.2.4 allows, makes them meet). (By their names, not in a loop: asked at each step.) */
  soonest() {
    const { t } = this;
    let k = null, n = Infinity;
    if (t.sda < n) { n = t.sda; k = 'sda'; }
    if (t.clk < n) { n = t.clk; k = 'clk'; }
    if (t.free < n) { n = t.free; k = 'free'; }
    return t.timeout < n ? 'timeout' : k;
  }

  tick(cycles, t0) {
    if (!this.clocked) return;
    let done = 0;
    for (;;) {
      const { t } = this, first = this.soonest();
      if (first === null) return;
      const step = Math.max(0, t[first]), over = step > cycles - done + 1e-6, by = over ? cycles - done : step;
      if (t.clk !== undefined) t.clk -= by;
      if (t.sda !== undefined) t.sda -= by;
      if (t.free !== undefined) t.free -= by;
      if (t.timeout !== undefined) t.timeout -= by;
      if (over) return;
      done += step;
      this.soc.eventTime = t0 + done * this.soc.psPerCycle;
      if (first === 'clk') this.expired();
      else {
        this.t[first] = undefined;
        if (first === 'sda') this.drive('SDA', this.level);
        else if (first === 'free') { this.cr2 &= ~BBSY; this.start(); } else this.sr2 |= TMOF;
      }
      this.update();
    }
  }

  next() {
    if (!this.clocked) return Infinity;
    const k = this.soonest();
    return k ? Math.max(1, Math.ceil(this.t[k] - 1e-6)) : Infinity;
  }

  // the events

  event(name, keep) { this.soc.icu.event(EVENTS[`${this.name}_${name}`], keep); }
  events() {
    this.soc.icu.hold(EVENTS[`${this.name}_TEI`], !!(this.sr2 & this.r[IER] & TEND));
    this.soc.icu.hold(EVENTS[`${this.name}_EEI`], !!(this.sr2 & this.r[IER] & ERRORS));
  }
  update() { this.watch(); this.events(); }

  // the registers

  read(off, peek) {
    const { r } = this;
    if (off === CR1) return r[CR1] | SOWP | (this.out.SCL ? SCLO : 0) | (this.out.SDA ? SDAO : 0) | (this.extra ? CLO : 0) | (this.scl << 1) | this.sda;
    if (off === CR2) return this.cr2;
    if (off === MR1) return r[MR1] | BCWP | (this.k ? (8 - this.k) & 7 : 0);
    if (off === SR1) { if (!peek) this.seen1 |= this.sr1; return this.sr1; }
    if (off === SR2) { if (!peek) this.seen2 |= this.sr2; return this.sr2; }
    if (off === BRL || off === BRH) return r[off] | 0xe0;
    if (off === DRT) return this.drt;
    if (off === WUR || off === WUR2) return this.name === 'IIC0' ? (off === WUR ? r[WUR] : r[WUR2] | 0xfc) : 0;
    if (off !== DRR) return r[off];
    if (!peek) {
      this.sr2 &= ~RDRF;
      this.first = false;
      if (this.active && this.sends && this.sr2 & (NACKF | TEND)) { this.done = true; this.shift = null; }   // (29.3.5's step 5)
      this.resume();
      this.changed();
    }
    return this.drr;
  }

  /** After the program's access: the counts and the events it changes. */
  changed() { this.update(); this.soc.cpu.due = 0; }

  write(off, v) {
    if (off === DRR || off >= WUR && this.name !== 'IIC0') return;
    if (off === CR1) this.control(v);
    else if (off === CR2) this.request(v);
    else if (off === DRT) this.send(v);
    else if (off === SR1) { this.sr1 &= ~(~v & this.seen1); this.seen1 &= this.sr1; } else if (off === SR2) {
      const clear = ~v & this.seen2 & ~TDRE;
      this.sr2 &= ~clear;
      this.seen2 &= this.sr2;
      if (clear & RDRF) this.first = false;
      this.resume();
    } else if (off === MR3) {
      const open = this.r[MR3] & ACKWP;   // (ACKBT written once ACKWP is 1 already: 29.2.5's note 1)
      this.r[MR3] = (v & ~(ACKBR | ACKBT)) | (this.r[MR3] & ACKBR) | (open ? v & ACKBT : this.r[MR3] & ACKBT);
      if (open && this.k === 8 && this.mine && !this.sends && v & RDRFS) { this.acked = true; if (!this.scl) this.put(this.ack); }
      this.resume();
    } else if (off >= SARL && off < SARL + 6) this.r[off] = (off - SARL) & 1 ? v & 7 : v;
    else if (off === IER) {
      const was = this.r[IER];
      this.r[IER] = v;
      for (const [bit, name] of [[TDRE, 'TXI'], [RDRF, 'RXI']]) {
        if (!(v & bit)) this.soc.icu.discard(EVENTS[`${this.name}_${name}`]);
        else if (!(was & bit) && this.sr2 & bit) this.event(name, true);
      }
    } else {
      if (off === MR1 && !(v & BCWP) && (v & 7) !== (this.k ? (8 - this.k) & 7 : 0)) this.soc.say(`${this.name}: ICMR1's BC written (its BCWP is 0): the bit counter is not modelled as written`, `bc-${this.name}`);
      if (off === WUR && v & 0x80) this.soc.say(`${this.name}: the wakeup (ICWUR's WUE) is not modelled`, `wue-${this.name}`);
      this.r[off] = v & BITS[off];
      this.resume();
    }
    this.changed();
  }

  control(v) {
    const was = this.r[CR1];
    this.r[CR1] = v & (ICE | IICRST);
    if (v & IICRST) { if (v & ICE) this.quiet(); else { const c = this.r[CR1]; this.reset(); this.r[CR1] = c; } }
    if (v & ICE && !(was & ICE)) for (const line of ['SCL', 'SDA']) this[line.toLowerCase()] = (this.pin(line) && this.soc.pinLevel(this.pin(line))) ?? 1;
    if (!(v & (SOWP | IICRST))) {
      if (v & ICE && !(v & (SCLO | SDAO))) this.soc.say(`${this.name}: ICCR1 written with its SOWP, SCLO and SDAO at 0: it holds SCL and SDA low`, `sowp-${this.name}`);
      this.out.SCL = v & SCLO ? 1 : 0; this.out.SDA = this.level = v & SDAO ? 1 : 0;
    }
    this.soc.io.refreshOf(this.name);
    if (!(v & CLO) || !this.on || this.extra || (this.busy && !this.master)) return;
    this.extra = true;
    if (!this.busy) this.drive('SCL', 0);
    if (!this.scl) this.clk(this.period(BRL), 'rise');
  }

  request(v) {
    if (this.r[MR1] & MTWP) {
      const was = this.cr2;
      this.cr2 = (was & ~(MST | TRS)) | (v & (MST | TRS));
      if (v & ~was & TRS) this.empty(); else if (!(v & TRS)) this.sr2 &= ~TDRE;
    }
    this.cr2 &= ~(~v & (ST | RS | SP));
    if (v & (ST | RS | SP) && !this.on) { this.soc.say(`${this.name}: a condition asked (ICCR2) while it is off (ICCR1's ICE is 0) or in reset (IICRST): it is not sent`, `off-${this.name}`); return; }
    if (v & ST) {
      if (this.busy && this.r[FER] & MALE) this.lose(); else { this.cr2 |= ST; this.start(); }
    }
    if (v & RS && this.busy) this.cr2 |= RS;
    if (v & SP && this.busy && this.master) this.cr2 |= SP;
    this.resume();
  }

  send(v) {
    if (this.cr2 & RS) { this.soc.say(`${this.name}: ICDRT written while a restart condition is asked (ICCR2's RS is 1): the byte is lost`, `rs-${this.name}`); return; }
    this.drt = v;
    if (!this.sends) { this.soc.say(`${this.name}: ICDRT written in receive mode (ICCR2's TRS is 0): it is not sent`, `trs-${this.name}`); return; }
    if (!(this.sr2 & TDRE)) this.soc.say(`${this.name}: ICDRT written while it is full (ICSR2's TDRE is 0): the byte that waited in it is lost`, `full-${this.name}`);
    if (this.fresh && this.sr2 & NACKF && this.k === 0) this.soc.say(`${this.name}: ICDRT written while ICSR2's NACKF is still 1: nothing is sent until it is cleared`, `nackf-${this.name}`);
    this.sr2 &= ~(TDRE | TEND);
    if (this.shift !== null || this.sr2 & NACKF || !this.mine) return;
    this.shift = v;
    this.empty();
    if (this.scl || this.k) return;
    if (this.t.clk !== undefined) this.bit();
    this.resume();
  }
}
