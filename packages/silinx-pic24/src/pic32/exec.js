// silinx-pic24 - the PIC32MX's instructions (#5506): MIPS32 release 2's integer set as the M4K core has it, by the opcode's
// fields. A branch gives its target to cpu.branch (its delay slot runs first), a branch "likely" not taken skips its slot.

import { Trap, SYS, BP, RI, CPU, OV, TR } from './cpu.js';

const hex = (v) => `0x${(v >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
export const reserved = (op) => new Trap(RI, `${typeof op === 'number' ? hex(op) : op} is no instruction of the PIC32MX's`);

/** The bits an operand takes, for the unit's early end: 8, 16, 24 or 32. */
const width = (v) => { const m = v < 0 ? ~v : v; return m < 0x80 ? 0 : m < 0x8000 ? 1 : m < 0x800000 ? 2 : 3; };
const DIVIDE = [12, 19, 26, 33];   // (the PIC32MX3XX/4XX data sheet's table of latencies)

/** HI and LO's 64 bits plus (or minus) a product, or the product alone (sign 0). */
export function multiply(cpu, a, b, signed, sign = 0) {
  let p = signed ? BigInt(a) * BigInt(b) : BigInt(a >>> 0) * BigInt(b >>> 0);
  cpu.mdu(b >= -0x8000 && b < 0x8000 ? 1 : 2);
  if (sign) { const acc = (BigInt(cpu.hi >>> 0) << 32n) | BigInt(cpu.lo >>> 0); p = sign > 0 ? acc + p : acc - p; }
  cpu.lo = Number(BigInt.asIntN(32, p));
  cpu.hi = Number(BigInt.asIntN(32, p >> 32n));
}

/** LO the quotient, HI the remainder. A division by 0 raises nothing: its result is not defined, said. */
export function divide(cpu, a, b, signed) {
  cpu.mdu(DIVIDE[signed ? width(a) : a < 0 ? 3 : width(a)]);
  if (b === 0) {
    cpu.say('warning', 'a division by zero: the result in HI and LO is not defined', `div-${cpu.pc}`);
    cpu.lo = -1; cpu.hi = a;
    return;
  }
  if (signed) { cpu.lo = (a / b) | 0; cpu.hi = (a % b) | 0; } else {
    const x = a >>> 0, y = b >>> 0;
    cpu.lo = Math.floor(x / y) | 0; cpu.hi = (x % y) | 0;
  }
}

function overflow(cpu, v, what) {
  if (v !== (v | 0)) throw new Trap(OV, `${what}'s result does not fit in 32 bits`);
  return v;
}
const trapIf = (yes) => { if (yes) throw new Trap(TR); };

export function exec(cpu, op) {
  const r = cpu.r, rs = (op >>> 21) & 31, rt = (op >>> 16) & 31, imm = (op << 16) >> 16;
  switch (op >>> 26) {
    case 0x00: special(cpu, op, r, rs, rt, (op >>> 11) & 31, (op >>> 6) & 31); break;
    case 0x01: regimm(cpu, op, r, rs, rt, imm); break;
    case 0x02: cpu.branch(region(cpu, op)); break;                                       // J
    case 0x03: r[31] = cpu.pc + 8; cpu.branch(region(cpu, op)); break;                   // JAL
    case 0x1d: r[31] = cpu.pc + 8; cpu.branch(region(cpu, op), 1); break;                // JALX
    case 0x04: take(cpu, r[rs] === r[rt], imm); break;                                   // BEQ
    case 0x05: take(cpu, r[rs] !== r[rt], imm); break;                                   // BNE
    case 0x06: if (rt) throw reserved(op); take(cpu, r[rs] <= 0, imm); break;            // BLEZ
    case 0x07: if (rt) throw reserved(op); take(cpu, r[rs] > 0, imm); break;             // BGTZ
    case 0x14: likely(cpu, r[rs] === r[rt], imm); break;                                 // BEQL
    case 0x15: likely(cpu, r[rs] !== r[rt], imm); break;                                 // BNEL
    case 0x16: if (rt) throw reserved(op); likely(cpu, r[rs] <= 0, imm); break;          // BLEZL
    case 0x17: if (rt) throw reserved(op); likely(cpu, r[rs] > 0, imm); break;           // BGTZL
    case 0x08: r[rt] = overflow(cpu, r[rs] + imm, 'ADDI'); break;
    case 0x09: r[rt] = r[rs] + imm; break;                                               // ADDIU
    case 0x0a: r[rt] = r[rs] < imm ? 1 : 0; break;                                       // SLTI
    case 0x0b: r[rt] = (r[rs] >>> 0) < (imm >>> 0) ? 1 : 0; break;                       // SLTIU
    case 0x0c: r[rt] = r[rs] & (op & 0xffff); break;                                     // ANDI
    case 0x0d: r[rt] = r[rs] | (op & 0xffff); break;                                     // ORI
    case 0x0e: r[rt] = r[rs] ^ (op & 0xffff); break;                                     // XORI
    case 0x0f: if (rs) throw reserved(op); r[rt] = op << 16; break;                      // LUI
    case 0x10: cop0(cpu, op, r, rs, rt, (op >>> 11) & 31); break;
    case 0x11: case 0x12: case 0x13: case 0x31: case 0x32: case 0x35: case 0x36: case 0x39: case 0x3a: case 0x3d: case 0x3e: {
      // the floating point's and coprocessor 2's, with their loads and stores; 0x13 is COP1X, the floating point's in release 2
      // (LLVM's assembler has it so; that Cause's CE is 1 for it is inferred: Microchip's documents do not say)
      const unit = op >>> 26 === 0x13 ? 1 : (op >>> 26) & 3;
      throw new Trap(CPU, `the PIC32MX has no coprocessor ${unit}${unit === 1 ? ' (floating point)' : ''}: ${hex(op)}`, { unit });
    }
    case 0x1c: special2(cpu, op, r, rs, rt, (op >>> 11) & 31); break;
    case 0x1f: special3(cpu, op, r, rs, rt, (op >>> 11) & 31, (op >>> 6) & 31); break;
    case 0x20: r[rt] = (cpu.load(r[rs] + imm, 1) << 24) >> 24; break;                    // LB
    case 0x21: r[rt] = (cpu.load(r[rs] + imm, 2) << 16) >> 16; break;                    // LH
    case 0x23: r[rt] = cpu.load(r[rs] + imm, 4); break;                                  // LW
    case 0x24: r[rt] = cpu.load(r[rs] + imm, 1); break;                                  // LBU
    case 0x25: r[rt] = cpu.load(r[rs] + imm, 2); break;                                  // LHU
    case 0x22: {                                                                         // LWL: the word's bytes up to the address, at the top
      const a = r[rs] + imm, s = 24 - 8 * (a & 3), w = cpu.load(a & ~3, 4);
      r[rt] = (w << s) | (r[rt] & ((1 << s) - 1));
      break;
    }
    case 0x26: {                                                                         // LWR: those from the address, at the bottom
      const a = r[rs] + imm, s = 8 * (a & 3), w = cpu.load(a & ~3, 4);
      r[rt] = s ? (w >>> s) | (r[rt] & (-1 << (32 - s))) : w;
      break;
    }
    case 0x28: cpu.store(r[rs] + imm, 1, r[rt] & 0xff); break;                           // SB
    case 0x29: cpu.store(r[rs] + imm, 2, r[rt] & 0xffff); break;                         // SH
    case 0x2b: cpu.store(r[rs] + imm, 4, r[rt]); break;                                  // SW
    case 0x2a: for (let a = r[rs] + imm, v = r[rt], n = a & 3, i = 0; i <= n; i++) cpu.store(a - i, 1, (v >>> (24 - 8 * i)) & 0xff); break;       // SWL
    case 0x2e: for (let a = r[rs] + imm, v = r[rt], n = 3 - (a & 3), i = 0; i <= n; i++) cpu.store(a + i, 1, (v >>> (8 * i)) & 0xff); break;      // SWR
    case 0x2f: cpu.needCp0(); break;                                                     // CACHE: the core has none
    case 0x33: break;                                                                    // PREF
    case 0x30: r[rt] = cpu.load(r[rs] + imm, 4); cpu.linked = true; break;               // LL
    case 0x38: {                                                                         // SC
      if (cpu.linked) cpu.store(r[rs] + imm, 4, r[rt]);
      r[rt] = cpu.linked ? 1 : 0;
      cpu.linked = false;
      break;
    }
    default: throw reserved(op);
  }
}

/** J's target: 26 bits of words in the delay slot's 256 MB. */
const region = (cpu, op) => (((cpu.pc + 4) & 0xf0000000) | ((op & 0x3ffffff) << 2)) >>> 0;
const take = (cpu, yes, imm) => cpu.branch(yes ? cpu.pc + 4 + imm * 4 : cpu.pc + 8);
const likely = (cpu, yes, imm) => { if (yes) cpu.branch(cpu.pc + 4 + imm * 4); else cpu.npc = (cpu.pc + 8) >>> 0; };

function special(cpu, op, r, rs, rt, rd, sa) {
  switch (op & 63) {
    case 0x00: if (rs) throw reserved(op); r[rd] = r[rt] << sa; break;                   // SLL (NOP, SSNOP, EHB)
    case 0x02: if (rs > 1) throw reserved(op); r[rd] = rs ? rotr(r[rt], sa) : r[rt] >>> sa; break;           // SRL, ROTR
    case 0x03: if (rs) throw reserved(op); r[rd] = r[rt] >> sa; break;                   // SRA
    case 0x04: if (sa) throw reserved(op); r[rd] = r[rt] << (r[rs] & 31); break;         // SLLV
    case 0x06: if (sa > 1) throw reserved(op); r[rd] = sa ? rotr(r[rt], r[rs] & 31) : r[rt] >>> (r[rs] & 31); break;   // SRLV, ROTRV
    case 0x07: if (sa) throw reserved(op); r[rd] = r[rt] >> (r[rs] & 31); break;         // SRAV
    case 0x08: cpu.jumpTo(r[rs]); break;                                                 // JR
    case 0x09: { const to = r[rs]; r[rd] = cpu.pc + 8; cpu.jumpTo(to); break; }          // JALR
    case 0x0a: if (r[rt] === 0) r[rd] = r[rs]; break;                                    // MOVZ
    case 0x0b: if (r[rt] !== 0) r[rd] = r[rs]; break;                                    // MOVN
    case 0x01: throw new Trap(CPU, `the PIC32MX has no coprocessor 1 (floating point): ${hex(op)}`, { unit: 1 });      // MOVF, MOVT
    case 0x0c: throw new Trap(SYS);
    case 0x0d: throw new Trap(BP);
    case 0x0f: break;                                                                    // SYNC
    case 0x10: cpu.mduWait(); r[rd] = cpu.hi; break;                                     // MFHI
    case 0x11: cpu.mduWait(); cpu.hi = r[rs]; break;                                     // MTHI
    case 0x12: cpu.mduWait(); r[rd] = cpu.lo; break;                                     // MFLO
    case 0x13: cpu.mduWait(); cpu.lo = r[rs]; break;                                     // MTLO
    case 0x18: multiply(cpu, r[rs], r[rt], true); break;
    case 0x19: multiply(cpu, r[rs], r[rt], false); break;
    case 0x1a: divide(cpu, r[rs], r[rt], true); break;
    case 0x1b: divide(cpu, r[rs], r[rt], false); break;
    case 0x20: r[rd] = overflow(cpu, r[rs] + r[rt], 'ADD'); break;
    case 0x21: r[rd] = r[rs] + r[rt]; break;                                             // ADDU
    case 0x22: r[rd] = overflow(cpu, r[rs] - r[rt], 'SUB'); break;
    case 0x23: r[rd] = r[rs] - r[rt]; break;                                             // SUBU
    case 0x24: r[rd] = r[rs] & r[rt]; break;
    case 0x25: r[rd] = r[rs] | r[rt]; break;
    case 0x26: r[rd] = r[rs] ^ r[rt]; break;
    case 0x27: r[rd] = ~(r[rs] | r[rt]); break;                                          // NOR
    case 0x2a: r[rd] = r[rs] < r[rt] ? 1 : 0; break;                                     // SLT
    case 0x2b: r[rd] = (r[rs] >>> 0) < (r[rt] >>> 0) ? 1 : 0; break;                     // SLTU
    case 0x30: trapIf(r[rs] >= r[rt]); break;                                            // TGE
    case 0x31: trapIf((r[rs] >>> 0) >= (r[rt] >>> 0)); break;                            // TGEU
    case 0x32: trapIf(r[rs] < r[rt]); break;                                             // TLT
    case 0x33: trapIf((r[rs] >>> 0) < (r[rt] >>> 0)); break;                             // TLTU
    case 0x34: trapIf(r[rs] === r[rt]); break;                                           // TEQ
    case 0x36: trapIf(r[rs] !== r[rt]); break;                                           // TNE
    default: throw reserved(op);
  }
}
const rotr = (v, n) => (n ? (v >>> n) | (v << (32 - n)) : v);

function regimm(cpu, op, r, rs, rt, imm) {
  const v = r[rs];
  switch (rt) {
    case 0x00: take(cpu, v < 0, imm); break;                                             // BLTZ
    case 0x01: take(cpu, v >= 0, imm); break;                                            // BGEZ
    case 0x02: likely(cpu, v < 0, imm); break;                                           // BLTZL
    case 0x03: likely(cpu, v >= 0, imm); break;                                          // BGEZL
    case 0x10: r[31] = cpu.pc + 8; take(cpu, v < 0, imm); break;                         // BLTZAL
    case 0x11: r[31] = cpu.pc + 8; take(cpu, v >= 0, imm); break;                        // BGEZAL (BAL)
    case 0x12: r[31] = cpu.pc + 8; likely(cpu, v < 0, imm); break;                       // BLTZALL
    case 0x13: r[31] = cpu.pc + 8; likely(cpu, v >= 0, imm); break;                      // BGEZALL
    case 0x08: trapIf(v >= imm); break;                                                  // TGEI
    case 0x09: trapIf((v >>> 0) >= (imm >>> 0)); break;                                  // TGEIU
    case 0x0a: trapIf(v < imm); break;                                                   // TLTI
    case 0x0b: trapIf((v >>> 0) < (imm >>> 0)); break;                                   // TLTIU
    case 0x0c: trapIf(v === imm); break;                                                 // TEQI
    case 0x0e: trapIf(v !== imm); break;                                                 // TNEI
    case 0x1f: break;                                                                    // SYNCI: no caches
    default: throw reserved(op);
  }
}

function cop0(cpu, op, r, rs, rt, rd) {
  cpu.needCp0();
  const c = cpu.cp0;
  switch (rs) {
    case 0x00: r[rt] = c.read(rd, op & 7); return;                                       // MFC0
    case 0x04: c.write(rd, op & 7, r[rt]); return;                                       // MTC0
    case 0x0a: r[rd] = cpu.sets[c.pss][rt]; return;                                      // RDPGPR
    case 0x0e: if (rd) cpu.sets[c.pss][rd] = r[rt]; return;                              // WRPGPR
    case 0x0b:                                                                           // DI, EI: the old Status, then its IE
      if (rd !== 12 || (op & 0x7df)) throw reserved(op);
      r[rt] = c.status;
      c.status = op & 0x20 ? c.status | 1 : c.status & ~1;
      return;
    default:
  }
  if (rs < 0x10) throw reserved(op);
  switch (op & 63) {
    case 0x18: cpu.exceptionReturn(); return;                                            // ERET
    case 0x1f: cpu.debugReturn(); return;                                                // DERET
    case 0x20: cpu.sleeping = true; cpu.onWait?.(true); return;                          // WAIT
    default: throw reserved(op);                                                         // (the TLB's too: the core has none)
  }
}

function special2(cpu, op, r, rs, rt, rd) {
  switch (op & 63) {
    case 0x00: multiply(cpu, r[rs], r[rt], true, 1); break;                              // MADD
    case 0x01: multiply(cpu, r[rs], r[rt], false, 1); break;                             // MADDU
    case 0x04: multiply(cpu, r[rs], r[rt], true, -1); break;                             // MSUB
    case 0x05: multiply(cpu, r[rs], r[rt], false, -1); break;                            // MSUBU
    case 0x02: {                                                                         // MUL: HI and LO, not defined after it, are left
      const b = r[rt];
      cpu.mdu(b >= -0x8000 && b < 0x8000 ? 1 : 2);
      cpu.cyc += b >= -0x8000 && b < 0x8000 ? 1 : 2;
      r[rd] = Math.imul(r[rs], b);
      break;
    }
    case 0x20: r[rd] = Math.clz32(r[rs]); break;                                         // CLZ
    case 0x21: r[rd] = Math.clz32(~r[rs]); break;                                        // CLO
    case 0x3f: cpu.breakpoint(); break;                                                  // SDBBP
    default: throw reserved(op);
  }
}

function special3(cpu, op, r, rs, rt, rd, sa) {
  switch (op & 63) {
    case 0x00: {                                                                         // EXT: rd's field the size less 1, sa's the position
      if (sa + rd > 31) throw reserved(op);
      r[rt] = (r[rs] >>> sa) & mask(rd + 1);
      break;
    }
    case 0x04: {                                                                         // INS: rd's field the last bit's position
      if (rd < sa) throw reserved(op);
      const m = mask(rd - sa + 1);
      r[rt] = (r[rt] & ~(m << sa)) | ((r[rs] & m) << sa);
      break;
    }
    case 0x20: {
      const v = r[rt];
      if (sa === 0x02) r[rd] = ((v & 0xff00ff) << 8) | ((v >>> 8) & 0xff00ff);           // WSBH
      else if (sa === 0x10) r[rd] = (v << 24) >> 24;                                     // SEB
      else if (sa === 0x18) r[rd] = (v << 16) >> 16;                                     // SEH
      else throw reserved(op);
      break;
    }
    case 0x3b: {                                                                         // RDHWR
      if (rd > 3 || !(cpu.kernel || cpu.cp0.status & 0x10000000 || (cpu.cp0.hwrena >> rd) & 1)) throw reserved(op);
      r[rt] = [0, 0, cpu.cp0.count | 0, 2][rd];   // the CPU's number, SYNCI's step (no caches), Count, its cycles
      break;
    }
    default: throw reserved(op);
  }
}
const mask = (n) => (n === 32 ? -1 : (1 << n) - 1);
