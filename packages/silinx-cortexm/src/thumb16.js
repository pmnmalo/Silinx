// silinx-cortexm - the 16-bit Thumb instructions (#6647), as the ARMv7-M Architecture Reference Manual (DDI 0403E,
// A5.2) groups them: shift (immediate), add, subtract, move and compare; data processing; special data and branch and
// exchange; the loads and stores; ADR and ADD SP; the miscellaneous ones (CPS, CBZ, the extends, PUSH, POP, REV, BKPT,
// IT and the hints); LDM and STM; the conditional branch, UDF and SVC; the branch. exec16(cpu, hw) runs one and returns
// its cycles (the Cortex-M3/M4 TRM's: a load 2, a taken branch 1 + P, P the pipeline's refill, cpu.refill).
import { out, addWithCarry, shiftC, conditionHolds, signExtend, LSL, LSR, ASR, ROR } from './alu.js';
import { Fault, UNDEFINSTR } from './faults.js';
import { branchNs } from './v8m.js';

const undefined16 = (hw) => new Fault('usage', UNDEFINSTR, `undefined instruction 0x${hw.toString(16).toUpperCase().padStart(4, '0')}`);

/** Runs the 16-bit instruction `hw`; its cycles. */
export function exec16(cpu, hw) {
  switch (hw >>> 12) {
    case 0: case 1: return shiftAddSub(cpu, hw);
    case 2: case 3: return immediate8(cpu, hw);
    case 4:
      if ((hw & 0x0c00) === 0) return dataProcessing(cpu, hw);
      if ((hw & 0x0c00) === 0x0400) return special(cpu, hw);
      return loadLiteral(cpu, hw);
    case 5: return loadStoreRegister(cpu, hw);
    case 6: case 7: case 8: case 9: return loadStoreImmediate(cpu, hw);
    case 10: {   // ADR, ADD Rd, SP, #imm
      const rd = (hw >>> 8) & 7, imm = (hw & 0xff) << 2;
      cpu.r[rd] = (hw & 0x0800) ? cpu.r[13] + imm : ((cpu.pc + 4) & ~3) + imm;
      return 1;
    }
    case 11: return miscellaneous(cpu, hw);
    case 12: return loadStoreMultiple(cpu, hw);
    case 13: return conditionalBranch(cpu, hw);
    default: {   // 0b11100: B
      cpu.branch(cpu.pc + 4 + (signExtend(hw & 0x7ff, 11) << 1));
      return 1 + cpu.refill;
    }
  }
}

// LSL, LSR, ASR (immediate), ADD and SUB (register and 3-bit immediate)
function shiftAddSub(cpu, hw) {
  const r = cpu.r, rd = hw & 7, rm = (hw >>> 3) & 7, s = !cpu.inIt();
  const op = (hw >>> 11) & 3;
  if (op < 3) {
    const imm5 = (hw >>> 6) & 31;
    const type = [LSL, LSR, ASR][op];
    const amount = op && !imm5 ? 32 : imm5;
    const v = shiftC(r[rm], type, amount, cpu.c);
    r[rd] = v;
    // (LSLS #0 is MOVS Rd, Rm: C as it was; the flags are set out of an IT block only)
    if (s) cpu.nzc(v, out.c);
    return 1;
  }
  const rn = (hw >>> 3) & 7;
  const operand = (hw & 0x0400) ? (hw >>> 6) & 7 : r[(hw >>> 6) & 7];
  const sub = hw & 0x0200;
  const v = sub ? addWithCarry(r[rn], ~operand >>> 0, 1) : addWithCarry(r[rn], operand, 0);
  r[rd] = v;
  if (s) cpu.nzcv(v, out.c, out.v);
  return 1;
}

// MOV, CMP, ADD, SUB (8-bit immediate)
function immediate8(cpu, hw) {
  const r = cpu.r, rd = (hw >>> 8) & 7, imm = hw & 0xff, s = !cpu.inIt();
  switch ((hw >>> 11) & 3) {
    case 0: r[rd] = imm; if (s) cpu.nz(imm); break;
    case 1: { const v = addWithCarry(r[rd], ~imm >>> 0, 1); cpu.nzcv(v, out.c, out.v); break; }
    case 2: { const v = addWithCarry(r[rd], imm, 0); r[rd] = v; if (s) cpu.nzcv(v, out.c, out.v); break; }
    default: { const v = addWithCarry(r[rd], ~imm >>> 0, 1); r[rd] = v; if (s) cpu.nzcv(v, out.c, out.v); }
  }
  return 1;
}

// AND, EOR, LSL, LSR, ASR, ADC, SBC, ROR, TST, RSB, CMP, CMN, ORR, MUL, BIC, MVN (register)
function dataProcessing(cpu, hw) {
  const r = cpu.r, rdn = hw & 7, rm = (hw >>> 3) & 7, s = !cpu.inIt();
  const a = r[rdn], b = r[rm];
  let v;
  switch ((hw >>> 6) & 15) {
    case 0: v = (a & b) >>> 0; r[rdn] = v; if (s) cpu.nz(v); return 1;
    case 1: v = (a ^ b) >>> 0; r[rdn] = v; if (s) cpu.nz(v); return 1;
    case 2: case 3: case 4: case 7: {
      const type = { 2: LSL, 3: LSR, 4: ASR, 7: ROR }[(hw >>> 6) & 15];
      v = shiftC(a, type, b & 0xff, cpu.c);
      r[rdn] = v;
      if (s) cpu.nzc(v, out.c);
      return 1;
    }
    case 5: v = addWithCarry(a, b, cpu.c); r[rdn] = v; if (s) cpu.nzcv(v, out.c, out.v); return 1;
    case 6: v = addWithCarry(a, ~b >>> 0, cpu.c); r[rdn] = v; if (s) cpu.nzcv(v, out.c, out.v); return 1;
    case 8: cpu.nz((a & b) >>> 0); return 1;
    case 9: v = addWithCarry(~b >>> 0, 0, 1); r[rdn] = v; if (s) cpu.nzcv(v, out.c, out.v); return 1;   // RSB Rd, Rn, #0
    case 10: v = addWithCarry(a, ~b >>> 0, 1); cpu.nzcv(v, out.c, out.v); return 1;
    case 11: v = addWithCarry(a, b, 0); cpu.nzcv(v, out.c, out.v); return 1;
    case 12: v = (a | b) >>> 0; r[rdn] = v; if (s) cpu.nz(v); return 1;
    case 13: v = Math.imul(a, b) >>> 0; r[rdn] = v; if (s) cpu.nz(v); return 1;
    case 14: v = (a & ~b) >>> 0; r[rdn] = v; if (s) cpu.nz(v); return 1;
    default: v = ~b >>> 0; r[rdn] = v; if (s) cpu.nz(v); return 1;
  }
}

// ADD, CMP, MOV (high registers), BX, BLX (register); ARMv8-M's BXNS, BLXNS
function special(cpu, hw) {
  const rm = (hw >>> 3) & 15, rdn = ((hw >>> 4) & 8) | (hw & 7);
  switch ((hw >>> 8) & 3) {
    case 0: {
      const v = (cpu.reg(rdn) + cpu.reg(rm)) >>> 0;
      if (rdn === 15) { cpu.branch(v); return 1 + cpu.refill; }
      cpu.write(rdn, v);
      return 1;
    }
    case 1: {
      const v = addWithCarry(cpu.reg(rdn), ~cpu.reg(rm) >>> 0, 1);
      cpu.nzcv(v, out.c, out.v);
      return 1;
    }
    case 2: {
      const v = cpu.reg(rm);
      if (rdn === 15) { cpu.branch(v); return 1 + cpu.refill; }
      cpu.write(rdn, v);
      return 1;
    }
    default: {
      if (cpu.v8 && (hw & 7) === 4 && rm !== 15 && !((hw & 0x80) && rm === 13)) return branchNs(cpu, hw);
      if (hw & 7) throw undefined16(hw);
      const target = cpu.reg(rm);
      if (hw & 0x80) {   // BLX
        if (rm === 15) throw undefined16(hw);
        cpu.r[14] = (cpu.pc + 2) | 1;
      }
      cpu.bxWrite(target);
      return 1 + cpu.refill;
    }
  }
}

// LDR (literal)
function loadLiteral(cpu, hw) {
  cpu.r[(hw >>> 8) & 7] = cpu.load(((cpu.pc + 4) & ~3) + ((hw & 0xff) << 2), 4);
  return 2;
}

// STR, STRH, STRB, LDRSB, LDR, LDRH, LDRB, LDRSH (register)
function loadStoreRegister(cpu, hw) {
  const r = cpu.r, rt = hw & 7, address = (r[(hw >>> 3) & 7] + r[(hw >>> 6) & 7]) >>> 0;
  switch ((hw >>> 9) & 7) {
    case 0: cpu.store(address, 4, r[rt]); break;
    case 1: cpu.store(address, 2, r[rt]); break;
    case 2: cpu.store(address, 1, r[rt]); break;
    case 3: r[rt] = signExtend(cpu.load(address, 1), 8); break;
    case 4: r[rt] = cpu.load(address, 4); break;
    case 5: r[rt] = cpu.load(address, 2); break;
    case 6: r[rt] = cpu.load(address, 1); break;
    default: r[rt] = signExtend(cpu.load(address, 2), 16);
  }
  return 2;
}

// STR, LDR, STRB, LDRB, STRH, LDRH (immediate), STR and LDR (SP-relative)
function loadStoreImmediate(cpu, hw) {
  const r = cpu.r, load = hw & 0x0800;
  let rt, address, size;
  if ((hw >>> 12) === 9) {
    rt = (hw >>> 8) & 7;
    address = r[13] + ((hw & 0xff) << 2);
    size = 4;
  } else {
    rt = hw & 7;
    size = (hw >>> 12) === 6 ? 4 : (hw >>> 12) === 7 ? 1 : 2;
    address = r[(hw >>> 3) & 7] + ((hw >>> 6) & 31) * size;
  }
  if (load) r[rt] = cpu.load(address >>> 0, size);
  else cpu.store(address >>> 0, size, r[rt]);
  return 2;
}

// CPS, ADD and SUB SP, CBZ and CBNZ, SXTH, SXTB, UXTH, UXTB, PUSH, POP, REV, REV16, REVSH, BKPT, IT and the hints
function miscellaneous(cpu, hw) {
  const r = cpu.r, op = (hw >>> 5) & 0x7f;
  if ((op & 0x7c) === 0x00) { cpu.write(13, r[13] + ((hw & 0x7f) << 2)); return 1; }
  if ((op & 0x7c) === 0x04) { cpu.write(13, r[13] - ((hw & 0x7f) << 2)); return 1; }
  if ((hw & 0x0500) === 0x0100) {   // CBZ, CBNZ
    if (cpu.inIt()) throw undefined16(hw);
    const zero = r[hw & 7] === 0;
    if (zero !== !!(hw & 0x0800)) {
      cpu.branch(cpu.pc + 4 + ((((hw >>> 9) & 1) << 6) | (((hw >>> 3) & 31) << 1)));
      return 1 + cpu.refill;
    }
    return 1;
  }
  if ((op & 0x78) === 0x10) {   // SXTH, SXTB, UXTH, UXTB
    const v = r[(hw >>> 3) & 7];
    const rd = hw & 7;
    switch ((hw >>> 6) & 3) {
      case 0: r[rd] = signExtend(v, 16); break;
      case 1: r[rd] = signExtend(v, 8); break;
      case 2: r[rd] = v & 0xffff; break;
      default: r[rd] = v & 0xff;
    }
    return 1;
  }
  if ((op & 0x70) === 0x20) {   // PUSH
    const list = (hw & 0xff) | ((hw & 0x0100) << 6);
    if (!list) throw undefined16(hw);
    return cpu.push(list);
  }
  if ((op & 0x70) === 0x60) {   // POP
    const list = (hw & 0xff) | ((hw & 0x0100) << 7);
    if (!list) throw undefined16(hw);
    return cpu.pop(list);
  }
  if (op === 0x33) {   // CPS
    if ((hw & 0x0c) || !(hw & 3)) throw undefined16(hw);
    if (cpu.privileged()) {
      const disable = (hw >>> 4) & 1;
      if (hw & 2) cpu.primask = disable;
      if ((hw & 1) && (!disable || cpu.executionPriority() > -1)) cpu.faultmask = disable;
      cpu.exceptions.changed();
    }
    return 1;
  }
  if ((op & 0x78) === 0x50) {   // REV, REV16, REVSH
    const v = r[(hw >>> 3) & 7], rd = hw & 7;
    switch ((hw >>> 6) & 3) {
      case 0: r[rd] = ((v >>> 24) | ((v >>> 8) & 0xff00) | ((v & 0xff00) << 8) | (v << 24)) >>> 0; break;
      case 1: r[rd] = (((v >>> 8) & 0x00ff00ff) | ((v & 0x00ff00ff) << 8)) >>> 0; break;
      case 3: r[rd] = signExtend(((v & 0xff) << 8) | ((v >>> 8) & 0xff), 16); break;
      default: throw undefined16(hw);
    }
    return 1;
  }
  if ((op & 0x78) === 0x70) return cpu.bkpt(hw & 0xff);
  if ((op & 0x78) === 0x78) {   // IT and the hints
    const mask = hw & 15, first = (hw >>> 4) & 15;
    if (mask) {
      if (first === 15 || (first === 14 && (mask & (mask - 1)))) throw undefined16(hw);
      if (cpu.inIt()) throw undefined16(hw);
      cpu.it = hw & 0xff;
      cpu.itStarted = true;
      return 1;
    }
    return cpu.hint(first);
  }
  throw undefined16(hw);
}

// STM (STMIA) and LDM (LDMIA)
function loadStoreMultiple(cpu, hw) {
  const rn = (hw >>> 8) & 7, list = hw & 0xff;
  if (!list) throw undefined16(hw);
  if (hw & 0x0800) return cpu.loadMultiple(rn, list, !(list & (1 << rn)), false);
  return cpu.storeMultiple(rn, list, true, false);
}

// B (conditional), UDF, SVC
function conditionalBranch(cpu, hw) {
  const cond = (hw >>> 8) & 15;
  if (cond === 15) return cpu.svc(hw & 0xff);
  if (cond === 14) throw undefined16(hw);
  if (cpu.inIt()) throw undefined16(hw);
  if (!conditionHolds(cond, cpu.n, cpu.z, cpu.c, cpu.v)) return 1;
  cpu.branch(cpu.pc + 4 + (signExtend(hw & 0xff, 8) << 1));
  return 1 + cpu.refill;
}
