// silinx-cortexa - the 16-bit Thumb instructions (#4690; DDI 0406C A6.2). `it` is ITSTATE as the instruction found it, 0 out
// of an IT block: there a data instruction sets the flags, in one it does not. R15 is the instruction's address and 4.
import { ror, shiftImm, shiftReg, out } from './alu.js';
import { changeState, dataProcessing, hint, multiply } from './exec.js';
import { multiple, transfer } from './mem.js';
import { Fault, FS_DEBUG, undefinedInstruction, unpredictable, unsupported } from './stops.js';

// the A32 operations' numbers (exec.js dataProcessing)
const AND = 0, EOR = 1, SUB = 2, RSB = 3, ADD = 4, ADC = 5, SBC = 6, TST = 8, CMP = 10, CMN = 11, ORR = 12, MOV = 13, BIC = 14, MVN = 15;
const AL = 0xe0000000, S = 1 << 20;

/** The word of the A32 data-processing instruction of `op`, its flags set when `s`. */
export const dp = (op, s, rd, rn) => (op << 21) | (s ? S : 0) | (rn << 16) | (rd << 12);

export const lastInIt = (it, what) => { if (it && (it & 15) !== 8) throw unpredictable(`${what} not the last of its IT block`); };
export const notInIt = (it, what) => { if (it) throw unpredictable(`${what} in an IT block`); };

export function thumb16(cpu, w, it) {
  const r = cpu.r, sets = !it, lo = w & 7, mid = (w >>> 3) & 7, high = (w >>> 8) & 7, imm8 = w & 255;
  switch (w >>> 11) {
    case 0: case 1: case 2: {                            // LSL, LSR, ASR of an immediate; MOVS of a register
      const imm5 = (w >>> 6) & 31, type = (w >>> 11) & 3;
      if (!type && !imm5) notInIt(it, 'MOVS of a register');
      dataProcessing(cpu, dp(MOV, sets, lo, 0), shiftImm(r[mid], type, imm5, cpu.psr.c));
      return;
    }
    case 3: {                                            // ADD, SUB of a register or of 3 bits
      const x = (w >>> 6) & 7;
      dataProcessing(cpu, dp(w & 0x200 ? SUB : ADD, sets, lo, mid), w & 0x400 ? x : r[x]);
      return;
    }
    case 4: out.c = cpu.psr.c; dataProcessing(cpu, dp(MOV, sets, high, 0), imm8); return;
    case 5: dataProcessing(cpu, dp(CMP, true, 0, high), imm8); return;
    case 6: dataProcessing(cpu, dp(ADD, sets, high, high), imm8); return;
    case 7: dataProcessing(cpu, dp(SUB, sets, high, high), imm8); return;
    case 8: if (w & 0x400) highRegisters(cpu, w, it); else registers(cpu, w, sets); return;
    case 9: transfer(cpu, true, 4, false, high, (r[15] & ~3) + 4 * imm8); return;
    case 10: case 11: registerOffset(cpu, w); return;
    case 12: case 13: transfer(cpu, w & 0x800, 4, false, lo, r[mid] + 4 * ((w >>> 6) & 31)); return;
    case 14: case 15: transfer(cpu, w & 0x800, 1, false, lo, r[mid] + ((w >>> 6) & 31)); return;
    case 16: case 17: transfer(cpu, w & 0x800, 2, false, lo, r[mid] + 2 * ((w >>> 6) & 31)); return;
    case 18: case 19: transfer(cpu, w & 0x800, 4, false, high, r[13] + 4 * imm8); return;
    case 20: r[high] = (r[15] & ~3) + 4 * imm8; return;  // ADR
    case 21: r[high] = r[13] + 4 * imm8; return;
    case 22: case 23: miscellaneous(cpu, w, it); return;
    case 24: multiple(cpu, AL | 0x08a00000 | (high << 16) | imm8); return;
    case 25: multiple(cpu, AL | 0x08900000 | ((imm8 >>> high) & 1 ? 0 : 1 << 21) | (high << 16) | imm8); return;   // (the base in the list: loaded)
    case 26: case 27: conditional(cpu, w, it); return;
    default:                                             // B
      lastInIt(it, 'a branch');
      cpu.next = (r[15] + ((w << 21) >> 20)) >>> 0;
  }
}

// the data processing of two low registers (A6.2.2): each its A32 operation
function registers(cpu, w, sets) {
  const { r, psr } = cpu, d = w & 7, m = (w >>> 3) & 7, b = r[m];
  out.c = psr.c;
  switch ((w >>> 6) & 15) {
    case 0: dataProcessing(cpu, dp(AND, sets, d, d), b); return;
    case 1: dataProcessing(cpu, dp(EOR, sets, d, d), b); return;
    case 2: dataProcessing(cpu, dp(MOV, sets, d, 0), shiftReg(r[d], 0, b & 255, psr.c)); return;
    case 3: dataProcessing(cpu, dp(MOV, sets, d, 0), shiftReg(r[d], 1, b & 255, psr.c)); return;
    case 4: dataProcessing(cpu, dp(MOV, sets, d, 0), shiftReg(r[d], 2, b & 255, psr.c)); return;
    case 5: dataProcessing(cpu, dp(ADC, sets, d, d), b); return;
    case 6: dataProcessing(cpu, dp(SBC, sets, d, d), b); return;
    case 7: dataProcessing(cpu, dp(MOV, sets, d, 0), shiftReg(r[d], 3, b & 255, psr.c)); return;
    case 8: dataProcessing(cpu, dp(TST, true, 0, d), b); return;
    case 9: dataProcessing(cpu, dp(RSB, sets, d, m), 0); return;
    case 10: dataProcessing(cpu, dp(CMP, true, 0, d), b); return;
    case 11: dataProcessing(cpu, dp(CMN, true, 0, d), b); return;
    case 12: dataProcessing(cpu, dp(ORR, sets, d, d), b); return;
    case 13: multiply(cpu, (sets ? S : 0) | (d << 16) | (d << 8) | m); return;
    case 14: dataProcessing(cpu, dp(BIC, sets, d, d), b); return;
    default: dataProcessing(cpu, dp(MVN, sets, d, 0), b);
  }
}

// ADD, CMP and MOV of any register, BX and BLX (A6.2.3)
function highRegisters(cpu, w, it) {
  const r = cpu.r, m = (w >>> 3) & 15, d = ((w >>> 4) & 8) | (w & 7), op = (w >>> 8) & 3;
  if (op === 1) {
    if (d < 8 && m < 8) throw unpredictable('CMP of two low registers in the high ones\' form');
    if (d === 15 || m === 15) throw unpredictable('the PC compared');
    dataProcessing(cpu, dp(CMP, true, 0, d), r[m]);
    return;
  }
  if (op === 3) {
    if (w & 7) throw unpredictable('BX\'s bits 2 to 0 not 0');
    lastInIt(it, 'a branch');
    const to = r[m], link = w & 0x80;
    if (link && m === 15) throw unpredictable('BLX of the PC');
    cpu.checkTarget(to);
    if (link) r[14] = cpu.next | 1;
    cpu.branchTo(to);
    return;
  }
  if (op === 0 && d === 15 && m === 15) throw unpredictable('the PC added to the PC');
  const v = op ? r[m] : r[d] + r[m];
  if (d !== 15) { r[d] = v; return; }
  lastInIt(it, 'a branch');
  cpu.next = (v & ~1) >>> 0;                             // (BranchWritePC: the state stays)
}

// the loads and stores at a register plus a register (A6.2.4): [load, size, signed]
const FORMS = [[false, 4, false], [false, 2, false], [false, 1, false], [true, 1, true], [true, 4, false], [true, 2, false], [true, 1, false], [true, 2, true]];
function registerOffset(cpu, w) {
  const r = cpu.r, [load, size, signed] = FORMS[(w >>> 9) & 7];
  transfer(cpu, load, size, signed, w & 7, r[(w >>> 3) & 7] + r[(w >>> 6) & 7]);
}

// the conditional branches, SVC and the permanently undefined (A6.2.6)
function conditional(cpu, w, it) {
  const cond = (w >>> 8) & 15;
  if (cond === 15) throw new Fault('svc', `SVC #${w & 255}`, { wrong: false });
  if (cond === 14) throw undefinedInstruction('UDF');
  notInIt(it, 'a conditional branch');
  if (cpu.holds(cond)) cpu.next = (cpu.r[15] + ((w << 24) >> 23)) >>> 0;
}

// the miscellaneous 16-bit instructions (A6.2.5)
function miscellaneous(cpu, w, it) {
  const r = cpu.r, d = w & 7, v = r[(w >>> 3) & 7];
  if ((w & 0x0500) === 0x0100) {                         // CBZ, CBNZ
    notInIt(it, 'CBZ or CBNZ');
    if ((r[d] === 0) === !(w & 0x800)) cpu.next = (r[15] + ((w >>> 3) & 0x40 | (w >>> 2) & 0x3e)) >>> 0;
    return;
  }
  switch ((w >>> 8) & 15) {
    case 0: r[13] += w & 0x80 ? -4 * (w & 127) : 4 * (w & 127); return;
    case 2:                                              // SXTH, SXTB, UXTH, UXTB
      switch ((w >>> 6) & 3) {
        case 0: r[d] = (v << 16) >> 16; return;
        case 1: r[d] = (v << 24) >> 24; return;
        case 2: r[d] = v & 0xffff; return;
        default: r[d] = v & 0xff; return;
      }
    case 4: case 5: multiple(cpu, AL | 0x092d0000 | ((w & 0x100) << 6) | (w & 255)); return;   // PUSH: STMDB SP!, bit 8 the LR
    case 6:
      if ((w & 0xe0) === 0x40) {
        notInIt(it, 'SETEND');
        if ((w & 0x17) !== 0x10) throw unpredictable('SETEND\'s fields');
        if (w & 8) throw unsupported('SETEND BE (big-endian data)');
        return;
      }
      if ((w & 0xe0) === 0x60) {
        notInIt(it, 'CPS');
        if (w & 8) throw unpredictable('CPS\'s fields');
        changeState(cpu, (w & 16 ? 0x000c0000 : 0x00080000) | ((w & 7) << 6));
        return;
      }
      break;
    case 10: {
      const x = (w >>> 6) & 3, swapped = ((v & 0x00ff00ff) << 8) | ((v >>> 8) & 0x00ff00ff);
      if (x === 2) break;
      r[d] = x === 0 ? ror(swapped >>> 0, 16) : x === 1 ? swapped : (swapped << 16) >> 16;     // REV, REV16, REVSH
      return;
    }
    case 12: case 13:                                    // POP: LDMIA SP!, bit 8 the PC
      if (w & 0x100) lastInIt(it, 'a branch');
      multiple(cpu, AL | 0x08bd0000 | ((w & 0x100) << 7) | (w & 255));
      return;
    case 14:
      if (cpu.debug) { cpu.halt('breakpoint'); return; }
      throw new Fault('prefetch', `BKPT #${w & 255} with no debugger`, { status: FS_DEBUG, address: cpu.pc });
    case 15: {
      const cond = (w >>> 4) & 15, mask = w & 15;
      if (!mask) { hint(cpu, cond); return; }
      if (cond === 15 || (cond === 14 && mask & (mask - 1))) throw unpredictable('IT\'s condition');
      notInIt(it, 'an IT');
      cpu.psr.it = w & 255;
      return;
    }
    default:
  }
  throw undefinedInstruction('no 16-bit miscellaneous instruction');
}
