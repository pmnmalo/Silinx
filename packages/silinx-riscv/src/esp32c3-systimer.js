// silinx-riscv - the ESP32-C3's system timer (#9232, phase 2; the Technical Reference Manual, chapter 10): two 52-bit
// counters at 16 MHz, read through a latch (UPDATE, then VALUE), loaded (LOAD); three comparators, each on one of the
// counters, with one alarm at a value or one every period, and an interrupt each.
//
// A comparator's value and period reach it by its COMPn_LOAD, as in the chip; its mode and its counter at once. An alarm
// at a value already passed comes at once (table 10.4-2). A period starts at the count when the comparator starts, or
// when a period is loaded. Approximated: a latch is valid at once (the chip takes a few cycles), and the counters' ticks
// are even (the chip's alternate two lengths, 16 MHz on average).
import { Peripheral } from './esp32c3-periph.js';

const TICK = 62500;           // ps
const WRAP = 2 ** 52;
const CONF = 0x00, INT_ENA = 0x64, INT_RAW = 0x68, INT_CLR = 0x6c, INT_ST = 0x70;
const UNIT_OP = [0x04, 0x08], UNIT_LOAD_HI = [0x0c, 0x14], UNIT_LOAD_LO = [0x10, 0x18], UNIT_VALUE_HI = [0x40, 0x48], UNIT_VALUE_LO = [0x44, 0x4c], UNIT_LOAD = [0x5c, 0x60];
const TARGET_HI = [0x1c, 0x24, 0x2c], TARGET_LO = [0x20, 0x28, 0x30], TARGET_CONF = [0x34, 0x38, 0x3c], COMP_LOAD = [0x50, 0x54, 0x58];
const UPDATE = 1 << 30, VALID = 1 << 29, PERIOD_MODE = 1 << 30;
const unitOn = (conf, u) => (conf >>> (30 - u)) & 1;
const compOn = (conf, c) => (conf >>> (24 - c)) & 1;

export class SysTimer extends Peripheral {
  /** sources: its three interrupts' numbers in the matrix. */
  constructor(chip, base, sources) {
    super(chip, 'the system timer', base, 0x1000);
    this.sources = sources;
    this.reset();
  }

  reset() {
    super.reset();
    this.r.set(CONF, 0x46000000);
    const now = this.chip.now;
    this.units = [0, 1].map(() => ({ base: 0, since: now, latch: 0, valid: false }));
    this.comps = [0, 1, 2].map(() => ({ target: 0, period: 0, due: null }));   // (due: the count of its next alarm)
    this.raw = 0;
    this.interrupts();
  }

  /** Counter `u`'s value at the time `t` (ps). */
  count(u, t = this.chip.now) {
    const n = this.units[u];
    return unitOn(this.kept(CONF), u) ? (n.base + Math.floor((t - n.since) / TICK + 1e-6)) % WRAP : n.base;
  }

  unitOf(c) { return this.kept(TARGET_CONF[c]) >>> 31; }

  /** Comparator `c` started again: its next alarm. */
  arm(c) {
    const comp = this.comps[c], conf = this.kept(TARGET_CONF[c]);
    if (!compOn(this.kept(CONF), c)) comp.due = null;
    else if (!(conf & PERIOD_MODE)) comp.due = comp.target;
    else comp.due = comp.period ? this.count(this.unitOf(c)) + comp.period : null;
  }

  /** The time (ps) of comparator `c`'s alarm. */
  alarmAt(c) {
    const due = this.comps[c].due, u = this.unitOf(c), n = this.units[u];
    if (due === null || !unitOn(this.kept(CONF), u)) return Infinity;
    const now = this.count(u);
    if (now >= due && now - due < WRAP / 2 - 1) return this.chip.now;
    return n.since + (due - n.base + (due < now ? WRAP : 0)) * TICK;
  }

  next() { return Math.min(this.alarmAt(0), this.alarmAt(1), this.alarmAt(2)); }

  /** The alarms due now. */
  fire() {
    const now = this.chip.now;
    for (let c = 0; c < 3; c++) {
      if (this.alarmAt(c) > now) continue;
      const comp = this.comps[c];
      this.raw |= 1 << c;
      if (this.kept(TARGET_CONF[c]) & PERIOD_MODE) {
        // (the periods passed at once, a counter loaded further on: one alarm)
        const late = Math.max(0, this.count(this.unitOf(c)) - comp.due);
        comp.due += (Math.floor(late / comp.period) + 1) * comp.period;
      } else comp.due = null;
    }
    this.interrupts();
  }

  interrupts() {
    const on = this.raw & this.kept(INT_ENA);
    this.sources.forEach((s, c) => this.chip.intmtx.set(s, on & (1 << c)));
  }

  // (a busy wait's, esp32c3-wait.js: the registers of a counter's reading, what the latch says and takes)
  counter(off) {
    for (const [part, at] of [['op', UNIT_OP], ['low', UNIT_VALUE_LO], ['high', UNIT_VALUE_HI]]) if (at.includes(off)) return { unit: at.indexOf(off), part };
    return null;
  }

  get latched() { return VALID; }

  latches(value) { return (value & UPDATE) !== 0; }

  steady(off) { return off === INT_RAW || off === INT_ST || off === CONF; }

  read(off) {
    const op = UNIT_OP.indexOf(off), hi = UNIT_VALUE_HI.indexOf(off), lo = UNIT_VALUE_LO.indexOf(off);
    if (op >= 0) return this.units[op].valid ? VALID : 0;
    if (hi >= 0) return Math.floor(this.units[hi].latch / 2 ** 32);
    if (lo >= 0) return this.units[lo].latch % 2 ** 32;
    if (off === INT_RAW) return this.raw;
    if (off === INT_ST) return this.raw & this.kept(INT_ENA);
    if (off === INT_CLR || UNIT_LOAD.includes(off) || COMP_LOAD.includes(off)) return 0;
    return super.read(off);
  }

  write(off, value) {
    const now = this.chip.now;
    let i;
    if (off === CONF) {
      const was = this.kept(CONF);
      const counts = [this.count(0), this.count(1)];
      super.write(off, value);
      this.units.forEach((u, n) => { if (unitOn(was ^ value, n)) { u.base = counts[n]; u.since = now; } });
      for (let c = 0; c < 3; c++) if (compOn(was ^ value, c)) this.arm(c);
    } else if ((i = UNIT_OP.indexOf(off)) >= 0) {
      this.chip.wait?.timerRead(this.chip.cpu.pc);
      if (value & UPDATE) { this.units[i].latch = this.count(i); this.units[i].valid = true; }
    } else if ((i = UNIT_LOAD.indexOf(off)) >= 0) {
      if (value & 1) {
        this.units[i].base = (this.kept(UNIT_LOAD_HI[i]) & 0xfffff) * 2 ** 32 + this.kept(UNIT_LOAD_LO[i]);
        this.units[i].since = now;
      }
    } else if ((i = COMP_LOAD.indexOf(off)) >= 0) {
      if (value & 1) {
        this.comps[i].target = (this.kept(TARGET_HI[i]) & 0xfffff) * 2 ** 32 + this.kept(TARGET_LO[i]);
        this.comps[i].period = this.kept(TARGET_CONF[i]) & 0x3ffffff;
        this.arm(i);
      }
    } else if ((i = TARGET_CONF.indexOf(off)) >= 0) {
      const was = this.kept(off);
      super.write(off, value);
      if ((was ^ value) & (PERIOD_MODE | (1 << 31))) this.arm(i);
    } else if (off === INT_CLR) { this.raw &= ~value; this.interrupts(); }
    else if (off === INT_ENA) { super.write(off, value & 7); this.interrupts(); }
    else if (off === INT_RAW) this.raw &= ~value;
    else if (off !== INT_ST && !UNIT_VALUE_HI.includes(off) && !UNIT_VALUE_LO.includes(off)) super.write(off, value);
    if (off === INT_RAW) this.interrupts();
  }
}
