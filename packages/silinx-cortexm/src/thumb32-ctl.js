// silinx-cortexm - the 32-bit branches and miscellaneous control (#6647; A5.3.4 of the ARMv7-M Architecture Reference
// Manual, DDI 0403E): B (conditional and not), BL, MSR and MRS on the special registers (B5.2.2-B5.2.3: APSR, IPSR,
// EPSR and their combinations, MSP, PSP, PRIMASK, BASEPRI, BASEPRI_MAX, FAULTMASK, CONTROL), the hints (NOP.W, YIELD.W,
// WFE.W, WFI.W, SEV.W; ARMv8-M's CSDB a NOP too), CLREX, DSB, DMB, ISB, UDF; ARMv8-M's special registers (MSPLIM,
// PSPLIM, the Non-secure ones: v8m.js) and CONTROL.SFPA.
import { conditionHolds, signExtend } from './alu.js';
import { undefined32 } from './faults.js';
import { readSpecial, writeSpecial } from './v8m.js';

/** The branches and miscellaneous control: hw1 = 11110…, hw2 = 1…; its cycles. */
export function branchControl(cpu, hw1, hw2) {
  const s = (hw1 >>> 10) & 1, j1 = (hw2 >>> 13) & 1, j2 = (hw2 >>> 11) & 1;
  switch (hw2 & 0x5000) {
    case 0x1000: case 0x5000: {   // B (T4), BL
      const i1 = (j1 ^ s) ^ 1, i2 = (j2 ^ s) ^ 1;
      const imm = signExtend((s << 24) | (i1 << 23) | (i2 << 22) | ((hw1 & 0x3ff) << 12) | ((hw2 & 0x7ff) << 1), 25);
      if (hw2 & 0x4000) cpu.r[14] = (cpu.pc + 4) | 1;
      else if (cpu.inIt() && !cpu.lastInIt()) throw undefined32(hw1, hw2);
      cpu.branch(cpu.pc + 4 + imm);
      return 1 + cpu.refill;
    }
    case 0x0000: break;
    default: throw undefined32(hw1, hw2);   // BLX (immediate): no ARM state
  }
  if ((hw1 & 0x0380) !== 0x0380) {   // B (T3), conditional
    if (cpu.inIt()) throw undefined32(hw1, hw2);
    const cond = (hw1 >>> 6) & 15;
    if (!conditionHolds(cond, cpu.n, cpu.z, cpu.c, cpu.v)) return 1;
    const imm = signExtend((s << 20) | (j2 << 19) | (j1 << 18) | ((hw1 & 0x3f) << 12) | ((hw2 & 0x7ff) << 1), 21);
    cpu.branch(cpu.pc + 4 + imm);
    return 1 + cpu.refill;
  }
  if ((hw1 & 0xffe0) === 0xf380 && (hw2 & 0x3300) === 0) {
    msr(cpu, hw2 & 0xff, (hw2 >>> 10) & 3, cpu.r[hw1 & 15], hw1, hw2);
    return 1;
  }
  if ((hw1 & 0xffe0) === 0xf3e0 && (hw2 & 0x3000) === 0) {
    const rd = (hw2 >>> 8) & 15;
    if (rd === 13 || rd === 15) throw undefined32(hw1, hw2);   // (LR allowed, #9126)
    cpu.r[rd] = mrs(cpu, hw2 & 0xff, hw1, hw2);
    return 1;
  }
  if (hw1 === 0xf3af && (hw2 & 0x3700) === 0) return cpu.hint(hw2 & 0xff);
  if (hw1 === 0xf3bf && (hw2 & 0x3f00) === 0x0f00) {
    const op = (hw2 >>> 4) & 15;
    if (op === 2) { cpu.monitor = null; return 1; }   // CLREX
    if (op >= 4 && op <= 6) return op === 6 ? 1 + cpu.refill : 1;   // DSB, DMB, ISB (the pipeline flushed)
  }
  throw undefined32(hw1, hw2);   // UDF and the rest
}

/** MRS: the special register SYSm's value (an unprivileged read of a privileged one is 0). */
function mrs(cpu, sysm, hw1 = 0, hw2 = 0) {
  if (sysm < 8) {
    let v = 0;
    if (sysm & 1) v |= cpu.ipsr;
    if (!(sysm & 4)) v |= cpu.apsr;
    return v >>> 0;
  }
  const priv = cpu.privileged();
  switch (sysm) {
    case 8: return priv ? cpu.msp : 0;
    case 9: return priv ? cpu.psp : 0;
    case 16: return cpu.primask;
    case 17: case 18: return cpu.basepri;
    case 19: return cpu.faultmask;
    case 20: return cpu.control;
    default: {
      const v = readSpecial(cpu, sysm);
      if (v === null) throw undefined32(hw1, hw2);
      return v;
    }
  }
}

/** MSR: the special register SYSm written (mask: APSR's fields, bit 1 NZCVQ, bit 0 GE); an unprivileged write of a
 *  privileged one is ignored. */
function msr(cpu, sysm, mask, value, hw1 = 0, hw2 = 0) {
  if (sysm < 8) {
    if (!mask) throw undefined32(hw1, hw2);
    if (!(sysm & 4)) {
      if (mask & 2) { const ge = cpu.ge; cpu.apsr = value; cpu.ge = ge; }
      if ((mask & 1) && cpu.timing.dsp) cpu.ge = (value >>> 16) & 15;
    }
    return;
  }
  if (!cpu.privileged()) return;
  const ex = cpu.exceptions;
  switch (sysm) {
    case 8: cpu.msp = value; return;
    case 9: cpu.psp = value; return;
    case 16: cpu.primask = value & 1; break;
    case 17: cpu.basepri = value & ex.priorityMask; break;
    case 18: {
      const v = value & ex.priorityMask;
      if (v && (!cpu.basepri || v < cpu.basepri)) cpu.basepri = v;
      break;
    }
    case 19: if (ex.executionPriority() > -1 || !(value & 1)) cpu.faultmask = value & 1; break;
    case 20: {
      const mask = cpu.fpu ? (cpu.v8 ? 13 : 5) : 1;   // nPRIV, and FPCA with an FPU (and ARMv8-M's SFPA)
      cpu.control = (cpu.control & ~mask) | (value & mask);
      if (!cpu.handler()) { cpu.control = (cpu.control & ~2) | (value & 2); cpu.selectSp(); }
      return;
    }
    default:
      if (!writeSpecial(cpu, sysm, value)) throw undefined32(hw1, hw2);
      return;
  }
  ex.changed();
}
