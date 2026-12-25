// silinx-pic24 - the PIC32MX's parallel master port (#5506, DS60001128, the data sheet's section 20), as a master: a program's
// write of PMDIN is a write on the bus, its read one more read, whose data the next read of PMDIN gives; the address
// (PMADDR), 8 or 16 bits of data, the read and write strobes (mode 2) or a direction and an enable (mode 1), the chip
// selects (CSF), each with its polarity, on their pins at their times; the wait states (WAITB, WAITM, WAITE), the address on
// the data's pins with its latches (ADRMUX), the address stepped after each access (INCM), BUSY, the request (IRQM 01).
//
// An access: with ADRMUX, for each half of the address, a cycle of the peripheral bus's clock, its latch for WAITB, a cycle;
// then WAITB before the strobe, WAITM of strobe, WAITE after it. BUSY falls a cycle before the end. One asked for in that last
// cycle ends the access at once, up to a cycle early, and follows it; one asked for with BUSY set is ignored, as on the chip.
//
// Not modelled: the slave modes (PMMODE's MODE 0 and 1), said when set, with PMSTAT and PMDOUT, which only keep their values.

const BASE = 0x07000;
const ON = 0x8000, SIDL = 0x2000, PTWREN = 0x200, PTRDEN = 0x100, ALP = 0x20, CS2P = 0x10, CS1P = 8, WRSP = 2, RDSP = 1;
const BUSY = 0x8000, MODE16 = 0x400;
/** The pins of PMA0 to PMA15 (14 and 15 the chip selects 1 and 2), of PMD0 to PMD15, of PMRD and PMWR. */
const PMA = ['RB15', 'RB14', 'RG9', 'RG8', 'RG7', 'RG6', 'RA10', 'RA9', 'RF5', 'RF4', 'RB13', 'RB12', 'RB11', 'RB10', 'RD11', 'RD10'];
const PMD = ['RE0', 'RE1', 'RE2', 'RE3', 'RE4', 'RE5', 'RE6', 'RE7', 'RG0', 'RG1', 'RF1', 'RF0', 'RD12', 'RD13', 'RD6', 'RD7'];
const PMRD = 'RD5', PMWR = 'RD4';

export class ParallelPort {
  constructor(mcu) {
    const { sfrs } = mcu;
    this.mcu = mcu;
    this.owned = new Map();     // its pins -> what it drives there (null: an input of its)
    const drive = () => this.drive();
    this.con = sfrs.define('PMCON', BASE, { bits: 0xbffb, written: (v, old) => this.conWritten(v, old) });
    this.mode = sfrs.define('PMMODE', BASE + 0x10, { bits: 0x7fff, read: (v) => v | (this.busy ? BUSY : 0), written: () => { this.checkMode(); this.drive(); } });
    this.addr = sfrs.define('PMADDR', BASE + 0x20, { bits: 0xffff, written: drive });
    sfrs.define('PMDOUT', BASE + 0x30);
    this.din = sfrs.define('PMDIN', BASE + 0x40, { read: (v, program) => (program ? this.read() : v), written: (v, old) => this.write(v, old) });
    this.aen = sfrs.define('PMAEN', BASE + 0x50, { bits: 0xffff, written: drive });
    sfrs.define('PMSTAT', BASE + 0x60, { reset: 0x8f, bits: 0x4040 });
    this.next = () => this.step();
    this.reset();
  }

  reset() { this.stop(); this.stopped = false; this.drive(); }
  /** The access under way given up. */
  stop() { this.mcu.cpu.clearClockEvent(this.next); this.access = null; }

  get on() { return (this.con.value & ON) !== 0; }
  /** Master mode 1 or 2; 0: a slave's. */
  get master() { const m = (this.mode.value >> 8) & 3; return m === 3 ? 1 : m === 2 ? 2 : 0; }
  get busy() { return this.access !== null && (this.access.pause ? this.access.pause.busy > 0 : this.mcu.cpu.now < this.access.busyUntil); }
  /** The address's bits that are chip selects: none, 15, or 15 and 14. */
  get selects() { return [0, 0x8000, 0xc000, 0xc000][(this.con.value >> 6) & 3]; }

  conWritten(v, old) {
    if (!(v & ON)) this.stop(); else if (!(old & ON)) this.mcu.sfrs.reg('PMSTAT').value = 0x8f;
    this.checkMode();
    this.drive();
  }
  checkMode() {
    if (this.on && !this.master) this.mcu.cpu.say('warning', "the parallel port's slave modes (PMMODE's MODE 0 and 1) are not emulated: it does nothing", 'pmp-slave');
  }

  // ---- the accesses
  /** What the last read brought; and, not busy, one more begins. */
  read() {
    const idle = this.on && this.master && !this.busy;
    if (idle && this.access) this.finish();
    const v = this.din.value;
    if (idle) this.begin(true);
    return v;
  }
  write(v, old) {
    if (!this.on || !this.master) return;
    if (this.busy) {
      this.din.value = old;
      this.mcu.cpu.say('warning', "PMDIN is written with the parallel port busy (PMMODE's BUSY): ignored, the data is lost", 'pmp-busy');
      return;
    }
    this.begin(false, v);
  }

  /** An access: its parts, each { cycles of PBCLK, the data's pins' value (null: inputs) and how many, the latches, the strobe }. */
  begin(reading, v = 0) {
    if (this.access) this.finish();
    const m = this.mode.value, wait = (m >> 2) & 15, mux = (this.con.value >> 11) & 3, width = m & MODE16 ? 16 : 8, address = this.addr.value;
    const before = wait ? ((m >> 6) & 3) + 1 : 1, after = wait ? (m & 3) + (reading ? 0 : 1) : reading ? 0 : 1;
    const sent = mux > 1 ? address & ~this.selects : address, parts = [];
    // (the latches: PMALL 1, PMALH 2; both at once with the address on 16 pins)
    for (const [latch, data, bits] of [[], [[1, sent, 8]], [[1, sent, 8], [2, sent >> 8, 8]], [[3, sent, 16]]][mux]) {
      parts.push({ cycles: 1, data, bits }, { cycles: before, data, bits, latch }, { cycles: 1, data, bits });
    }
    const data = reading ? null : v;
    parts.push({ cycles: before, data, bits: width }, { cycles: wait + 1, data, bits: width, strobe: true }, { cycles: after, data, bits: width });
    const total = parts.reduce((n, x) => n + x.cycles, 0), { now } = this.mcu.cpu, { pb } = this.mcu.clock;
    this.access = { reading, address, parts, i: -1, at: now, pb, busyUntil: now + (total - 1) * pb, pause: null };
    this.step();
  }

  /** The next part, or the end. */
  step() {
    const a = this.access;
    if (a.reading && a.parts[a.i]?.strobe) this.latch();
    if (++a.i === a.parts.length || (a.i === a.parts.length - 1 && !a.parts[a.i].cycles)) { this.finish(); return; }
    this.drive();
    a.at += a.parts[a.i].cycles * a.pb;
    this.mcu.cpu.addClockEvent(this.next, a.at - this.mcu.cpu.now);
  }

  /** A read's data, at its strobe's end. */
  latch() {
    let v = 0;
    this.dataPins.forEach((pin, i) => { if (this.mcu.ports.level(pin) === 1) v |= 1 << i; });
    this.din.value = v;
  }
  finish() {
    const a = this.access, inc = (this.mode.value >> 11) & 3;
    this.mcu.cpu.clearClockEvent(this.next);
    if (a.reading && a.parts[a.i]?.strobe && a.parts.at(-1).cycles === 0 && this.mcu.cpu.now < a.at) this.latch();   // (ended early)
    this.access = null;
    if (inc === 1 || inc === 2) this.addr.value = (this.addr.value & this.selects) | ((this.addr.value + (inc === 1 ? 1 : -1)) & 0xffff & ~this.selects);
    this.drive();
    if (((this.mode.value >> 13) & 3) === 1) this.mcu.interrupts.raise('PMP');
  }

  // ---- the pins
  get dataPins() { return this.mode.value & MODE16 ? PMD : PMD.slice(0, 8); }
  /** What each of its pins has: 0, 1, or null, an input. */
  outputs() {
    const pins = new Map(), c = this.con.value, a = this.access, now = a?.parts[a.i] ?? { data: null, bits: 0 }, mode = this.master;
    if (!this.on || !mode) return pins;
    const mux = (c >> 11) & 3, high = (active, polarity) => (!!active === ((c & polarity) !== 0) ? 1 : 0), address = a ? a.address : this.addr.value;
    this.dataPins.forEach((pin, i) => pins.set(pin, now.data === null || i >= now.bits ? null : (now.data >> i) & 1));
    for (let i = 0; i < 16; i++) {
      if (!((this.aen.value >> i) & 1)) continue;
      const select = (this.selects >> i) & 1;
      if (select) pins.set(PMA[i], high(a && (address >> i) & 1, i === 15 ? CS2P : CS1P));
      else if (mux && i < (mux > 1 ? 2 : 1)) pins.set(PMA[i], high(now.latch & (1 << i), ALP));
      else if (!(mux && i < (mux > 1 ? 14 : 8))) pins.set(PMA[i], (address >> i) & 1);
    }
    // (mode 1: PMRD is the direction, a write its other level, PMWR the enable)
    const writing = a !== null && !a.reading;
    if (c & PTRDEN) pins.set(PMRD, mode === 1 ? high(!writing, RDSP) : high(now.strobe && a.reading, RDSP));
    if (c & PTWREN) pins.set(PMWR, high(now.strobe && (mode === 1 || writing), WRSP));
    return pins;
  }
  drive() {
    const want = this.outputs(), { ports } = this.mcu;
    for (const pin of [...this.owned.keys()]) if (!want.has(pin)) { this.owned.delete(pin); ports.override(pin, undefined); }
    for (const [pin, v] of want) if (this.owned.get(pin) !== v) { this.owned.set(pin, v); ports.override(pin, v); }
  }

  /** Asleep, or in Idle with SIDL, an access stops where it is, and goes on after. */
  power(mode) {
    const stopped = mode === 'sleep' || (mode === 'idle' && (this.con.value & SIDL) !== 0);
    if (stopped === this.stopped) return;
    this.stopped = stopped;
    const a = this.access, { cpu } = this.mcu;
    if (!a) return;
    if (stopped) { a.pause = { at: a.at - cpu.now, busy: a.busyUntil - cpu.now }; cpu.clearClockEvent(this.next); return; }
    a.at = cpu.now + a.pause.at;
    a.busyUntil = cpu.now + a.pause.busy;
    a.pause = null;
    cpu.addClockEvent(this.next, a.at - cpu.now);
  }
}
