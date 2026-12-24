// silinx-riscv - the ESP32-C3's busy waits (#10385; busy-wait.js, what they share with other chips): one turn of a loop of
// RISC-V instructions run apart, its system timer read as the range of its counts, its peripherals left as they were
// (steady() and noEffect(), theirs). What turn() does not know (a CSR, an atomic, a product of the time) is no wait: the
// core runs it.
import { exec } from './exec.js';
import { Trap } from './traps.js';
import { BusError } from './bus.js';
import { BusyWait, LONGEST, TOP, NOT, UNSURE, only, flip, less, left, right, and, or, xor } from './busy-wait.js';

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
      return f3 === 1 ? left(a, b[0] & 31) : right(a, b[0] & 31, f7 !== 0);
    default: return (f3 === 4 ? xor : f3 === 6 ? or : and)(a, b);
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

export class Esp32c3Wait extends BusyWait {
  constructor(chip) {
    super();
    this.chip = chip;
    this.reset();
  }

  count() { return this.chip.cpu.instructions; }
  pc() { return this.chip.cpu.pc; }
  time() { return this.chip.ps; }
  tick() { return this.chip.psPerCycle; }
  ready() { const { cpu } = this.chip; return !(cpu.sleeping || cpu.interrupts.next || cpu.perf?.on); }
  due() { return this.chip.cpu.sync(); }
  fault(e) { return e instanceof Trap || e instanceof BusError; }
  move(cycles) { const { cpu } = this.chip; cpu.cycles += cycles; cpu.lag += cycles; }
  skipped(n) { this.chip.cpu.instructions += n; }
  step() { const { cpu } = this.chip, n = cpu.cycles; cpu.step(); return cpu.cycles - n; }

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
}
