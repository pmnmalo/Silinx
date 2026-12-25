// silinx-cortexa - a loop that counts (#10589): a delay, `for (volatile int i = 0; i < n; i++) { }`, whose turns differ only by
// what each adds to its count, passed without running each of them (idle.js finds the loops).
//
// steadyTurns() takes the core at the first instruction of a turn, with what the turn before added to each register and
// each word of the memory (a step, most of them 0), and reads the next turn's instructions, the A32 ones below and no other,
// on values that are each a line: `v` in the next turn, `v + i * step` in the i-th one after it. It says how many turns go
// the way the next one goes and leave each register and each word a step further: every condition is worked out for the
// turns to come, up to the one where it changes. By induction those turns need not be run. Anything else (another
// instruction, a peripheral's register, a byte, a flag from before the turn) and it says null.
import { conditionHolds } from './alu.js';

const LONGEST = 64;                    // the instructions of a turn
const HALF = 2 ** 31, WORD = 2 ** 32;
const line = (v, step = 0) => ({ v: v >>> 0, step: step | 0 });
const plus = (a, b, sign = 1) => line(a.v + sign * b.v, a.step + sign * b.step);

/** The bytes a program's variables are kept in, that change by its stores alone: the region of the word at `address`, or null
 *  (a peripheral's register, a read-only memory, no memory). */
export function plainWord(bus, address) {
  const r = bus.find(address >>> 0);
  return r?.bytes && !r.readOnly && (address >>> 0) - r.base + 4 <= r.size ? r : null;
}

// the conditions of a comparison `a ? b`, by their number: how it reads, and with its operands the other way round
const EQ = 0, NE = 1, CS = 2, CC = 3, MI = 4, PL = 5, HI = 8, LS = 9, GE = 10, LT = 11, GT = 12, LE = 13, AL = 14;
const SWAPPED = new Map([[EQ, EQ], [NE, NE], [CS, LS], [LS, CS], [CC, HI], [HI, CC], [GE, LE], [LE, GE], [LT, GT], [GT, LT]]);
const SIGNED = new Set([MI, PL, GE, LT, GT, LE]);

/** The flags of `a - b`. */
function compared(a, b) {
  const d = (a - b) >>> 0;
  return { n: d >>> 31, z: d === 0 ? 1 : 0, c: a >= b ? 1 : 0, v: ((a ^ b) & (a ^ d)) >>> 31 };
}
const holds = (cond, a, b) => { const f = compared(a, b); return conditionHolds(cond, f.n, f.z, f.c, f.v); };

/** How many turns, the next one the first, the condition `cond` of the flags of `a - b` (two lines) is what it is in the next:
 *  Infinity when it never changes, 0 when it cannot be said. */
export function turnsAlike(cond, a, b) {
  if (cond === AL || (!a.step && !b.step)) return Infinity;
  if (a.step) {
    if (b.step) return 0;
  } else {
    if (!SWAPPED.has(cond)) return 0;
    return turnsAlike(SWAPPED.get(cond), b, a);
  }
  const { v, step } = a, k = b.v, now = holds(cond, v, k);
  // (N alone is a sign, of a count against 0)
  if ((cond === MI || cond === PL) && k !== 0) return 0;
  if (cond === EQ || cond === NE) {
    if (now === (cond === EQ)) return 1;
    // (the turn that reaches k, on the way there without a wrap; or as far as the wrap)
    const gap = step > 0 ? (k - v + WORD) % WORD : (v - k + WORD) % WORD, by = Math.abs(step);
    return gap % by === 0 ? gap / by : Math.ceil(gap / by);
  }
  if (!SIGNED.has(cond) && cond !== CS && cond !== CC && cond !== HI && cond !== LS) return 0;
  // (on the number line of the comparison, up to its end: there the condition changes once at most)
  const num = (x) => (SIGNED.has(cond) ? x | 0 : x), low = SIGNED.has(cond) ? -HALF : 0, high = low + WORD - 1, at = num(v);
  const last = step > 0 ? Math.floor((high - at) / step) : Math.floor((at - low) / -step);
  if (holds(cond, (at + last * step) >>> 0, k) === now) return last + 1;
  let same = 0, other = last;
  while (other - same > 1) { const mid = Math.floor((same + other) / 2); if (holds(cond, (at + mid * step) >>> 0, k) === now) same = mid; else other = mid; }
  return other;
}

/** The turns of the loop at the core's PC, the next one the first, that go the same way and add `steps.r` (R0-R14's) and
 *  `steps.words` (Map: address -> a word's) again: { turns, words }, how many and every word they read or store
 *  ([address, its value now, its step]); null when that cannot be said. count: a turn's instructions. */
export function steadyTurns(cpu, steps, count) {
  const { bus } = cpu, head = cpu.pc, r = Array.from({ length: 15 }, (_, k) => line(cpu.r[k], steps.r[k]));
  const start = r.slice(), words = new Map(), run = new Set();
  let pc = head, turns = Infinity, flags = null;
  if (cpu.psr.t || count > LONGEST) return null;
  const reg = (k) => (k === 15 ? line(pc + 8) : r[k]);
  const word = (a) => {
    if (a & 3 || !plainWord(bus, a)) return null;
    if (!words.has(a)) words.set(a, line(bus.read(a, 4), steps.words.get(a) ?? 0));
    return words.get(a);
  };
  for (let n = 0; n < count; n++) {
    const code = plainWord(bus, pc);
    if (!code) return null;
    const w = bus.read(pc, 4), cond = w >>> 28, rn = (w >>> 16) & 15, rd = (w >>> 12) & 15;
    run.add(pc);
    if (cond === 15) return null;
    if (cond !== AL) {
      if (!flags) return null;
      if (flags.zn && ![EQ, NE, MI, PL].includes(cond)) return null;
      turns = Math.min(turns, turnsAlike(cond, flags.a, flags.b));
      if (!(turns > 0)) return null;
    }
    let next = pc + 4;
    if (cond === AL || holds(cond, flags.a.v, flags.b.v)) {
      if ((w & 0x0f000000) === 0x0a000000) next = (pc + 8 + ((w << 8) >> 6)) >>> 0;                 // B
      else if ((w & 0x0fffffff) === 0x0320f000) { /* NOP */ }
      else if ((w & 0x0ff00000) === 0x03000000) { if (rd === 15) return null; r[rd] = line((rn << 12) | (w & 0xfff)); }   // MOVW
      else if ((w & 0x0f600000) === 0x05000000) {                                                        // LDR, STR of a word, an offset
        const base = reg(rn), off = w & 0xfff, a = (base.v + (w & 0x00800000 ? off : -off)) >>> 0;
        if (base.step || rd === 15) return null;
        const at = word(a);
        if (!at) return null;
        if (w & 0x00100000) r[rd] = at; else words.set(a, r[rd]);
      } else if ((w & 0x0c000000) === 0) {
        const op = (w >>> 21) & 15, s = (w >>> 20) & 1, imm = w & 0x02000000;
        if (!imm && w & 0xff0) return null;                                                               // (a register, not shifted)
        const turn = 2 * ((w >>> 8) & 15), b8 = w & 0xff, m = imm ? line(turn ? (b8 >>> turn) | (b8 << (32 - turn)) : b8) : reg(w & 15);
        const a = reg(rn);
        let out = null, f = null;
        if (op === 2) { out = plus(a, m, -1); f = { a, b: m }; }                                       // SUB
        else if (op === 3) { out = plus(m, a, -1); f = { a: m, b: a }; }                               // RSB
        else if (op === 4) { out = plus(a, m); f = { a: out, b: line(0), zn: true }; }                 // ADD: Z and N alone
        else if (op === 10 && s) f = { a, b: m };                                                      // CMP
        else if (op === 13 && !s) out = m;                                                             // MOV
        else return null;
        if (out) { if (rd === 15) return null; r[rd] = out; }
        if (s) flags = f;
      } else return null;
    }
    pc = next;
    if (pc === head) {
      if (n !== count - 1) return null;
      const again = (now, was) => now.step === was.step && now.v === (was.v + was.step) >>> 0;
      if (!r.every((x, k) => again(x, start[k]))) return null;
      // (nor a word of the loop's own instructions)
      for (const [a, x] of words) if (!again(x, line(bus.read(a, 4), steps.words.get(a))) || (run.has(a) && x.step)) return null;
      // (a word the turn before changed and this one does not touch)
      for (const [a, step] of steps.words) if (step && !words.has(a)) return null;
      return { turns, words: [...words.keys()].map((a) => [a, bus.read(a, 4), steps.words.get(a) ?? 0]) };
    }
  }
  return null;
}
