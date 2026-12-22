// silinx-cortexa - the media instructions (#4690; DDI 0406C A5.4): the parallel additions and subtractions, the packing,
// extending, saturating and reversing ones, SEL, the bit fields, the dual and the most significant word multiplies, USAD8;
// and the saturating additions and halfword multiplies of the miscellaneous space (A5.2.5, A5.2.7). Q is set where the
// architecture says, and stays set.
import { ror, smulh } from './alu.js';
import { undefinedInstruction, unpredictable } from './stops.js';

const s16 = (x) => (x << 16) >> 16, s8 = (x) => (x << 24) >> 24;
const half = (x, top) => (top ? x >> 16 : (x << 16) >> 16);
const no15 = (...rs) => { if (rs.includes(15)) throw unpredictable('the PC as a register of it'); };

const MAX = 0x7fffffff, MIN = -0x80000000;
/** x (an integer a double holds) saturated to a signed word, Q set when it was. */
function satWord(psr, x) {
  if (x > MAX) { psr.q = 1; return MAX; }
  if (x < MIN) { psr.q = 1; return MIN; }
  return x;
}
/** x to `bits` bits, signed or not, Q set when it did not fit. */
function saturate(psr, x, bits, unsigned) {
  const max = unsigned ? 2 ** bits - 1 : 2 ** (bits - 1) - 1, min = unsigned ? 0 : -(2 ** (bits - 1));
  if (x > max) { psr.q = 1; return max; }
  if (x < min) { psr.q = 1; return min; }
  return x;
}
// Q set when x is out of a signed word (the accumulating multiplies: the result wraps)
const wrap = (psr, x) => { if (x > MAX || x < MIN) psr.q = 1; return x; };

/** QADD, QSUB, QDADD, QDSUB. */
export function saturating(cpu, w) {
  const { r, psr } = cpu, op = (w >>> 21) & 3, rn = (w >>> 16) & 15, rd = (w >>> 12) & 15, rm = w & 15;
  no15(rn, rd, rm);
  if ((w >>> 8) & 15) throw unpredictable('bits 11 to 8 not 0');
  let b = r[rn] | 0;
  if (op & 2) b = satWord(psr, 2 * b);
  r[rd] = satWord(psr, op & 1 ? (r[rm] | 0) - b : (r[rm] | 0) + b);
}

/** SMLAxy, SMLAWy, SMULWy, SMLALxy, SMULxy. */
export function halfMultiply(cpu, w) {
  const { r, psr } = cpu, op = (w >>> 21) & 3, rd = (w >>> 16) & 15, ra = (w >>> 12) & 15, rm = (w >>> 8) & 15, rn = w & 15;
  const n = r[rn] | 0, m = half(r[rm], w & 64), x = w & 32;
  no15(rd, rm, rn);
  if (op === 3 || (op === 1 && x)) {   // SMULxy, SMULWy
    if (ra) throw unpredictable('bits 15 to 12 not 0');
    r[rd] = op === 3 ? half(n, x) * m : Math.floor(n * m / 65536);
    return;
  }
  no15(ra);
  if (op === 2) {
    if (rd === ra) throw unpredictable('the two halves of the result in one register');
    accumulateLong(r, rd, ra, half(n, x) * m);
    return;
  }
  r[rd] = wrap(psr, (op === 1 ? Math.floor(n * m / 65536) : half(n, x) * m) + (r[ra] | 0));
}

/** RdHi:RdLo += v, a signed integer of at most 34 bits. */
function accumulateLong(r, hi, lo, v) {
  const low = r[lo] + (v >>> 0), high = r[hi] + Math.floor(v / 4294967296) + (low > 0xffffffff ? 1 : 0);
  r[lo] = low; r[hi] = high;
}

// the parallel additions and subtractions: op1 1 plain (GE), 2 saturating, 3 halving; unsigned with bit 22
function parallel(cpu, w) {
  const { r, psr } = cpu, unsigned = w & (1 << 22), form = (w >>> 20) & 3, op = (w >>> 5) & 7;
  const rn = (w >>> 16) & 15, rd = (w >>> 12) & 15, rm = w & 15;
  if (!form || op === 5 || op === 6) throw undefinedInstruction('no parallel addition or subtraction');
  if (((w >>> 8) & 15) !== 15) throw unpredictable('bits 11 to 8 not 1');
  no15(rn, rd, rm);
  const a = r[rn], b = r[rm], bytes = op & 4, bits = bytes ? 8 : 16, lanes = bytes ? 4 : 2;
  const get = (x, i) => (bytes ? (unsigned ? (x >>> (8 * i)) & 255 : s8(x >>> (8 * i))) : unsigned ? (x >>> (16 * i)) & 65535 : s16(x >>> (16 * i)));
  let result = 0, ge = 0;
  for (let i = 0; i < lanes; i++) {
    // (ASX: the high halves add, SAX: the low ones; both take the second operand's halves exchanged)
    const cross = op === 1 || op === 2, add = op === 0 || op === 4 || (op === 1 && i === 1) || (op === 2 && i === 0);
    const x = get(a, i), y = get(b, cross ? 1 - i : i);
    let v = add ? x + y : x - y;
    if (form === 1) { if (unsigned && add ? v >= 2 ** bits : v >= 0) ge |= bytes ? 1 << i : 3 << (2 * i); }
    else if (form === 2) {
      const max = unsigned ? 2 ** bits - 1 : 2 ** (bits - 1) - 1, min = unsigned ? 0 : -(2 ** (bits - 1));
      v = Math.min(max, Math.max(min, v));
    } else v >>= 1;
    result |= (v & (2 ** bits - 1)) << (bits * i);
  }
  r[rd] = result;
  if (form === 1) psr.ge = ge;
}

const rev16 = (x) => ((x & 0x00ff00ff) << 8) | ((x >>> 8) & 0x00ff00ff);
function rbit(x) {
  let v = 0;
  for (let i = 0; i < 32; i++) v |= ((x >>> i) & 1) << (31 - i);
  return v;
}

// packing, unpacking, saturation and reversal (A5.4.3): op1 bits 22:20, op2 bits 7:5
function packing(cpu, w) {
  const { r, psr } = cpu, op1 = (w >>> 20) & 7, op2 = (w >>> 5) & 7;
  const rn = (w >>> 16) & 15, rd = (w >>> 12) & 15, rm = w & 15, m = r[rm], sh = (w >>> 7) & 31;
  const ones = (v) => { if (v !== 15) throw unpredictable('bits that are 1 are not'); };
  no15(rd, rm);
  if (op1 === 0 && !(op2 & 1)) {   // PKHBT, PKHTB
    no15(rn);
    r[rd] = op2 & 2 ? (r[rn] & 0xffff0000) | ((sh ? m >> sh : m >> 31) & 0xffff) : (r[rn] & 0xffff) | ((m << sh) & 0xffff0000);
    return;
  }
  if (op1 & 2 && !(op2 & 1)) {     // SSAT, USAT
    const v = op2 & 2 ? (sh ? m >> sh : m >> 31) : m << sh, bits = (w >>> 16) & 31;
    r[rd] = saturate(psr, v, op1 & 4 ? bits : bits + 1, op1 & 4);
    return;
  }
  if (op2 === 3 && op1 !== 1 && op1 !== 5) {   // the extends, with an addition unless Rn is 15
    if ((w >>> 8) & 3) throw unpredictable('bits 9 and 8 not 0');
    const v = ror(m, ((w >>> 10) & 3) * 8), a = rn === 15 ? 0 : r[rn];
    switch (op1) {
      case 0: r[rd] = ((a + s8(v)) & 0xffff) | (((a >>> 16) + s8(v >>> 16)) << 16); return;
      case 2: r[rd] = a + s8(v); return;
      case 3: r[rd] = a + s16(v); return;
      case 4: r[rd] = ((a + (v & 255)) & 0xffff) | (((a >>> 16) + ((v >>> 16) & 255)) << 16); return;
      case 6: r[rd] = a + (v & 255); return;
      default: r[rd] = a + (v & 65535); return;
    }
  }
  if (op1 === 0 && op2 === 5) {    // SEL
    no15(rn); ones((w >>> 8) & 15);
    let mask = 0;
    for (let i = 0; i < 4; i++) if ((psr.ge >>> i) & 1) mask |= 255 << (8 * i);
    r[rd] = (r[rn] & mask) | (m & ~mask);
    return;
  }
  if ((op1 === 2 || op1 === 6) && op2 === 1) {   // SSAT16, USAT16
    ones((w >>> 8) & 15);
    const u = op1 === 6, bits = u ? rn : rn + 1;
    r[rd] = (saturate(psr, s16(m), bits, u) & 0xffff) | (saturate(psr, m >> 16, bits, u) << 16);
    return;
  }
  if ((op1 === 3 || op1 === 7) && (op2 === 1 || op2 === 5)) {   // REV, REV16, RBIT, REVSH
    ones(rn); ones((w >>> 8) & 15);
    r[rd] = op1 === 3 ? (op2 === 1 ? ror(rev16(m) >>> 0, 16) : rev16(m)) : op2 === 1 ? rbit(m) : s16(rev16(m));
    return;
  }
  throw undefinedInstruction('no packing, saturation or reversal instruction');
}

// the signed multiplies, dual or of the most significant word (A5.4.4)
function signedMultiply(cpu, w) {
  const { r, psr } = cpu, op1 = (w >>> 20) & 7, op2 = (w >>> 5) & 7;
  const rd = (w >>> 16) & 15, ra = (w >>> 12) & 15, rm = (w >>> 8) & 15, rn = w & 15;
  if ((op1 === 1 || op1 === 3) && op2 === 0) throw undefinedInstruction(`${op1 === 1 ? 'SDIV' : 'UDIV'}, which the Cortex-A9 does not have`);
  if ((op1 === 0 || op1 === 4) && op2 < 4) {   // SMLAD, SMLSD, SMUAD, SMUSD; SMLALD, SMLSLD
    no15(rd, rm, rn);
    const m = op2 & 1 ? ror(r[rm], 16) : r[rm], a = half(r[rn], 0) * half(m, 0), b = half(r[rn], 1) * half(m, 1), v = op2 & 2 ? a - b : a + b;
    if (op1 === 0) { r[rd] = wrap(psr, v + (ra === 15 ? 0 : r[ra] | 0)); return; }
    if (ra === 15 || rd === ra) throw unpredictable('the registers of a long result');
    accumulateLong(r, rd, ra, v);
    return;
  }
  if (op1 === 5 && (op2 < 2 || op2 > 5)) {     // SMMLA, SMMUL, SMMLS, with R rounded
    no15(rd, rm, rn);
    const minus = op2 & 4, hi = smulh(r[rn], r[rm]), lo = Math.imul(r[rn], r[rm]) >>> 0;
    if (minus) no15(ra);
    // (the accumulator the high word of 64 bits, the low word's carry or borrow and the rounding's into it)
    const a = ra === 15 ? 0 : r[ra], round = op2 & 1 ? 0x80000000 : 0;
    r[rd] = minus ? a - hi + Math.floor((round - lo) / 4294967296) : a + hi + Math.floor((round + lo) / 4294967296);
    return;
  }
  throw undefinedInstruction('no signed multiply');
}

/** A media instruction. */
export function media(cpu, w) {
  const r = cpu.r, op1 = (w >>> 20) & 31, op2 = (w >>> 5) & 7;
  switch (op1 >>> 3) {
    case 0: parallel(cpu, w); return;
    case 1: packing(cpu, w); return;
    case 2: signedMultiply(cpu, w); return;
    default:
  }
  const rd = (w >>> 12) & 15, lsb = (w >>> 7) & 31, top = (w >>> 16) & 31, rn = w & 15;
  if (op1 === 24 && op2 === 0) {               // USAD8, USADA8: Rd, Ra, Rm, Rn as the multiplies'
    const d = (w >>> 16) & 15, a = r[rn], b = r[(w >>> 8) & 15];
    no15(d, (w >>> 8) & 15, rn);
    let v = rd === 15 ? 0 : r[rd];
    for (let i = 0; i < 32; i += 8) v += Math.abs(((a >>> i) & 255) - ((b >>> i) & 255));
    r[d] = v;
    return;
  }
  if ((op1 & 0b11010) === 0b11010 && (op2 & 3) === 2) {   // SBFX, UBFX
    no15(rd, rn);
    if (lsb + top > 31) throw unpredictable('a bit field past bit 31');
    const v = r[rn] << (31 - lsb - top);
    r[rd] = op1 & 4 ? v >>> (31 - top) : v >> (31 - top);
    return;
  }
  if ((op1 & 0b11110) === 0b11100 && (op2 & 3) === 0) {   // BFC, BFI
    no15(rd);
    if (top < lsb) throw unpredictable('a bit field whose last bit is before its first');
    const mask = (0xffffffff >>> (31 - top + lsb)) << lsb;
    r[rd] = (r[rd] & ~mask) | (rn === 15 ? 0 : (r[rn] << lsb) & mask);
    return;
  }
  throw undefinedInstruction(op1 === 31 && op2 === 7 ? 'UDF' : 'no media instruction');
}
