// silinx-riscv - a chip's busy waits (#10385, #10395), whatever its instructions: a loop that only looks at a timer, at a pin
// or at a flag, over and over, as a delay does, passed without running each of its turns. The chip's state after it is the
// one its turns would leave: the same registers, memory and cycles.
//
// One turn of the loop, from an instruction to the same one again, is run apart (turn(), the chip's own: the ESP32-C3's in
// esp32c3-wait.js), on a copy of the registers, for every time it may start at together: a register holds a value or, when
// it comes from the timer, the range of its values over those times. A turn is a wait when it leaves everything as it was:
// the registers it reads before it writes them, the memory, the peripherals. While its branches go the same way for the
// whole range it is the same turn, and the chip may be anywhere in them: `parked`, its time alone going on (to()), up to its
// next event at most. settle() gives the chip its state back, its last whole turn run by the core itself.

export const LONGEST = 200;   // the instructions of a turn
const FEW = 4;                // fewer turns than these are run
const FOREVER = 1e12;         // the cycles of a wait with no event to come
const SOON = 64, LATE = 8192; // the instructions between two looks for a wait, more after each one that finds none
export const TOP = 2 ** 32;

/** Why a turn is not passed: NOT, it is no wait; UNSURE, it is not the same one over the whole range. */
class NoWait extends Error { constructor(unsure = false) { super('no wait'); this.unsure = unsure; } }
export const NOT = new NoWait(), UNSURE = new NoWait(true);

// the ranges [low, high] of unsigned words

/** A sum or a difference back in 32 bits, when it goes past them for the whole range or for none of it. */
export const only = (l, h) => { if (l < 0 && h < 0) return [l + TOP, h + TOP]; if (l >= TOP && h >= TOP) return [l - TOP, h - TOP]; if (l < 0 || h >= TOP) throw UNSURE; return [l, h]; };
/** A signed order as an unsigned one. */
export const flip = ([l, h]) => { if (l < 2 ** 31 !== h < 2 ** 31) throw UNSURE; return only(l - 2 ** 31, h - 2 ** 31); };
export const less = ([al, ah], [bl, bh]) => { if (ah < bl) return true; if (al >= bh) return false; throw UNSURE; };
// the bits that change over a range, all those below the highest that differs
const loose = ([l, h]) => { const d = (l ^ h) >>> 0; return d ? 2 ** (32 - Math.clz32(d)) - 1 : 0; };

/** Shifted by `s` bits (0 to 31). */
export function left([l, h], s) {
  const cut = 2 ** (32 - s);
  if (Math.floor(l / cut) !== Math.floor(h / cut)) throw UNSURE;
  return [(l % cut) * 2 ** s, (h % cut) * 2 ** s];
}
export function right([l, h], s, arithmetic = false) {
  if (arithmetic && h >= 2 ** 31) throw UNSURE;
  return [Math.floor(l / 2 ** s), Math.floor(h / 2 ** s)];
}

export function and(a, b) {
  const la = loose(a), lb = loose(b), all = (la | lb) >>> 0;
  // (an AND with a mask that has every bit of the other: itself)
  if (!lb && !(((a[0] | la) & ~b[0]) >>> 0)) return a;
  return [(a[0] & b[0] & ~all) >>> 0, ((a[0] | la) & (b[0] | lb)) >>> 0];
}
function join(a, b, v) {
  const la = loose(a), lb = loose(b), all = (la | lb) >>> 0;
  // (no bit in both: a sum)
  if (!(((a[0] | la) & (b[0] | lb)) >>> 0)) return [a[0] + b[0], a[1] + b[1]];
  return [(v & ~all) >>> 0, (v | all) >>> 0];
}
export const or = (a, b) => join(a, b, a[0] | b[0]);
export const xor = (a, b) => join(a, b, a[0] ^ b[0]);

/**
 * A chip's waits. The chip's own class gives: count() (a count that grows with its instructions), pc(), time() (now),
 * tick() (a cycle's time), ready() (whether it may be in a wait now), due() (the cycles to its next event), turn(turns,
 * start, cycles) (one turn from the PC, begun at `start` or up to `turns` turns of `cycles` later: { cycles, count, steps },
 * or NOT or UNSURE thrown), move(cycles, parked) (its time on, or back), skipped(instructions) (those of the turns passed)
 * and step() (an instruction run by its core).
 */
export class BusyWait {
  constructor() {
    this.passed = 0;   // the turns not run, ever
  }

  reset() {
    this.parked = null;   // { cycles, count, steps: the cycles after each instruction, end, start, at }
    this.next = this.count() + SOON;   // when a wait is looked for
    this.pause = SOON;
    this.seen = null;
  }

  /** The timer read by the instruction at `pc`: a turn best begins there, no time read before still in a register. */
  timerRead(pc) { this.seen = pc; }

  /** The core about to run an instruction, a look for a wait due: whether it is in one, the chip then parked. */
  enter() {
    if (this.seen !== null && this.pc() !== this.seen && this.count() < this.next + LONGEST) return false;
    if (!this.ready()) return this.none();
    const due = this.due(), start = this.time();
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
      if (e instanceof NoWait || this.fault(e)) return this.none();
      throw e;
    }
  }

  /** Whether what turn() threw is the program's own fault, the core's to say. */
  fault() { return false; }

  none() {
    this.next = this.count() + this.pause;
    this.pause = Math.min(LATE, this.pause * 2);
    this.seen = null;
    return false;
  }

  same(turns, start, cycles) {
    try { this.turn(turns, start, cycles); return true; } catch (e) { if (e === UNSURE) return false; throw e; }
  }

  /** The parked chip's time on to the end of the first instruction at `t` or after it, as the core would stop there:
   *  whether it is in the wait still (else its time is at the wait's end, short of `t`). */
  to(t) {
    const p = this.parked, tick = this.tick();
    if (this.time() >= t) return true;
    let turn = Math.max(0, Math.floor((t - p.start) / tick / p.cycles) - 1) * p.cycles, i = 0;
    for (; turn < p.end; i = 0, turn += p.cycles) {
      while (i < p.count && (turn + p.steps[i] <= p.at || p.start + (turn + p.steps[i]) * tick < t)) i++;
      if (i < p.count) break;
    }
    const at = turn < p.end ? turn + p.steps[i] : p.end;
    this.move(at - p.at, p);
    p.at = at;
    return turn < p.end;
  }

  /** The parked chip's state its own again: its turns but the last whole one counted, that one and what follows it run. */
  settle() {
    const p = this.parked;
    if (!p) return;
    this.parked = null;
    const turns = Math.max(0, Math.floor(p.at / p.cycles) - 1), left = p.at - turns * p.cycles;
    this.move(-left, p);
    this.skipped(turns * p.count);
    this.passed += turns;
    for (let n = 0; n < left;) n += this.step();
    this.next = this.count() + 1;
  }
}
