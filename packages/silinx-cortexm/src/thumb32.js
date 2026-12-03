// silinx-cortexm - the 32-bit Thumb-2 instructions (#6647): exec32(cpu, hw1, hw2) decodes them as the ARMv7-M
// Architecture Reference Manual (DDI 0403E, A5.3) groups them, and runs here the data-processing ones (modified
// immediate, plain binary immediate, shifted register, register), the multiplies and the divides; the loads and stores
// are thumb32-mem.js's, the branches and the miscellaneous control thumb32-ctl.js's, the Cortex-M4's DSP instructions
// dsp.js's, its FPU's (the coprocessor space, CP10 and CP11) fpu-exec.js's.
import { out, addWithCarry, shiftC, thumbExpandImmC, decodeImmShift, signExtend, signedSat, unsignedSat, ROR } from './alu.js';
import { Fault, DIVBYZERO, undefined32 } from './faults.js';
import { loadStoreMultiple, loadStoreDual, loadStoreSingle } from './thumb32-mem.js';
import * as dsp from './dsp.js';
import { coprocessor } from './fpu-exec.js';
import { branchControl } from './thumb32-ctl.js';


/** Runs the 32-bit instruction hw1:hw2; its cycles. */
export function exec32(cpu, hw1, hw2) {
  switch (hw1 >>> 11) {
    case 0x1d:
      if ((hw1 & 0xfe40) === 0xe800) return loadStoreMultiple(cpu, hw1, hw2);
      if ((hw1 & 0xfe40) === 0xe840) return loadStoreDual(cpu, hw1, hw2);
      if ((hw1 & 0xfe00) === 0xea00) return shiftedRegister(cpu, hw1, hw2);
      return coprocessor(cpu, hw1, hw2);
    case 0x1e:
      if (hw2 & 0x8000) return branchControl(cpu, hw1, hw2);
      return (hw1 & 0x0200) ? plainImmediate(cpu, hw1, hw2) : modifiedImmediate(cpu, hw1, hw2);
    default:
      if ((hw1 & 0xfe00) === 0xf800) return loadStoreSingle(cpu, hw1, hw2);
      if ((hw1 & 0xff00) === 0xfa00) return register(cpu, hw1, hw2);
      if ((hw1 & 0xff80) === 0xfb00) return multiply(cpu, hw1, hw2);
      if ((hw1 & 0xff80) === 0xfb80) return longMultiplyDivide(cpu, hw1, hw2);
      if ((hw1 & 0xfc00) === 0xfc00) return coprocessor(cpu, hw1, hw2);
      throw undefined32(hw1, hw2);
  }
}

/**
 * The data-processing operations of the modified-immediate and shifted-register encodings (op, hw1[8:5]): AND (TST),
 * BIC, ORR (MOV), ORN (MVN), EOR (TEQ), ADD (CMN), ADC, SBC, SUB (CMP), RSB; `carry` the operand's carry out (for the
 * logical ones). Its cycles.
 */
function dataProcessing(cpu, hw1, hw2, operand, carry) {
  const op = (hw1 >>> 5) & 15, s = (hw1 >>> 4) & 1, rn = hw1 & 15, rd = (hw2 >>> 8) & 15;
  const test = s && rd === 15;
  const a = rn === 15 && (op === 2 || op === 3) ? 0 : cpu.reg(rn);
  let v, arith = false;
  switch (op) {
    case 0: v = (a & operand) >>> 0; break;
    case 1: v = (a & ~operand) >>> 0; break;
    case 2: v = rn === 15 ? operand : (a | operand) >>> 0; break;
    case 3: v = rn === 15 ? ~operand >>> 0 : (a | ~operand) >>> 0; break;
    case 4: v = (a ^ operand) >>> 0; break;
    case 8: v = addWithCarry(a, operand, 0); arith = true; break;
    case 10: v = addWithCarry(a, operand, cpu.c); arith = true; break;
    case 11: v = addWithCarry(a, ~operand >>> 0, cpu.c); arith = true; break;
    case 13: v = addWithCarry(a, ~operand >>> 0, 1); arith = true; break;
    case 14: v = addWithCarry(operand, ~a >>> 0, 1); arith = true; break;
    default: throw undefined32(hw1, hw2);
  }
  const testable = op === 0 || op === 4 || op === 8 || op === 13;
  if (!(test && testable)) {
    if (rd === 15) throw undefined32(hw1, hw2);
    cpu.write(rd, v);
  }
  if (s) {
    if (arith) cpu.nzcv(v, out.c, out.v);
    else cpu.nzc(v, carry);
  }
  return 1;
}

// AND, BIC, ORR, ORN, EOR, ADD, ADC, SBC, SUB, RSB with a modified immediate (ThumbExpandImm)
function modifiedImmediate(cpu, hw1, hw2) {
  const imm12 = ((hw1 & 0x0400) << 1) | ((hw2 >>> 4) & 0x700) | (hw2 & 0xff);
  const imm = thumbExpandImmC(imm12, cpu.c);
  if (imm === null) throw undefined32(hw1, hw2);
  return dataProcessing(cpu, hw1, hw2, imm, out.c);
}

// the same with a register shifted by an immediate (and MOV's shifts: LSL, LSR, ASR, ROR, RRX)
function shiftedRegister(cpu, hw1, hw2) {
  if (((hw1 >>> 5) & 15) === 6) return dsp.pack(cpu, hw1, hw2);
  const [type, amount] = decodeImmShift((hw2 >>> 4) & 3, ((hw2 >>> 10) & 0x1c) | ((hw2 >>> 6) & 3));
  const operand = shiftC(cpu.reg(hw2 & 15), type, amount, cpu.c);
  return dataProcessing(cpu, hw1, hw2, operand, out.c);
}

// ADDW, SUBW, ADR, MOVW, MOVT, SSAT, USAT, SBFX, UBFX, BFI, BFC
function plainImmediate(cpu, hw1, hw2) {
  const op = (hw1 >>> 4) & 31, rn = hw1 & 15, rd = (hw2 >>> 8) & 15;
  const imm12 = ((hw1 & 0x0400) << 1) | ((hw2 >>> 4) & 0x700) | (hw2 & 0xff);
  const lsb = ((hw2 >>> 10) & 0x1c) | ((hw2 >>> 6) & 3), field = hw2 & 31;
  if (rd === 15) throw undefined32(hw1, hw2);
  const r = cpu.reg(rn);
  switch (op) {
    case 0: cpu.write(rd, rn === 15 ? ((cpu.pc + 4) & ~3) + imm12 : r + imm12); return 1;
    case 10: cpu.write(rd, rn === 15 ? ((cpu.pc + 4) & ~3) - imm12 : r - imm12); return 1;
    case 4: case 12: {
      const imm16 = ((hw1 & 15) << 12) | imm12;
      cpu.r[rd] = op === 4 ? imm16 : ((imm16 << 16) | (cpu.r[rd] & 0xffff)) >>> 0;
      return 1;
    }
    case 16: case 18: case 24: case 26: {   // SSAT, USAT (the 16-bit forms: DSP)
      const sh = (op >>> 1) & 1;
      if (sh && lsb === 0) return dsp.sat16(cpu, hw1, hw2, op >= 24);
      const operand = sh ? (r | 0) >> lsb : (r << lsb) | 0;
      const [v, sat] = op < 24 ? signedSat(operand, field + 1) : unsignedSat(operand, field);
      cpu.r[rd] = v;
      if (sat) cpu.q = 1;
      return 1;
    }
    case 20: case 28: {   // SBFX, UBFX
      if (lsb + field > 31) throw undefined32(hw1, hw2);
      const bits = (r >>> lsb) & (field === 31 ? 0xffffffff : (2 ** (field + 1)) - 1);
      cpu.r[rd] = op === 20 ? signExtend(bits, field + 1) : bits;
      return 1;
    }
    case 22: {   // BFI, BFC (Rn 15)
      if (field < lsb) throw undefined32(hw1, hw2);
      const width = field - lsb + 1;
      const mask = (width === 32 ? 0xffffffff : ((2 ** width) - 1) * (2 ** lsb)) >>> 0;
      const bits = rn === 15 ? 0 : (r << lsb) & mask;
      cpu.r[rd] = ((cpu.r[rd] & ~mask) | bits) >>> 0;
      return 1;
    }
    default: throw undefined32(hw1, hw2);
  }
}

// LSL, LSR, ASR, ROR (register); SXTH, UXTH, SXTB, UXTB; REV, REV16, RBIT, REVSH, CLZ
function register(cpu, hw1, hw2) {
  if ((hw2 & 0xf000) !== 0xf000) throw undefined32(hw1, hw2);
  const op1 = (hw1 >>> 4) & 15, op2 = (hw2 >>> 4) & 15, rn = hw1 & 15, rd = (hw2 >>> 8) & 15, rm = hw2 & 15;
  if (rd === 15) throw undefined32(hw1, hw2);
  if (!(op1 & 8) && op2 === 0) {
    const v = shiftC(cpu.r[rn], (op1 >>> 1) & 3, cpu.r[rm] & 0xff, cpu.c);
    cpu.r[rd] = v;
    if (op1 & 1) cpu.nzc(v, out.c);
    return 1;
  }
  if (!(op1 & 8) && (op2 & 8)) {   // the extends
    if (rn !== 15 || op1 === 2 || op1 === 3 || op1 > 5) return dsp.extend(cpu, hw1, hw2);
    const v = shiftC(cpu.r[rm], ROR, ((hw2 >>> 4) & 3) * 8, 0);
    switch (op1) {
      case 0: cpu.r[rd] = signExtend(v, 16); break;
      case 1: cpu.r[rd] = v & 0xffff; break;
      case 4: cpu.r[rd] = signExtend(v, 8); break;
      default: cpu.r[rd] = v & 0xff;
    }
    return 1;
  }
  if ((op1 & 12) === 8 && (op2 & 12) === 8) {   // the miscellaneous operations
    const v = cpu.r[rm];
    switch (((op1 & 3) << 2) | (op2 & 3)) {
      case 4: cpu.r[rd] = ((v >>> 24) | ((v >>> 8) & 0xff00) | ((v & 0xff00) << 8) | (v << 24)) >>> 0; return 1;
      case 5: cpu.r[rd] = (((v >>> 8) & 0x00ff00ff) | ((v & 0x00ff00ff) << 8)) >>> 0; return 1;
      case 6: {
        let x = v, y = 0;
        for (let i = 0; i < 32; i++) { y = (y << 1) | (x & 1); x >>>= 1; }
        cpu.r[rd] = y >>> 0;
        return 1;
      }
      case 7: cpu.r[rd] = signExtend(((v & 0xff) << 8) | ((v >>> 8) & 0xff), 16); return 1;
      case 12: cpu.r[rd] = Math.clz32(v); return 1;
      default: return dsp.misc(cpu, hw1, hw2, ((op1 & 3) << 2) | (op2 & 3));
    }
  }
  if ((op1 & 8) && !(op2 & 8)) return dsp.parallel(cpu, hw1, hw2);
  throw undefined32(hw1, hw2);
}

// MUL, MLA, MLS
function multiply(cpu, hw1, hw2) {
  const op1 = (hw1 >>> 4) & 7, op2 = (hw2 >>> 4) & 3;
  const rn = hw1 & 15, ra = hw2 >>> 12, rd = (hw2 >>> 8) & 15, rm = hw2 & 15;
  if (hw2 & 0xc0) throw undefined32(hw1, hw2);
  if (op1 !== 0) return dsp.multiply(cpu, hw1, hw2);
  if (op2 > 1) throw undefined32(hw1, hw2);
  const p = Math.imul(cpu.r[rn], cpu.r[rm]);
  if (op2 === 1) { cpu.r[rd] = cpu.r[ra] - p; return cpu.timing.multiplyAccumulate; }
  if (ra === 15) { cpu.r[rd] = p; return 1; }
  cpu.r[rd] = cpu.r[ra] + p;
  return cpu.timing.multiplyAccumulate;
}

// SMULL, UMULL, SMLAL, UMLAL, SDIV, UDIV
function longMultiplyDivide(cpu, hw1, hw2) {
  const op1 = (hw1 >>> 4) & 7, op2 = (hw2 >>> 4) & 15;
  const rn = hw1 & 15, lo = hw2 >>> 12, hi = (hw2 >>> 8) & 15, rm = hw2 & 15;
  const a = cpu.r[rn], b = cpu.r[rm];
  if ((op1 === 1 || op1 === 3) && op2 === 15) {
    if ((hw2 & 0xf000) !== 0xf000) throw undefined32(hw1, hw2);
    if (b === 0) {
      if (cpu.scs.divideTrap) throw new Fault('usage', DIVBYZERO, `division by zero at 0x${(cpu.pc >>> 0).toString(16).toUpperCase()}`);
      cpu.r[hi] = 0;
      return 2;
    }
    cpu.r[hi] = op1 === 1 ? ((a | 0) === -0x80000000 && (b | 0) === -1 ? a : Math.trunc((a | 0) / (b | 0))) : Math.floor(a / b);
    // (the divide stops early: 2 to 12 cycles by the quotient's bits)
    const bits = Math.max(0, Math.clz32(op1 === 1 ? Math.abs(b | 0) : b) - Math.clz32(op1 === 1 ? Math.abs(a | 0) : a));
    return Math.min(12, 2 + Math.ceil(bits / 4));
  }
  if (op2 !== 0 || ![0, 2, 4, 6].includes(op1)) return dsp.longMultiply(cpu, hw1, hw2);
  const signed = !(op1 & 2);
  let p = signed ? BigInt(a | 0) * BigInt(b | 0) : BigInt(a) * BigInt(b);
  if (op1 & 4) p += (BigInt(cpu.r[hi]) << 32n) | BigInt(cpu.r[lo]);
  cpu.r[lo] = Number(p & 0xffffffffn);
  cpu.r[hi] = Number((p >> 32n) & 0xffffffffn);
  return cpu.timing.longMultiply + (op1 & 4 ? 1 : 0);
}
