// Test helper (not a test file): the dsPIC33 core's tests' harness (#5506, test/pic24-dspic-*.test.js): a program
// assembled into a DspCPU, its accumulators set and read, and the reference the engine's arithmetic is compared with,
// written on its own in BigInt from the manual's description (DS70000157), bits taken by masks, never by division.
import { DspCPU, DSP_SFR, dspAssemble } from '../packages/silinx-pic24/src/dspic/index.js';

export const SR = 0x42, CORCON = 0x44, INTCON1 = 0x80;
export const REG = { ...DSP_SFR, SR, CORCON, INTCON1 };
// CORCON's bits as the tests write them
export const SATA = 0x80, SATB = 0x40, SATDW = 0x20, ACCSAT = 0x10, RND = 2, IF = 1, UNSIGNED = 0x1000, MIXED = 0x2000;

/** A DspCPU with the lines at 0x200, W0-W15 written; regs: W0…, A and B (BigInt or number), an SFR's name, an address. */
export function dsp(lines, regs = {}, opts = {}) {
  const { words, labels } = dspAssemble(Array.isArray(lines) ? lines : [lines], { org: 0x200 });
  const program = new Array(0x100).fill(0xffffff);
  words.forEach((w, i) => { program[0x100 + i] = w; });
  const cpu = new DspCPU(program, opts);
  cpu.winit = 0xffff;
  cpu.mem[0x32 >> 1] = 1; cpu.mem[0x34 >> 1] = 1;
  cpu.pc = 0x200;
  for (const [k, v] of Object.entries(regs)) {
    if (k === 'A' || k === 'B') setAcc(cpu, k, BigInt(v));
    else if (/^W\d+$/.test(k)) cpu.mem[+k.slice(1)] = v;
    else if (k in REG) cpu.wr(REG[k], v, 0);
    else cpu.mem[Number(k) >> 1] = v;
  }
  return { cpu, labels, end: 0x200 + 2 * words.length };
}
export function setAcc(cpu, n, v) {
  const a = n === 'A' ? 0x22 : 0x28;
  cpu.wr(a, Number(v & 0xffffn), 0); cpu.wr(a + 2, Number((v >> 16n) & 0xffffn), 0); cpu.wr(a + 4, Number((v >> 32n) & 0xffn), 0);
}
/** An accumulator's 40 bits, unsigned, as its SFRs read. */
export function getAcc(cpu, n) {
  const a = n === 'A' ? 0x22 : 0x28;
  return (BigInt(cpu.rd(a + 4, 0) & 0xff) << 32n) | (BigInt(cpu.rd(a + 2, 0)) << 16n) | BigInt(cpu.rd(a, 0));
}
/** The accumulator as the manual prints it: 00 1234 5678. */
export const show = (v) => { const h = v.toString(16).toUpperCase().padStart(10, '0'); return `${h.slice(0, 2)} ${h.slice(2, 6)} ${h.slice(6)}`; };

export function runTo(cpu, end, max = 100000) { let n = 0; while (cpu.pc !== end && n++ < max) cpu.step(); return n; }

// ---- the reference
const M40 = (1n << 40n) - 1n;
const s40 = (v) => BigInt.asIntN(40, v);

/** Wm x Wn by CORCON's US and IF (m and n the registers' numbers: the mixed mode's signs, a square's too). */
export function refProduct(a, b, cor, m, n) {
  const us = (cor >> 12) & 3, signed = (v, r) => (us === 0 || (us === 2 && r % 2 === 1) ? BigInt.asIntN(16, BigInt(v)) : BigInt(v));
  const p = signed(a, m) * signed(b, n);
  return cor & 1 ? p : p << 1n;
}

/** An exact result in accumulator `n` ('A', 'B'): { bits, sr } from the SR before. */
export function refPut(exact, n, cor, sr) {
  const sat = cor & (n === 'A' ? SATA : SATB), wide = cor & ACCSAT, bits = sat && !wide ? 32n : 40n;
  const top = (1n << (bits - 1n)) - 1n, low = -(1n << (bits - 1n));
  let v = exact, s = false;
  if (exact > top || exact < low) { s = true; v = sat ? (exact > 0n ? top : low) : s40(exact); }
  const bits40 = v & M40, guard = bits40 >> 31n, o = guard !== 0n && guard !== 0x1ffn;
  const oBit = n === 'A' ? 0x8000 : 0x4000, sBit = n === 'A' ? 0x2000 : 0x1000;
  let r = (sr & ~oBit) | (o ? oBit : 0) | (s ? sBit : 0);
  r = (r & ~0x0c00) | (r & 0xc000 ? 0x0800 : 0) | (r & 0x3000 ? 0x0400 : 0);
  return { bits: bits40, sr: r };
}

/** The word an accumulator's value (exact, already shifted) stores. */
export function refStore(v, cor, round) {
  let hi = v >> 16n;
  const low = v & 0xffffn;
  if (round) hi += cor & RND ? low >> 15n : low > 0x8000n || (low === 0x8000n && (hi & 1n)) ? 1n : 0n;
  if (cor & SATDW) { if (hi > 0x7fffn) hi = 0x7fffn; if (hi < -0x8000n) hi = -0x8000n; }
  return Number(hi & 0xffffn);
}

/** Numbers that repeat from a seed. */
export function randoms(seed) {
  let s = seed >>> 0;
  return (n) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return Math.floor((s / 2 ** 32) * n); };
}
// words and accumulators at the edges
export const WORDS = [0, 1, 2, 0x7ffe, 0x7fff, 0x8000, 0x8001, 0xffff, 0xfffe, 0x4000, 0xc000, 0x1234, 0xa5c3];
export const ACCS = [0n, 1n, 0x7fffn, 0x8000n, 0x8001n, 0x18000n, 0x7fff7fffn, 0x7fff8000n, 0x7fffffffn, 0x80000000n, 0x80000001n, 0xffffffffn, 0x100000000n,
  0x7fffffffffn, 0x7ffffffffen, 0x8000000000n, 0x8000000001n, 0xff7fffffffn, 0xff80000000n, 0xff80000001n, 0xffffffffffn, 0xffffff8000n, 0x123456789an, 0xedcba98765n];
export const signed40 = s40;
