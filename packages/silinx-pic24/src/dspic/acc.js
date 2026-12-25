// silinx-pic24 - the DSP engine's arithmetic (#5506, DS70000157 section 4 and its instructions' pages): the two 40-bit
// accumulators, an operation's result put in one with its saturation and its flags, the multiplier's product, the value
// an accumulator stores (its shift, rounding and write saturation). An accumulator is a signed integer, exact in a
// JavaScript number (its results before the wrap or the saturation take 42 bits at most); its bits are in its SFRs
// (ACCxL, ACCxH, ACCxU), the one place they are kept.

import { TRAP } from '../device.js';

// the SFRs' words of the DSP engine (their address / 2)
const ACC_W = [0x22 >> 1, 0x28 >> 1];
const SRW = 0x42 >> 1, CORW = 0x44 >> 1;

// SR's upper byte: the accumulators' overflow (the guard bits in use), their sticky saturation, DA (a DO loop active)
export const OA = 0x8000, OB = 0x4000, SA = 0x2000, SB = 0x1000, OAB = 0x0800, SAB = 0x0400, DA = 0x0200;
// CORCON's
export const EDT = 0x0800, DL_SHIFT = 8, DL_MASK = 0x0700;
export const SATDW = 0x0020, IF = 0x0001;
const SATA = 0x0080, SATB = 0x0040, ACCSAT = 0x0010, RND = 0x0002, US_SHIFT = 12;
// INTCON1's: the arithmetic error trap's causes and the overflows' enables
const OVAERR = 0x4000, OVBERR = 0x2000, COVAERR = 0x1000, COVBERR = 0x0800;
const OVATE = 0x0400, OVBTE = 0x0200, COVTE = 0x0100;
export const SFTACERR = 0x0080, DIV0ERR = 0x0040;

const T16 = 0x10000, T32 = 0x100000000, T39 = 0x8000000000, T40 = 0x10000000000;
const s16 = (v) => (v << 16) >> 16;

/** Accumulator n's value (0 A, 1 B), signed. */
export function acc(cpu, n) {
  const w = ACC_W[n], m = cpu.mem;
  return ((m[w + 2] << 24) >> 24) * T32 + m[w + 1] * T16 + m[w];
}

/** Accumulator n's 40 bits written (v signed, in range), ACCxU sign-extended. */
export function setAcc(cpu, n, v) {
  const w = ACC_W[n], m = cpu.mem, hi = Math.floor(v / T32), lo = v - hi * T32;
  m[w] = lo % T16;
  m[w + 1] = lo / T16;
  m[w + 2] = hi;
}

/** SR's OAB and SAB from OA, OB, SA and SB. */
export const combined = (sr) => (sr & ~(OAB | SAB)) | (sr & (OA | OB) ? OAB : 0) | (sr & (SA | SB) ? SAB : 0);

/**
 * An operation's exact result put in accumulator n. Saturation on (SATA, SATB): to 1.31 (ACCSAT 0) or 9.31 (1), Sx
 * set; off: a result past bit 39 wraps, Sx set (the catastrophic overflow). Ox: the guard bits in use, so never after
 * a 1.31 saturation. The traps INTCON1 enables: OVATE / OVBTE on Ox, COVTE on a catastrophic overflow.
 */
export function putAcc(cpu, n, v) {
  const cor = cpu.mem[CORW], over39 = v >= T39 || v < -T39;
  let s = false, lost = false;
  if (cor & (n ? SATB : SATA)) {
    const top = cor & ACCSAT ? T39 : T32 / 2;
    if (v >= top) { v = top - 1; s = true; } else if (v < -top) { v = -top; s = true; }
  } else if (over39) {
    v -= Math.floor((v + T39) / T40) * T40;
    s = lost = true;
  }
  setAcc(cpu, n, v);
  const o = v >= T32 / 2 || v < -T32 / 2;
  let sr = cpu.mem[SRW] & ~(n ? OB : OA);
  if (o) sr |= n ? OB : OA;
  if (s) sr |= n ? SB : SA;
  cpu.mem[SRW] = combined(sr);
  if (o || lost) {
    const en = cpu.mem[cpu.chip.ints.INTCON1 >> 1];
    const why = (o && en & (n ? OVBTE : OVATE) ? (n ? OVBERR : OVAERR) : 0) | (lost && en & COVTE ? (n ? COVBERR : COVAERR) : 0);
    if (why) mathTrap(cpu, why, `accumulator ${n ? 'B' : 'A'} overflowed${lost ? ' its 40 bits' : ' into its guard bits'}`);
  }
}

/** The arithmetic error trap, its cause's flag in INTCON1. */
export function mathTrap(cpu, flag, why) {
  cpu.mem[cpu.chip.ints.INTCON1 >> 1] |= flag;
  cpu.trap(TRAP.MATHERR, why);
}

/** Wm * Wn as the engine multiplies (CORCON: US the signs, the mixed mode's by the register: W4 and W6 unsigned, W5 and
 *  W7 signed, a square's too; IF integers, else fractions, the product doubled). */
export function product(cpu, m, n) {
  const cor = cpu.mem[CORW], us = (cor >> US_SHIFT) & 3;
  let a = cpu.mem[m], b = cpu.mem[n];
  if (us === 0) { a = s16(a); b = s16(b); }
  else if (us === 2) { if (m & 1) a = s16(a); if (n & 1) b = s16(b); }
  return cor & IF ? a * b : 2 * a * b;
}

/** A value shifted right by n (left when negative): arithmetic, exact. */
export const shifted = (v, n) => (n >= 0 ? Math.floor(v / 2 ** n) : v * 2 ** -n);

/** The 16 bits v (an accumulator's, shifted) stores: its bits 31:16, rounded first (CORCON's RND: 1 the
 *  conventional way, 0 to the even one at a half), saturated to 1.15 when SATDW is on. */
export function stored(cpu, v, round) {
  const cor = cpu.mem[CORW];
  let h = Math.floor(v / T16);
  if (round) {
    const low = v - h * T16;
    if (low > 0x8000 || (low === 0x8000 && (cor & RND || h % 2 !== 0))) h++;
  }
  if (cor & SATDW) h = h > 0x7fff ? 0x7fff : h < -0x8000 ? -0x8000 : h;
  return h & 0xffff;
}
