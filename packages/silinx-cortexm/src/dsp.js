// silinx-cortexm - the Cortex-M4's DSP extension (#6647, phase 3; ARMv7E-M, the ARMv7-M ARM's A7.7 for each
// instruction): the parallel additions and subtractions of halfwords and bytes (S, Q, SH, U, UQ, UH: SADD16, QSUB8,
// UHASX…; the S and U forms set APSR's GE bits), SEL, QADD, QSUB, QDADD, QDSUB, the extends with an addition (SXTAH,
// UXTAB…) and of two bytes (SXTB16, UXTAB16…), PKHBT and PKHTB, SSAT16 and USAT16, the halfword multiplies
// (SMULxy, SMLAxy, SMULWy, SMLAWy, SMUAD, SMLAD, SMUSD, SMLSD with X, SMMUL, SMMLA, SMMLS with R, USAD8, USADA8) and the
// long ones (SMLALxy, SMLALD, SMLSLD, UMAAL); Q set where they saturate or overflow. Each runs in one cycle (the M4's
// single-cycle MAC). A Cortex-M3 has none of them: an undefined instruction, said as such.
import { undefined32 } from './faults.js';
import { shiftC, ROR } from './alu.js';

const s16 = (x) => (x << 16) >> 16;
const hi16 = (x) => x >> 16;
const s8 = (x) => (x << 24) >> 24;
const NOT_M3 = 'a DSP instruction, the Cortex-M4\'s (none on the Cortex-M3)';

function check(cpu, hw1, hw2) {
  if (!cpu.timing.dsp) throw undefined32(hw1, hw2, NOT_M3);
}

const satS = (x, bits) => { const max = 2 ** (bits - 1) - 1, min = -(2 ** (bits - 1)); return x > max ? [max, true] : x < min ? [min, true] : [x, false]; };
const satU = (x, bits) => { const max = 2 ** bits - 1; return x > max ? [max, true] : x < 0 ? [0, true] : [x, false]; };

/** The parallel additions and subtractions (A5.3.15, A5.3.16): hw1 = 11111010 1 op1 Rn, hw2 = 1111 Rd 0 kind Rm. */
export function parallel(cpu, hw1, hw2) {
  check(cpu, hw1, hw2);
  const op = (hw1 >>> 4) & 7, kind = (hw2 >>> 4) & 7, a = cpu.r[hw1 & 15], b = cpu.r[hw2 & 15], rd = (hw2 >>> 8) & 15;
  const unsigned = (kind & 4) !== 0, form = kind & 3;   // 0: plain (GE), 1: saturating, 2: halving
  if (form === 3 || ![0, 1, 2, 4, 5, 6].includes(op)) throw undefined32(hw1, hw2);
  const halves = op === 1 || op === 2 || op === 5 || op === 6;
  const lane = halves ? 16 : 8;
  const get = (x, i) => (unsigned ? (x >>> (lane * i)) & (2 ** lane - 1) : (halves ? (i ? hi16(x) : s16(x)) : s8(x >>> (8 * i))));
  const n = halves ? 2 : 4;
  let result = 0, ge = 0;
  for (let i = 0; i < n; i++) {
    let v;
    if (op === 1 || op === 0) v = get(a, i) + get(b, i);                       // ADD16, ADD8
    else if (op === 5 || op === 4) v = get(a, i) - get(b, i);                  // SUB16, SUB8
    else if (op === 2) v = i === 0 ? get(a, 0) - get(b, 1) : get(a, 1) + get(b, 0);   // ASX
    else v = i === 0 ? get(a, 0) + get(b, 1) : get(a, 1) - get(b, 0);          // SAX
    const add = op === 1 || op === 0 || (op === 2 && i === 1) || (op === 6 && i === 0);
    if (form === 0) {
      const set = unsigned ? (add ? v >= 2 ** lane : v >= 0) : v >= 0;
      if (set) ge |= (halves ? 3 : 1) << (halves ? 2 * i : i);
    } else if (form === 1) v = (unsigned ? satU : satS)(v, lane)[0];
    else v = Math.floor(v / 2);
    result |= (v & (2 ** lane - 1)) << (lane * i);
  }
  cpu.r[rd] = result >>> 0;
  if (form === 0) cpu.ge = ge;
  return 1;
}

/** SEL, QADD, QSUB, QDADD, QDSUB (A5.3.18's DSP ones): op the (hw1[5:4], hw2[5:4]) pair. */
export function misc(cpu, hw1, hw2, op) {
  check(cpu, hw1, hw2);
  const rn = cpu.r[hw1 & 15], rm = cpu.r[hw2 & 15], rd = (hw2 >>> 8) & 15;
  if (op === 8) {   // SEL
    let v = 0;
    for (let i = 0; i < 4; i++) v |= (((cpu.ge >>> i) & 1 ? rn : rm) >>> (8 * i) & 0xff) << (8 * i);
    cpu.r[rd] = v >>> 0;
    return 1;
  }
  if (op > 3) throw undefined32(hw1, hw2);
  let q = false, operand = rn | 0;
  if (op & 1) { let s; [operand, s] = satS(2 * operand, 32); q ||= s; }   // QDADD, QDSUB
  const [v, s] = satS(op & 2 ? (rm | 0) - operand : (rm | 0) + operand, 32);
  cpu.r[rd] = v >>> 0;
  if (q || s) cpu.q = 1;
  return 1;
}

/** The extends with an addition and of two bytes: SXTAH, UXTAH, SXTB16, UXTB16, SXTAB16, UXTAB16, SXTAB, UXTAB. */
export function extend(cpu, hw1, hw2) {
  check(cpu, hw1, hw2);
  const op1 = (hw1 >>> 4) & 7, rn = hw1 & 15, rd = (hw2 >>> 8) & 15;
  const m = shiftC(cpu.r[hw2 & 15], ROR, ((hw2 >>> 4) & 3) * 8, 0);
  const base = rn === 15 ? 0 : cpu.r[rn];
  let v;
  switch (op1) {
    case 0: v = base + s16(m); break;
    case 1: v = base + (m & 0xffff); break;
    case 2: case 3: {
      const lo = op1 === 2 ? s8(m) : m & 0xff, hi = op1 === 2 ? s8(m >>> 16) : (m >>> 16) & 0xff;
      v = (((rn === 15 ? 0 : base) + lo) & 0xffff) | ((((rn === 15 ? 0 : base >>> 16) + hi) & 0xffff) << 16);
      break;
    }
    case 4: v = base + s8(m); break;
    case 5: v = base + (m & 0xff); break;
    default: throw undefined32(hw1, hw2);
  }
  cpu.r[rd] = v >>> 0;
  return 1;
}

/** PKHBT, PKHTB (the shifted-register data processing's op 0110). */
export function pack(cpu, hw1, hw2) {
  check(cpu, hw1, hw2);
  const rn = cpu.r[hw1 & 15], rm = cpu.r[hw2 & 15], rd = (hw2 >>> 8) & 15, tb = (hw2 >>> 5) & 1;
  const imm = ((hw2 >>> 10) & 0x1c) | ((hw2 >>> 6) & 3);
  if (hw1 & 0x10) throw undefined32(hw1, hw2);
  cpu.r[rd] = tb
    ? ((rn & 0xffff0000) | (((rm | 0) >> (imm || 31) >> (imm ? 0 : 1)) & 0xffff)) >>> 0
    : (((rm << imm) & 0xffff0000) | (rn & 0xffff)) >>> 0;
  return 1;
}

/** SSAT16, USAT16. */
export function sat16(cpu, hw1, hw2, unsigned) {
  check(cpu, hw1, hw2);
  const rn = cpu.r[hw1 & 15], rd = (hw2 >>> 8) & 15, n = hw2 & 15;
  let q = false, v = 0;
  for (let i = 0; i < 2; i++) {
    const x = i ? hi16(rn) : s16(rn);
    const [r, s] = unsigned ? satU(x, n) : satS(x, n + 1);
    q ||= s;
    v |= (r & 0xffff) << (16 * i);
  }
  cpu.r[rd] = v >>> 0;
  if (q) cpu.q = 1;
  return 1;
}

const half = (x, top) => (top ? hi16(x) : s16(x));

/** The halfword multiplies (A5.3.17, op1 001-111). */
export function multiply(cpu, hw1, hw2) {
  check(cpu, hw1, hw2);
  const op1 = (hw1 >>> 4) & 7, op2 = (hw2 >>> 4) & 3;
  const rn = cpu.r[hw1 & 15], rm = cpu.r[hw2 & 15], ra = hw2 >>> 12, rd = (hw2 >>> 8) & 15;
  const acc = ra === 15 ? 0 : cpu.r[ra] | 0;
  let v, check32 = false;
  switch (op1) {
    case 1: v = half(rn, op2 & 2) * half(rm, op2 & 1) + acc; check32 = ra !== 15; break;   // SMULxy, SMLAxy
    case 2: case 4: {   // SMUAD, SMLAD, SMUSD, SMLSD (X: Rm's halves swapped)
      if (op2 > 1) throw undefined32(hw1, hw2);
      const m = op2 ? ((rm >>> 16) | (rm << 16)) >>> 0 : rm;
      const p1 = s16(rn) * s16(m), p2 = hi16(rn) * hi16(m);
      v = (op1 === 2 ? p1 + p2 : p1 - p2) + acc;
      check32 = true;
      break;
    }
    case 3: {   // SMULWy, SMLAWy: the 48-bit product's bits 47:16
      if (op2 > 1) throw undefined32(hw1, hw2);
      v = Number((BigInt(rn | 0) * BigInt(half(rm, op2 & 1))) >> 16n) + acc;
      check32 = ra !== 15;
      break;
    }
    case 5: case 6: {   // SMMUL, SMMLA, SMMLS (R: rounded)
      if (op2 > 1 || (op1 === 6 && ra === 15)) throw undefined32(hw1, hw2);
      const p = BigInt(rn | 0) * BigInt(rm | 0), a = BigInt(acc) << 32n;
      const r = (op1 === 5 ? a + p : a - p) + (op2 ? 0x80000000n : 0n);
      cpu.r[rd] = Number(BigInt.asUintN(32, r >> 32n));
      return 1;
    }
    case 7: {   // USAD8, USADA8
      if (op2 !== 0) throw undefined32(hw1, hw2);
      let s = 0;
      for (let i = 0; i < 4; i++) s += Math.abs(((rn >>> (8 * i)) & 0xff) - ((rm >>> (8 * i)) & 0xff));
      cpu.r[rd] = (s + (ra === 15 ? 0 : cpu.r[ra])) >>> 0;
      return 1;
    }
    default: throw undefined32(hw1, hw2);
  }
  if (check32 && (v > 0x7fffffff || v < -0x80000000)) cpu.q = 1;
  cpu.r[rd] = v >>> 0;
  return 1;
}

/** The long ones (A5.3.18's op1 100-110): SMLALxy, SMLALD, SMLSLD, UMAAL. */
export function longMultiply(cpu, hw1, hw2) {
  check(cpu, hw1, hw2);
  const op1 = (hw1 >>> 4) & 7, op2 = (hw2 >>> 4) & 15;
  const rn = cpu.r[hw1 & 15], rm = cpu.r[hw2 & 15], lo = hw2 >>> 12, hi = (hw2 >>> 8) & 15;
  const acc = (BigInt(cpu.r[hi]) << 32n) | BigInt(cpu.r[lo]);
  let r;
  if (op1 === 4 && (op2 & 12) === 8) r = acc + BigInt(half(rn, op2 & 2) * half(rm, op2 & 1));
  else if ((op1 === 4 || op1 === 5) && (op2 & 14) === 12) {
    const m = op2 & 1 ? ((rm >>> 16) | (rm << 16)) >>> 0 : rm;
    const p1 = BigInt(s16(rn) * s16(m)), p2 = BigInt(hi16(rn) * hi16(m));
    r = acc + (op1 === 4 ? p1 + p2 : p1 - p2);
  } else if (op1 === 6 && op2 === 6) r = BigInt(rn) * BigInt(rm) + BigInt(cpu.r[hi]) + BigInt(cpu.r[lo]);
  else throw undefined32(hw1, hw2);
  r = BigInt.asUintN(64, r);
  cpu.r[lo] = Number(r & 0xffffffffn);
  cpu.r[hi] = Number(r >> 32n);
  return 1;
}
