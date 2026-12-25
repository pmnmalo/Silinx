// silinx-pic24 - the DSP engine's instructions (#5506, DS70000157 section 5): MAC, MPY, MPY.N, MSC and their squares,
// ED, EDAC, CLR, MOVSAC with their X and Y prefetches and the accumulator write-back; ADD, SUB, NEG, LAC, SAC, SAC.R,
// SFTAC on the accumulators; MUL.xx to one; DIVF; BRA on the accumulators' flags. Each takes one cycle (DIVF 18, as REPEAT #17's
// target; a branch taken 2). The arithmetic is acc.js's.

import { src, dst } from '../operands.js';
import { quotient } from '../exec-muldiv.js';
import { acc, setAcc, putAcc, product, shifted, stored, combined, mathTrap, OA, OB, SA, SB, IF, SFTACERR } from './acc.js';
import { SFR, RA } from '../device.js';

const SRW = SFR.SR >> 1;
const s16 = (v) => (v << 16) >> 16;
const aOf = (op) => (op >> 15) & 1;

// ---- the prefetches: 4 bits each for X (op<9:6>, W8 and W9) and Y (op<5:2>, W10 and W11), the register in their bit 3;
// its step after the read, or [W9 + W12], [W11 + W12] (12), or none (4)
const STEPS = [0, 2, 4, 6, 0, -6, -4, -2];
const NO_PREFETCH = 4, OFFSET = 12;

// the address one gives, its pointer stepped (through its space's modulo buffer, when one is on)
function prefetchEA(cpu, code, base, space) {
  const n = base + (code >> 3), a = cpu.ptr(n, true), d = code === OFFSET ? s16(cpu.mem[12]) : STEPS[code & 7];
  const next = cpu.agu !== null ? cpu.agu[space](n, a, d) : (a + d) & 0xffff;
  if (code === OFFSET) return next;
  if (d) cpu.point(n, next, false);
  return a;
}
const xRead = (cpu, code) => cpu.readX(prefetchEA(cpu, code, 8, 'x'));
const yRead = (cpu, code) => cpu.readY(prefetchEA(cpu, code, 10, 'y'));

function prefetches(cpu, op) {
  const i = (op >> 6) & 15, j = (op >> 2) & 15;
  const x = i === NO_PREFETCH ? 0 : xRead(cpu, i), y = j === NO_PREFETCH ? 0 : yRead(cpu, j);
  if (i !== NO_PREFETCH) cpu.setW(4 + ((op >> 12) & 3), x);
  if (j !== NO_PREFETCH) cpu.setW(4 + ((op >> 10) & 3), y);
}

// the write-back (op<1:0>: 0 W13, 1 [W13]+=2, 2 none): the other accumulator's value, rounded
function writeBack(cpu, op) {
  const aa = op & 3;
  if (aa === 2) return;
  const v = stored(cpu, acc(cpu, 1 - aOf(op)), true);
  if (aa === 0) { cpu.setW(13, v); return; }
  const a = cpu.ptr(13, false);
  cpu.point(13, cpu.agu !== null ? cpu.agu.x(13, a, 2) : a + 2, true);
  cpu.wr(a, v, 0);
}

// 0xC0-0xC7: Wm * Wn by op<18:16> (3 CLR, 7 MOVSAC); op<14> and op<1:0> = 3 (no write-back) the operation
const PAIRS = [[4, 5], [4, 6], [4, 7], null, [5, 6], [5, 7], [6, 7], null];
function macClass(cpu, op) {
  const pair = PAIRS[(op >> 16) & 7], n = aOf(op), neg = (op >> 14) & 1, aa = op & 3;
  if (!pair && (neg || aa === 3)) return cpu.illegal(op);
  const p = pair ? product(cpu, pair[0], pair[1]) : 0;
  if (aa !== 3) writeBack(cpu, op);
  prefetches(cpu, op);
  if (pair) putAcc(cpu, n, (aa === 3 ? 0 : acc(cpu, n)) + (neg ? -p : p));
  else if (((op >> 16) & 7) === 3) clear(cpu, n);
}

// CLR: the accumulator 0, its overflow and saturation flags too
function clear(cpu, n) {
  setAcc(cpu, n, 0);
  cpu.mem[SRW] = combined(cpu.mem[SRW] & ~(n ? OB | SB : OA | SA));
}

// 0xF0-0xF3: Wm * Wm by op<17:16>: MAC (op<14> 0, op<1:0> 0), MPY (0, 1), EDAC (1, 2), ED (1, 3): the distance's, its
// two prefetches' difference to Wxd for the next one
function squareClass(cpu, op) {
  const m = 4 + ((op >> 16) & 3), n = aOf(op), aa = op & 3, distance = (op >> 14) & 1;
  if (distance !== aa >> 1) return cpu.illegal(op);
  const i = (op >> 6) & 15, j = (op >> 2) & 15;
  if (distance && (op & 0x0c00 || i === NO_PREFETCH || j === NO_PREFETCH)) return cpu.illegal(op);
  const p = product(cpu, m, m);
  if (distance) { const x = xRead(cpu, i); cpu.setW(4 + ((op >> 12) & 3), x - yRead(cpu, j)); } else prefetches(cpu, op);
  putAcc(cpu, n, (aa === 0 || aa === 2 ? acc(cpu, n) : 0) + p);
}

// ---- the accumulators' own
const slit4 = (op) => (((op >> 7) & 15) ^ 8) - 8;
const wbOf = (op) => (op >> 11) & 15;

// ADD (0xC9) and LAC (0xCA) Ws, #Slit4, Acc: Ws at the accumulator's bits 31:16, shifted
function addLoad(cpu, op) {
  const v = shifted(s16(src(cpu, (op >> 4) & 7, op & 15, 0, wbOf(op))) * 0x10000, slit4(op)), n = aOf(op);
  putAcc(cpu, n, op >>> 16 === 0xc9 ? acc(cpu, n) + v : v);
}

// SAC (0xCC) and SAC.R (0xCD) Acc, #Slit4, Wd: the accumulator, shifted, its high word stored
function store(cpu, op) {
  dst(cpu, (op >> 4) & 7, op & 15, 0, stored(cpu, shifted(acc(cpu, aOf(op)), slit4(op)), op >>> 16 === 0xcd), wbOf(op));
}

// ADD, NEG, SUB Acc (0xCB, op<14:12> 0, 1, 3): the two accumulators' sum or difference, or the one's negative
function both(cpu, op) {
  const n = aOf(op), a = acc(cpu, n), b = acc(cpu, 1 - n);
  switch (op & 0x7fff) {
    case 0x0000: putAcc(cpu, n, a + b); return;
    case 0x1000: putAcc(cpu, n, -a); return;
    case 0x3000: putAcc(cpu, n, a - b); return;
    default: cpu.illegal(op);
  }
}

// SFTAC Acc, Wb (0xC8, op<6> 0; Wb's low 6 bits) or #Slit6: right by 1 to 16, left by -1 to -16; past that a trap, nothing shifted
function shiftAcc(cpu, op) {
  if (op & (op & 0x40 ? 0x7f80 : 0x7ff0)) return cpu.illegal(op);
  const k = (((op & 0x40 ? op : cpu.mem[op & 15]) & 63) ^ 32) - 32, n = aOf(op);
  if (k > 16 || k < -16) { mathTrap(cpu, SFTACERR, `SFTAC by ${k}, not -16 to 16`); return; }
  putAcc(cpu, n, shifted(acc(cpu, n), k));
}

// DIVF Wm, Wn (0xD9): Wm / Wn as 1.15 fractions (|Wm| < |Wn|), 18 iterations: the first keeps Wm in W1, as DIV's
// (exec-muldiv.js) keeps its dividend, the last writes the quotient to W0 and the remainder to W1
function divf(cpu, op) {
  if (op & 0x87f0) return cpu.illegal(op);
  const divisor = cpu.mem[op & 15], rep = (cpu.mem[SRW] & RA) !== 0;
  if (!rep || cpu.repFirst) {
    if (divisor === 0) { cpu.divideByZero(); return; }
    cpu.setW(1, cpu.mem[(op >> 11) & 15]);
    cpu.setW(0, 0);
    cpu.divIter = 0;
  }
  cpu.divIter++;
  if (!rep || cpu.mem[SFR.RCOUNT >> 1] === 0) quotient(cpu, s16(cpu.mem[1]) * 0x8000, divisor, 0);
}

// MUL.UU, US, SU, SS Wb, Ws | #lit5, Acc (0xB8, 0xB9 with op<10:8> = 7; op<7> the accumulator): the product, doubled
// unless CORCON's IF, in the accumulator; its signs the instruction's (not US's), no flag, no saturation
function mulAcc(cpu, op) {
  const signedB = (op >>> 16) & 1, signedS = (op >> 15) & 1, p = (op >> 4) & 7;
  if (p >= 6 && signedS) return cpu.illegal(op);
  const wb = cpu.mem[(op >> 11) & 15], s = p >= 6 ? op & 31 : src(cpu, p, op & 15, 0);
  const v = (signedB ? s16(wb) : wb) * (signedS ? s16(s) : s);
  setAcc(cpu, (op >> 7) & 1, cpu.mem[SFR.CORCON >> 1] & IF ? v : 2 * v);
}

// BRA OA, OB, SA, SB (0x0C-0x0F)
const FLAGS = [OA, OB, SA, SB];
function braAcc(cpu, op) {
  if (cpu.mem[SRW] & FLAGS[(op >> 16) & 3]) { cpu.npc = (cpu.npc + 2 * s16(op)) & 0x7ffffe; cpu.cyc = 4; }
}

/** The handlers by the instruction word's top byte. */
export function dspOps(ops) {
  for (let t = 0xc0; t <= 0xc7; t++) ops[t] = macClass;
  for (let t = 0xf0; t <= 0xf3; t++) ops[t] = squareClass;
  for (let t = 0x0c; t <= 0x0f; t++) ops[t] = braAcc;
  const mul = ops[0xb8];     // (the PIC24's: its product to Wnd+1:Wnd)
  ops[0xb8] = ops[0xb9] = (cpu, op) => (((op >> 8) & 7) === 7 ? mulAcc(cpu, op) : mul(cpu, op));
  ops[0xc8] = shiftAcc;
  ops[0xc9] = ops[0xca] = addLoad;
  ops[0xcb] = both;
  ops[0xcc] = ops[0xcd] = store;
  ops[0xd9] = divf;
}
