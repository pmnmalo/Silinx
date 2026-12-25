// silinx-pic24 - the PIC32MX's SPI1 and SPI2 (#5506, DS61106G, the data sheet's section 18), master and slave: SPIxCON (ON, SIDL,
// DISSDO, MODE32 and MODE16, SMP, CKE, SSEN, CKP, MSTEN), one word waiting to be sent and one received, SCK at PBCLK / (2 x
// (SPIxBRG + 1)); its three requests, received, transmit (the word waiting goes into the shift register) and error (a word
// received with the last not read: SPIROV, the new one lost). The words are their bits on the pins, the first the highest.
// A device of the board may answer a word whole, onTransfer(), in place of SDI's bits.
//
// SCK's first edge (to its active level) and second: with CKE 0 the data goes out at the first and is read at the second; with
// CKE 1 it is out half a period before, and read at the first; SMP 1, a master's, reads half a period later still.
//
// Not modelled: the framed mode (FRMEN), said when set.

const SPIS = [
  { n: 1, base: 0x05800, sck: 'RF6', sdi: 'RF7', sdo: 'RF8', ss: 'RB2' },
  { n: 2, base: 0x05a00, sck: 'RG6', sdi: 'RG7', sdo: 'RG8', ss: 'RG9' },
];
const FRMEN = 0x80000000, ON = 0x8000, SIDL = 0x2000, DISSDO = 0x1000, MODE32 = 0x800, MODE16 = 0x400, SMP = 0x200, CKE = 0x100, SSEN = 0x80, CKP = 0x40, MSTEN = 0x20;
const SPIBUSY = 0x800, SPIROV = 0x40, SPITBE = 8, SPIRBF = 1;

class Spi {
  constructor(mcu, s) {
    const { sfrs, ports } = mcu, { n, base } = s;
    Object.assign(this, { mcu, n, pins: s, name: `SPI${n}`, devices: [] });
    this.con = sfrs.define(`SPI${n}CON`, base, { bits: 0xe002bfe0, written: (v, old) => this.conWritten(v, old) });
    this.stat = sfrs.define(`SPI${n}STAT`, base + 0x10, { bits: SPIROV, read: (v) => this.status(v), written: (v, old) => { this.stat.value = v & old; } });
    sfrs.define(`SPI${n}BUF`, base + 0x20, { plain: true, read: (v, program) => this.read(program), written: (v) => this.write(v >>> 0) });
    this.brg = sfrs.define(`SPI${n}BRG`, base + 0x30, { bits: 0x1ff });
    this.next = () => this.halfPeriod();
    ports.onLevel((name) => { if (name === s.sck) this.clockEdge(); else if (name === s.ss) this.selectEdge(); });
    this.reset();
  }

  reset() {
    this.stop();
    Object.assign(this, { stopped: false, rxWord: 0 });
    this.drive();
  }
  /** Off: both words forgotten, and the one in the shift register. */
  stop() {
    this.mcu.cpu.clearClockEvent(this.next);
    Object.assign(this, { waiting: null, received: false, word: null, sdo: 0, sck: this.con.value & CKP ? 1 : 0 });
    this.sckSeen = this.mcu.ports.level(this.pins.sck);
  }

  get on() { return (this.con.value & ON) !== 0; }
  get master() { return (this.con.value & MSTEN) !== 0; }
  get bits() { return this.con.value & MODE32 ? 32 : this.con.value & MODE16 ? 16 : 8; }
  /** SCK's half period in cycles of SYSCLK, and its frequency. */
  get half() { return this.mcu.clock.pb * (this.brg.value + 1); }
  get sckHz() { return this.mcu.clock.hz / (2 * this.half); }
  /** A slave is selected: with no SS, or its low. */
  get selected() { return !(this.con.value & SSEN) || this.mcu.ports.digital(this.pins.ss) === 0; }
  raise(kind) { this.mcu.interrupts.raise(`SPI${this.n}${kind}`); }

  /** A device of the board: fn(word, bits) -> its answer, or undefined when it is not the one selected. */
  onTransfer(fn) { this.devices.push(fn); }

  conWritten(v, old) {
    if (v & FRMEN) this.mcu.cpu.say('warning', `${this.name}: the framed mode (FRMEN) is not emulated: it works without its frame's pulse`, `${this.name}-frame`);
    if (!(v & ON) || !(old & ON)) { this.stop(); this.stat.value = 0; }
    this.drive();
    if (v & ON && !this.master) this.load();
  }
  status(v) {
    return v | (this.word?.i || (this.word && this.master) ? SPIBUSY : 0) | (this.waiting === null ? SPITBE : 0) | (this.received ? SPIRBF : 0);
  }
  read(program) { if (program) this.received = false; return this.rxWord; }
  write(v) {
    if (!this.on) return;
    if (this.waiting !== null) {
      this.mcu.cpu.say('warning', `${this.name}: SPI${this.n}BUF is written with a word still waiting (SPITBE 0): the new one is lost`, `${this.name}-full`);
      return;
    }
    this.waiting = this.bits === 32 ? v : v & (this.bits === 16 ? 0xffff : 0xff);
    if (this.master) this.begin(); else if (!this.word?.i) this.load();
  }

  drive() {
    const { ports } = this.mcu, { sck, sdi, sdo, ss } = this.pins, { on, master } = this, out = on && !(this.con.value & DISSDO);
    ports.override(sck, on ? (master ? this.sck : null) : undefined);
    ports.override(sdi, on ? null : undefined);
    ports.override(sdo, out ? (master || this.selected ? this.sdo : null) : undefined);
    ports.override(ss, on && !master && this.con.value & SSEN ? null : undefined);
  }

  /** The word waiting into the shift register. A slave with SS keeps it waiting until it is sent whole. */
  take() {
    const v = this.waiting ?? 0, had = this.waiting !== null;
    this.word = { out: v, had, in: 0, i: 0, step: 0, bits: this.bits };
    if (had && (this.master || !(this.con.value & SSEN))) { this.waiting = null; this.raise('TX'); }
  }
  show() { const w = this.word; this.sdo = Math.floor(w.out / 2 ** (w.bits - 1 - w.i)) & 1; }
  sample() {
    const w = this.word;
    w.in = w.in * 2 + (this.mcu.ports.level(this.pins.sdi) === 0 ? 0 : 1);
    w.i++;
  }

  // ---- a master: a half period at a time
  begin() {
    if (this.word || this.waiting === null || this.stopped) return;
    this.take();
    this.word.half = this.half;
    this.word.t0 = this.mcu.cpu.now;
    if (this.con.value & CKE) { this.show(); this.drive(); }
    this.mcu.cpu.addClockEvent(this.next, this.word.half);
  }
  halfPeriod() {
    const w = this.word, cke = !!(this.con.value & CKE), late = !!(this.con.value & SMP), k = ++w.step, first = !!(k & 1), over = k > 2 * w.bits;
    // (read before the edge that changes the data)
    if (cke ? first !== late : first === late && k > 1) this.sample();
    if (!over) this.sck = (this.con.value & CKP ? 1 : 0) ^ (first ? 1 : 0);
    if (first !== cke && !over && w.i < w.bits) this.show();
    this.drive();
    if (k < 2 * w.bits + (late && !cke ? 1 : 0)) { this.mcu.cpu.addClockEvent(this.next, w.t0 + (k + 1) * w.half - this.mcu.cpu.now); return; }
    this.word = null;
    this.done(w);
    this.begin();
  }

  /** A word sent and received. */
  done(w) {
    let v = w.in;
    for (const fn of this.devices) { const r = fn(w.out, w.bits); if (r !== undefined) v = r; }
    if (this.received) { this.stat.value |= SPIROV; this.raise('E'); return; }
    this.rxWord = v >>> 0;
    this.received = true;
    this.raise('RX');
  }

  // ---- a slave: at SCK's edges
  load() { if (this.on && !this.master) { this.take(); if (this.con.value & CKE) this.show(); this.drive(); } }
  clockEdge() {
    const level = this.mcu.ports.level(this.pins.sck), old = this.sckSeen;
    this.sckSeen = level;
    if (!this.on || this.master || level === null || old === null || level === old || !this.selected) return;
    const first = level !== (this.con.value & CKP ? 1 : 0), cke = !!(this.con.value & CKE), w = this.word;
    if (first !== cke) { if (w.i < w.bits) { this.show(); this.drive(); } return; }
    this.sample();
    if (w.i < w.bits) return;
    if (this.con.value & SSEN && w.had) { this.waiting = null; this.raise('TX'); }
    this.done(w);
    this.take();
  }
  /** SS moved: high, the word is given up, to be sent again. */
  selectEdge() { if (this.on && !this.master && this.con.value & SSEN ) this.load(); }

  /** Asleep, or in Idle with SIDL, a master stops, its word in the shift register dropped; a slave goes on. */
  power(mode) {
    this.stopped = mode === 'sleep' || (mode === 'idle' && (this.con.value & SIDL) !== 0);
    if (!this.master) this.stopped = false;
    else if (this.stopped && this.word) {
      this.mcu.cpu.clearClockEvent(this.next);
      this.word = null;
      this.sck = this.con.value & CKP ? 1 : 0;
      this.drive();
    } else if (!this.stopped) this.begin();
  }
}

/** The chip's SPI modules. */
export const createSpis = (mcu) => SPIS.map((s) => new Spi(mcu, s));
