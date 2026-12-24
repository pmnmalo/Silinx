// silinx-riscv - the ESP32-C3's busy waits (#10385): a loop that only looks at the system timer, at a pin or at a flag, over
// and over, as a delay does, passed without running each of its turns. The chip's state after it is the one its turns
// would leave: the same registers, memory, cycles and count of instructions.
//
// One turn of the loop, from an instruction to the same one again, is run apart (turn()), on a copy of the registers, for
// every time it may start at together: a register holds a value or, when it comes from the timer, the range of its values
// over those times. A turn is a wait when it leaves everything as it was: the registers it reads before it writes them,
// the memory, the peripherals (steady() and noEffect(), theirs). While its branches go the same way for the whole range it
// is the same turn, and the chip may be anywhere in them: `parked`, its time alone going on (to()), up to the peripherals'
// next event at most. settle() gives the chip its state back, its last whole turn run by the core itself. What turn()
// does not know (a CSR, an atomic, a product of the time) is no wait: the core runs it.
import { exec } from './exec.js';
import { Trap } from './traps.js';
import { BusError } from './bus.js';

const LONGEST = 200;          // the instructions of a turn
const FEW = 4;                // fewer turns than these are run
const FOREVER = 1e12;         // the cycles of a wait with no event to come
const SOON = 64, LATE = 8192; // the instructions between two looks for a wait, more after each one that finds none
const TOP = 2 ** 32;

/** Why a turn is not passed: it is no wait, or (`unsure`) not the same one over the whole range. */
class NoWait extends Error { constructor(unsure = false) { super('no wait'); this.unsure = unsure; } }
const NOT = new NoWait(), UNSURE = new NoWait(true);

// the ranges [low, high] of unsigned words

const only = (l, h) => { if (l < 0 && h < 0) return [l + TOP, h + TOP]; if (l >= TOP && h >= TOP) return [l - TOP, h - TOP]; if (l < 0 || h >= TOP) throw UNSURE; return [l, h]; };
const flip = ([l, h]) => { if (l < 2 ** 31 !== h < 2 ** 31) throw UNSURE; return only(l - 2 ** 31, h - 2 ** 31); };   // (a signed order as an unsigned one)
const less = ([al, ah], [bl, bh]) => { if (ah < bl) return true; if (al >= bh) return false; throw UNSURE; };
// the bits that change over a range, all those below the highest that differs
const loose = ([l, h]) => { const d = (l ^ h) >>> 0; return d ? 2 ** (32 - Math.clz32(d)) - 1 : 0; };

function shift(f3, arithmetic, [l, h], s) {
  if (f3 === 1) {
    const cut = 2 ** (32 - s);
    if (Math.floor(l / cut) !== Math.floor(h / cut)) throw UNSURE;
    return [(l % cut) * 2 ** s, (h % cut) * 2 ** s];
  }
  if (arithmetic && h >= 2 ** 31) throw UNSURE;
  return [Math.floor(l / 2 ** s), Math.floor(h / 2 ** s)];
}

function bitwise(f3, a, b) {
  const la = loose(a), lb = loose(b), all = (la | lb) >>> 0;
  if (f3 === 6 || f3 === 4) {
    // (no bit in both: a sum)
    if (!(((a[0] | la) & (b[0] | lb)) >>> 0)) return [a[0] + b[0], a[1] + b[1]];
    const v = f3 === 6 ? a[0] | b[0] : a[0] ^ b[0];
    return [(v & ~all) >>> 0, (v | all) >>> 0];
  }
  // (an AND with a mask that has every bit of the other: itself)
  if (!lb && !(((a[0] | la) & ~b[0]) >>> 0)) return a;
  const l = (a[0] & b[0] & ~all) >>> 0;
  return [l, (((a[0] | la) & (b[0] | lb)) >>> 0)];
}

/** An operation of OP or OP-IMM (`f`: funct7 with the immediate's 0, funct3) on two ranges. */
export function operate(f7, f3, a, b) {
  if (f7 === 1) {
    if (f3 === 5 && b[0] === b[1] && b[0]) return [Math.floor(a[0] / b[0]), Math.floor(a[1] / b[0])];   // divu by a number
    throw NOT;
  }
  switch (f3) {
    case 0: return f7 ? only(a[0] - b[1], a[1] - b[0]) : only(a[0] + b[0], a[1] + b[1]);
    case 2: { const v = less(flip(a), flip(b)) ? 1 : 0; return [v, v]; }
    case 3: { const v = less(a, b) ? 1 : 0; return [v, v]; }
    case 1: case 5:
      if (b[0] !== b[1]) throw NOT;
      return shift(f3, f7 !== 0, a, b[0] & 31);
    default: return bitwise(f3, a, b);
  }
}

export function branch(f3, a, b) {
  switch (f3) {
    case 0: case 1:
      if (a[1] >= b[0] && b[1] >= a[0]) throw UNSURE;   // (they may meet)
      return f3 === 1;
    case 4: return less(flip(a), flip(b));
    case 5: return !less(flip(a), flip(b));
    case 6: return less(a, b);
    case 7: return !less(a, b);
    default: throw NOT;
  }
}

const immB = (w) => ((w >> 31) << 12) | ((w << 4) & 0x800) | ((w >>> 20) & 0x7e0) | ((w >>> 7) & 0x1e);

// the registers an instruction reads (rs1, rs2), by its opcode; one that is not here is not a wait's
const RS1 = 1, RS2 = 2;
const READS = { 0x13: RS1, 0x33: RS1 | RS2, 0x03: RS1, 0x23: RS1 | RS2, 0x63: RS1 | RS2, 0x67: RS1, 0x37: 0, 0x17: 0, 0x6f: 0, 0x0f: 0 };

export class BusyWait {
  constructor(chip) {
    this.chip = chip;
    this.passed = 0;   // the turns not run, ever
    this.reset();
  }

  reset() {
    this.parked = null;   // { cycles, count, steps: the cycles after each instruction, end, start, at }
    this.next = this.chip.cpu.instructions + SOON;   // when a wait is looked for
    this.pause = SOON;
    this.seen = null;
  }

  /** The timer read by the instruction at the PC: a turn best begins there, no time read before still in a register. */
  timerRead() { this.seen = this.chip.cpu.pc; }

  /** The core about to run an instruction, a look for a wait due: whether it is in one, the chip then parked. */
  enter() {
    const { cpu } = this.chip;
    if (cpu.pc !== this.seen && this.seen !== null && cpu.instructions < this.next + LONGEST) return false;
    if (cpu.sleeping || cpu.interrupts.next || cpu.perf?.on) return this.none();
    const due = cpu.sync(), start = this.chip.ps;
    try {
      const one = this.turn(0, start, 0);
      const most = Math.floor((Math.min(due, FOREVER) - 1) / one.cycles);
      let turns = 0;
      if (most >= FEW) {
        // (the most turns that are the same one, to a sixty-fourth: the rest is looked at again)
        for (let n = most, no = most + 1; n > turns && no - turns > 1 + turns / 64; n = Math.floor((turns + no) / 2)) {
          if (this.same(n, start, one.cycles)) turns = n; else no = n;
        }
      }
      if (turns < FEW) return this.none();
      this.parked = { ...one, end: turns * one.cycles, start, at: 0 };
      this.pause = SOON;
      return true;
    } catch (e) {
      if (e instanceof NoWait || e instanceof Trap || e instanceof BusError) return this.none();
      throw e;
    }
  }

  none() {
    this.next = this.chip.cpu.instructions + this.pause;
    this.pause = Math.min(LATE, this.pause * 2);
    this.seen = null;
    return false;
  }

  same(turns, start, cycles) {
    try { this.turn(turns, start, cycles); return true; } catch (e) { if (e === UNSURE) return false; throw e; }
  }

  /** One turn from the PC, begun at `start` (ps) or up to `turns` turns of `cycles` later: { cycles, count, steps }. */
  turn(turns, start, cycles) {
    const { chip } = this, { cpu, bus, systimer } = chip, span = turns * cycles, ps = chip.psPerCycle;
    const first = cpu.pc, x = Int32Array.from(cpu.x), range = new Array(32).fill(null), latch = [null, null], early = [false, false];
    let at = 0, read = 0, written = 0, got = null;
    const of = (r) => range[r] ?? [x[r] >>> 0, x[r] >>> 0];
    // the core's own instructions on the copy; its loads and stores those of a wait
    const copy = Object.create(cpu, Object.fromEntries(Object.entries({ x, pc: first, next: 0, fetched: 0, event: 0, code: cpu.code }).map(([k, value]) => [k, { value, writable: true }])));
    const device = (a, size) => {
      const r = bus.find(a);
      if (r?.bytes) return null;
      if (!r?.peripheral || size !== 4 || a & 3) throw NOT;
      return { p: r.peripheral, off: a - r.base };
    };
    copy.load = (address, size) => {
      const a = address >>> 0, d = device(a, size);
      if (!d) return bus.read(a, size);
      const t = d.p === systimer ? systimer.counter(d.off) : null;
      if (!t) { if (!d.p.steady(d.off)) throw NOT; return d.p.read(d.off) >>> 0; }
      if (!latch[t.unit]) { early[t.unit] = true; return systimer.read(d.off) >>> 0; }
      if (t.part === 'op') return systimer.latched;
      const [l, h] = latch[t.unit], top = Math.floor(l / TOP);
      if (t.part === 'low' && top !== Math.floor(h / TOP)) throw UNSURE;
      got = t.part === 'low' ? [l % TOP, h % TOP] : [top, Math.floor(h / TOP)];
      return got[0];
    };
    copy.store = (address, size, value) => {
      const a = address >>> 0, v = value >>> 0, d = device(a, size);
      if (!d) { if (bus.read(a, size) !== (size === 4 ? v : v & (2 ** (8 * size) - 1))) throw NOT; return; }
      const t = d.p === systimer ? systimer.counter(d.off) : null;
      if (t?.part !== 'op') { if (!d.p.noEffect(d.off, v)) throw NOT; return; }
      if (early[t.unit]) throw NOT;   // (read before: the last turn's)
      if (systimer.latches(v)) latch[t.unit] = [systimer.count(t.unit, start + at * ps), systimer.count(t.unit, start + (at + span) * ps)];
    };
    const steps = [];
    do {
      if (steps.length === LONGEST) throw NOT;
      const w = copy.fetch(), op = w & 0x7f, uses = READS[op];
      if (uses === undefined) throw NOT;
      const f3 = (w >>> 12) & 7, rs1 = (w >>> 15) & 31, rs2 = (w >>> 20) & 31, rd = op === 0x23 || op === 0x63 ? 0 : (w >>> 7) & 31;
      const a = uses & RS1 && range[rs1], b = uses & RS2 && range[rs2];
      read |= ((uses & RS1 ? 1 << rs1 : 0) | (uses & RS2 ? 1 << rs2 : 0)) & ~written;
      let result = null;
      got = null;
      if (!a && !b) {
        at += exec(copy, w);
        result = got;
      } else if (op === 0x63) {
        const taken = branch(f3, of(rs1), of(rs2));
        if (taken) copy.next = (copy.pc + immB(w)) >>> 0;
        at += taken ? cpu.timing.jump : 1;
      } else if (op === 0x13 || op === 0x33) {
        const imm = (w >> 20) >>> 0, shifted = f3 === 1 || f3 === 5;
        const f7 = op === 0x33 || shifted ? w >>> 25 : 0;
        if (f7 !== 0 && f7 !== 1 && !(f7 === 0x20 && (f3 === 5 || (f3 === 0 && op === 0x33)))) throw NOT;
        if (op === 0x13 && f7 === 1) throw NOT;
        result = operate(f7, f3, of(rs1), op === 0x33 ? of(rs2) : shifted ? [rs2, rs2] : [imm, imm]);
        at += f7 === 1 ? cpu.timing.div : 1;
      } else throw NOT;   // (the time as an address, or kept in the memory)
      if (rd) {
        written |= 1 << rd;
        if (result) x[rd] = result[0];
        range[rd] = result && result[0] !== result[1] ? result : null;
      }
      copy.pc = copy.next;
      steps.push(at);
    } while (copy.pc !== first);
    for (let r = 1; r < 32; r++) if (read & written & (1 << r) && (range[r] || x[r] !== cpu.x[r])) throw NOT;
    return { cycles: at, count: steps.length, steps };
  }

  /** The parked chip's time on to the end of the first instruction at `t` (ps) or after it, as the core would stop there:
   *  whether it is in the wait still (else its time is at the wait's end, short of `t`). */
  to(t) {
    const { chip, parked: p } = this, { cpu } = chip, ps = chip.psPerCycle;
    if (chip.ps >= t) return true;
    let turn = Math.max(0, Math.floor((t - p.start) / ps / p.cycles) - 1) * p.cycles, i = 0;
    for (; turn < p.end; i = 0, turn += p.cycles) {
      while (i < p.count && (turn + p.steps[i] <= p.at || p.start + (turn + p.steps[i]) * ps < t)) i++;
      if (i < p.count) break;
    }
    const at = turn < p.end ? turn + p.steps[i] : p.end;
    cpu.cycles += at - p.at;
    cpu.lag += at - p.at;
    p.at = at;
    return turn < p.end;
  }

  /** The parked chip's state its own again: its turns but the last whole one counted, that one and what follows it run. */
  settle() {
    const p = this.parked, { cpu } = this.chip;
    if (!p) return;
    this.parked = null;
    const turns = Math.max(0, Math.floor(p.at / p.cycles) - 1), left = p.at - turns * p.cycles, end = cpu.cycles;
    cpu.cycles -= left;
    cpu.lag -= left;
    cpu.instructions += turns * p.count;
    this.passed += turns;
    while (cpu.cycles < end) cpu.step();
    this.next = cpu.instructions + 1;
  }
}
