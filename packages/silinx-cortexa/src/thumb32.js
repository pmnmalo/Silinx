// silinx-cortexa - the 32-bit Thumb instructions but the loads and stores (#4690; DDI 0406C A6.3): the data processing with a
// modified immediate, a plain one or a shifted register, the shifts by a register, the media instructions and the
// multiplies, the branches and the control ones. `w` has the first halfword at the top, `it` is ITSTATE as the instruction
// found it. What the encoding alone decides is checked here, R13's and R15's uses above all (UNPREDICTABLE where the A32
// instruction may take the SP); the operation is the ARM state's, given the word of its A32 instruction.
import { out, ror, shiftImm, shiftReg } from './alu.js';
import { coprocessor, coprocessorTwo } from './cp15.js';
import { changeState, dataProcessing, hint, multiply, writeStatus } from './exec.js';
import { halfMultiply, media, saturating } from './media.js';
import { undefinedInstruction, unpredictable, unsupported } from './stops.js';
import { dp, lastInIt, notInIt } from './thumb16.js';
import { dualOrExclusive, loadStore, loadStoreMultiple } from './thumb32-mem.js';

/** Registers that may be neither the SP nor the PC. */
export const plain = (...rs) => { for (const k of rs) if (k === 13 || k === 15) throw unpredictable('the SP or the PC as a register of it'); };

export function thumb32(cpu, w, it) {
  const op2 = (w >>> 20) & 0x7f;
  switch ((w >>> 27) & 3) {
    case 1:
      if (op2 & 0x40) coprocessors(cpu, w);
      else if (op2 & 0x20) shiftedRegister(cpu, w);
      else if (op2 & 4) dualOrExclusive(cpu, w, it);
      else loadStoreMultiple(cpu, w, it);
      return;
    case 2:
      if (w & 0x8000) branchOrControl(cpu, w, it);
      else if (w & 0x02000000) plainImmediate(cpu, w);
      else modifiedImmediate(cpu, w);
      return;
    default:
      if (op2 & 0x40) coprocessors(cpu, w);
      else if (!(op2 & 0x20)) {
        if ((op2 & 0x11) === 0x10) throw unsupported('an Advanced SIMD (NEON) instruction');
        loadStore(cpu, w, it);
      } else if (op2 & 0x10) multiplies(cpu, w);
      else registerForms(cpu, w);
  }
}

function coprocessors(cpu, w) {
  if ((w & 0x03000000) === 0x03000000) throw unsupported('an Advanced SIMD (NEON) instruction');
  if (w & 0x10000000) coprocessorTwo(cpu, w); else coprocessor(cpu, w);
}

// the data processing's operations by bits 24:21, as A32's (exec.js): AND, BIC, ORR, ORN, EOR, ADD, ADC, SBC, SUB, RSB
const OPS = [0, 14, 12, 12, 1, null, null, null, 4, null, 5, 6, null, 2, 3, null];
// their forms with no result (the PC as Rd, S set): TST, TEQ, CMN, CMP
const TESTS = { 0: 8, 4: 9, 8: 11, 13: 10 };

/** The operation of bits 24:21 on Rn and `b`, the carry of its shift in out.c; `few`: a shift ADD and SUB may give the SP. */
function operate(cpu, w, b, few) {
  const op = (w >>> 21) & 15, s = w & (1 << 20), rn = (w >>> 16) & 15, rd = (w >>> 8) & 15;
  if (OPS[op] === null) throw undefinedInstruction('no 32-bit data-processing instruction');
  if (rd === 15 && s && TESTS[op] !== undefined) {
    if (rn === 15 || (rn === 13 && op < 8)) plain(rn);   // (CMP and CMN of the SP are allowed)
    dataProcessing(cpu, dp(TESTS[op], true, 0, rn), b);
    return;
  }
  if (op === 3) b = ~b >>> 0;                            // ORN, MVN
  if (rn === 15 && (op === 2 || op === 3)) {             // MOV, MVN
    plain(rd);
    dataProcessing(cpu, dp(13, s, rd, 0), b);
    return;
  }
  // (ADD and SUB of the SP: to the SP too, with a shift of 3 at most)
  if (rn === 13 && (op === 8 || op === 13)) { if (rd === 15 || (rd === 13 && !few)) plain(rd); } else plain(rd, rn);
  dataProcessing(cpu, dp(OPS[op], s, rd, rn), b);
}

function shiftedRegister(cpu, w) {
  const r = cpu.r, op = (w >>> 21) & 15, rm = w & 15, type = (w >>> 4) & 3, imm5 = ((w >>> 10) & 28) | ((w >>> 6) & 3);
  if (w & 0x8000) throw unpredictable('bit 15 not 0');
  if (op === 6) {                                        // PKHBT, PKHTB
    if (w & (1 << 20) || w & 16) throw undefinedInstruction('no packing instruction');
    plain((w >>> 8) & 15, (w >>> 16) & 15, rm);
    media(cpu, 0x06800010 | (w & 0x000f000f) | ((w & 0xf00) << 4) | (imm5 << 7) | ((w & 32) << 1));
    return;
  }
  const rn = (w >>> 16) & 15, rd = (w >>> 8) & 15;
  // (MOV.W of a register alone may have the SP on one side)
  if (op === 2 && rn === 15 && !(w & (1 << 20)) && !type && !imm5) {
    if (rd === 15 || rm === 15 || (rd === 13 && rm === 13)) throw unpredictable('the SP or the PC as a register of it');
    r[rd] = r[rm];
    return;
  }
  plain(rm);
  operate(cpu, w, shiftImm(r[rm], type, imm5, cpu.psr.c), !type && imm5 < 4);
}

function modifiedImmediate(cpu, w) { operate(cpu, w, expandImm(w, cpu.psr.c), true); }

/** ThumbExpandImm_C (A6.3.2): i:imm3:imm8 as 32 bits, its carry in out.c. */
function expandImm(w, carry) {
  const b = w & 255, top = ((w >>> 23) & 8) | ((w >>> 12) & 7);
  out.c = carry;
  if (top < 4) {
    if (top && !b) throw unpredictable('an immediate that repeats 0');
    return top === 0 ? b : top === 1 ? b * 0x00010001 : top === 2 ? b * 0x01000100 : b * 0x01010101;
  }
  const v = ror(128 | (b & 127), (top << 1) | (b >>> 7));
  out.c = v >>> 31;
  return v;
}

function plainImmediate(cpu, w) {
  const r = cpu.r, op = (w >>> 20) & 31, rn = (w >>> 16) & 15, rd = (w >>> 8) & 15;
  const imm12 = ((w >>> 15) & 0x800) | ((w >>> 4) & 0x700) | (w & 255), imm5 = ((w >>> 10) & 28) | ((w >>> 6) & 3), last = w & 31;
  if (op >= 16 && !(op & 1) && op < 30 && w & (1 << 26)) throw unpredictable('bit 26 not 0');
  switch (op) {
    case 0: case 10:                                     // ADDW, SUBW; ADR
      if (rn === 13 && rd !== 15) { /* (to the SP too) */ } else plain(rd);
      r[rd] = (rn === 15 ? r[15] & ~3 : r[rn]) + (op ? -imm12 : imm12);
      return;
    case 4: plain(rd); r[rd] = (rn << 12) | imm12; return;
    case 12: plain(rd); r[rd] = (r[rd] & 0xffff) | (((rn << 12) | imm12) << 16); return;
    case 16: case 18: case 24: case 26: {                // SSAT, USAT; SSAT16, USAT16
      plain(rd, rn);
      const base = 0x06a00010 | ((op & 8) << 19) | (rd << 12) | rn;
      if (w & 32) throw unpredictable('bit 5 not 0');
      if (op & 2 && !imm5) {
        if (last & 16) throw unpredictable('bit 4 not 0');
        media(cpu, base | (last << 16) | 0xf20);
      } else media(cpu, base | (last << 16) | (imm5 << 7) | ((op & 2) << 5));
      return;
    }
    case 20: case 28:                                    // SBFX, UBFX: the width less one
      plain(rd, rn);
      if (w & 32) throw unpredictable('bit 5 not 0');
      media(cpu, 0x07a00050 | ((op & 8) << 19) | (last << 16) | (rd << 12) | (imm5 << 7) | rn);
      return;
    case 22:                                             // BFI, BFC
      plain(rd);
      if (rn === 13) plain(rn);
      if (w & 32) throw unpredictable('bit 5 not 0');
      media(cpu, 0x07c00010 | (last << 16) | (rd << 12) | (imm5 << 7) | rn);
      return;
    default: throw undefinedInstruction('no data-processing instruction of a plain immediate');
  }
}

// the shifts by a register, the extends, the parallel additions, the miscellaneous ones (A6.3.12 to A6.3.15)
const EXTENDS = [3, 7, 0, 4, 2, 6];                      // SXTAH, UXTAH, SXTAB16, UXTAB16, SXTAB, UXTAB: A32's bits 22:20
const PARALLEL = [4, 0, 1, null, 7, 3, 2, null];         // ADD8, ADD16, ASX, SUB8, SUB16, SAX: A32's bits 7:5
function registerForms(cpu, w) {
  const r = cpu.r, op1 = (w >>> 20) & 15, op2 = (w >>> 4) & 15, rn = (w >>> 16) & 15, rd = (w >>> 8) & 15, rm = w & 15;
  if (((w >>> 12) & 15) !== 15) throw undefinedInstruction('no 32-bit register instruction');
  if (op1 < 8) {
    if (!op2) {
      plain(rd, rn, rm);
      dataProcessing(cpu, dp(13, op1 & 1, rd, 0), shiftReg(r[rn], op1 >>> 1, r[rm] & 255, cpu.psr.c));
      return;
    }
    if (!(op2 & 8) || op1 > 5) throw undefinedInstruction('no 32-bit register instruction');
    plain(rd, rm);
    if (rn === 13) plain(rn);
    if (op2 & 4) throw unpredictable('bit 6 not 0');
    media(cpu, 0x06800070 | (EXTENDS[op1] << 20) | (rn << 16) | (rd << 12) | ((op2 & 3) << 10) | rm);
    return;
  }
  if (!(op2 & 8)) {
    const form = op2 & 3, op = PARALLEL[op1 & 7];
    if (form === 3 || op === null) throw undefinedInstruction('no parallel addition or subtraction');
    plain(rd, rn, rm);
    media(cpu, 0x06000f10 | ((op2 & 4) << 20) | ((form + 1) << 20) | (rn << 16) | (rd << 12) | (op << 5) | rm);
    return;
  }
  if (op1 > 11 || op2 > 11) throw undefinedInstruction('no 32-bit register instruction');
  const k = op2 & 3;
  if (op1 === 8) {                                       // QADD, QDADD, QSUB, QDSUB
    plain(rd, rn, rm);
    saturating(cpu, ((k & 1) << 22) | ((k & 2) << 20) | (rn << 16) | (rd << 12) | rm);
  } else if (op1 === 9) {                                // REV, REV16, RBIT, REVSH: Rm twice
    plain(rd, rm);
    if (rn !== rm) throw unpredictable('the register given twice is not the same');
    media(cpu, [0x06bf0f30, 0x06bf0fb0, 0x06ff0f30, 0x06ff0fb0][k] | (rd << 12) | rm);
  } else if (op1 === 10 && !k) {                         // SEL
    plain(rd, rn, rm);
    media(cpu, 0x06800fb0 | (rn << 16) | (rd << 12) | rm);
  } else if (op1 === 11 && !k) {                         // CLZ
    plain(rd, rm);
    if (rn !== rm) throw unpredictable('the register given twice is not the same');
    r[rd] = Math.clz32(r[rm]);
  } else throw undefinedInstruction('no 32-bit register instruction');
}

// the multiplies (A6.3.16, A6.3.17): the A32 word has Rd at 16, Ra (RdLo) at 12, Rm at 8, Rn at 0
function multiplies(cpu, w) {
  const op1 = (w >>> 20) & 15, op2 = (w >>> 4) & 15, rn = (w >>> 16) & 15, ra = (w >>> 12) & 15, rd = (w >>> 8) & 15, rm = w & 15;
  const word = (rm << 8) | rn, word3 = (rd << 16) | (ra << 12) | word;
  const none = () => { throw undefinedInstruction('no 32-bit multiply'); };
  if (op1 < 8) {
    if (op2 > 3) none();
    const x = op2 & 1, two = ra === 15;                  // (no Ra: the form with no addition)
    if (op1 !== 1 && op1 !== 3 && op2 > (op1 === 7 ? 0 : 1)) none();
    plain(rd, rn, rm);
    if (ra === 13) plain(ra);
    switch (op1) {
      case 0:
        if (x) { plain(ra); multiply(cpu, 0x00600090 | word3); }
        else multiply(cpu, two ? 0x90 | (rd << 16) | word : 0x00200090 | word3);
        return;
      case 1: {                                          // SMLAxy, SMULxy
        const halves = ((op2 & 2) << 4) | (x << 6);
        halfMultiply(cpu, two ? 0x01600080 | (rd << 16) | word | halves : 0x01000080 | word3 | halves);
        return;
      }
      case 2: media(cpu, 0x07000010 | word3 | (x << 5)); return;           // SMLAD, SMUAD
      case 3:                                            // SMLAWy, SMULWy
        if (op2 > 1) none();
        halfMultiply(cpu, two ? 0x012000a0 | (rd << 16) | word | (x << 6) : 0x01200080 | word3 | (x << 6));
        return;
      case 4: media(cpu, 0x07000050 | word3 | (x << 5)); return;           // SMLSD, SMUSD
      case 5: media(cpu, 0x07500010 | word3 | (x << 5)); return;           // SMMLA, SMMUL
      case 6: plain(ra); media(cpu, 0x075000d0 | word3 | (x << 5)); return;   // SMMLS
      default: media(cpu, 0x07800010 | word3);           // USADA8, USAD8
    }
    return;
  }
  // (RdHi at 8, RdLo at 12: as word3 has them)
  if ((op1 === 9 || op1 === 11) && op2 === 15) throw undefinedInstruction(`${op1 === 9 ? 'SDIV' : 'UDIV'}, which the Cortex-A9 does not have`);
  let a32 = 0, run = multiply;
  if (op1 === 8 && !op2) a32 = 0x00c00090;               // SMULL
  else if (op1 === 10 && !op2) a32 = 0x00800090;         // UMULL
  else if (op1 === 12 && !op2) a32 = 0x00e00090;         // SMLAL
  else if (op1 === 14 && !op2) a32 = 0x00a00090;         // UMLAL
  else if (op1 === 14 && op2 === 6) a32 = 0x00400090;    // UMAAL
  else if (op1 === 12 && op2 >>> 2 === 2) { a32 = 0x01400080 | ((op2 & 2) << 4) | ((op2 & 1) << 6); run = halfMultiply; }   // SMLALxy
  else if (op1 === 12 && op2 >>> 1 === 6) { a32 = 0x07400010 | ((op2 & 1) << 5); run = media; }   // SMLALD
  else if (op1 === 13 && op2 >>> 1 === 6) { a32 = 0x07400050 | ((op2 & 1) << 5); run = media; }   // SMLSLD
  else none();
  plain(rd, ra, rn, rm);
  run(cpu, a32 | word3);
}

// the branches and the miscellaneous control (A6.3.4)
function branchOrControl(cpu, w, it) {
  const r = cpu.r, s = (w >>> 26) & 1, j1 = (w >>> 13) & 1, j2 = (w >>> 11) & 1;
  if (w & 0x5000) {                                      // B, BL, BLX: 25 bits
    const link = w & 0x4000, thumb = w & 0x1000;
    const off = (-s << 24) | ((j1 ^ s ^ 1) << 23) | ((j2 ^ s ^ 1) << 22) | ((w >>> 4) & 0x3ff000) | ((w & 0x7ff) << 1);
    if (link && !thumb && w & 1) throw undefinedInstruction('BLX to half a word');
    lastInIt(it, 'a branch');
    if (link) r[14] = cpu.next | 1;
    if (thumb) cpu.next = (r[15] + off) >>> 0; else cpu.branchTo(((r[15] & ~3) + off) >>> 0);
    return;
  }
  if ((w & 0x03800000) !== 0x03800000) {                 // B on a condition: 21 bits
    notInIt(it, 'a conditional branch');
    if (cpu.holds((w >>> 22) & 15)) cpu.next = (r[15] + ((-s << 20) | (j2 << 19) | (j1 << 18) | ((w >>> 4) & 0x3f000) | ((w & 0x7ff) << 1))) >>> 0;
    return;
  }
  control(cpu, w, it);
}

function control(cpu, w, it) {
  const { r, psr } = cpu, op = (w >>> 20) & 0x7f, rn = (w >>> 16) & 15, rd = (w >>> 8) & 15;
  const fields = (mask, bits, name) => { if ((w & mask) !== bits) throw unpredictable(`${name}'s fields`); };
  switch (op) {
    case 0x38: case 0x39:
      if (w & 32) throw undefinedInstruction('MSR of a banked register (the Virtualization Extensions, not the Cortex-A9\'s)');
      fields(0x20ff, 0, 'MSR');
      plain(rn);
      writeStatus(cpu, op & 1, rd, r[rn]);
      return;
    case 0x3a:
      fields(0x000f2800, 0x000f0000, w & 0x700 ? 'CPS' : 'a hint');
      if (!(w & 0x700)) { hint(cpu, w & 255); return; }
      notInIt(it, 'CPS');
      changeState(cpu, ((w & 0x600) << 9) | ((w & 0x100) << 9) | ((w & 0xe0) << 1) | (w & 31));
      return;
    case 0x3b:
      fields(0x000f2f00, 0x000f0f00, 'a barrier');
      switch ((w >>> 4) & 15) {
        case 0: case 1: throw unsupported('ENTERX or LEAVEX (the ThumbEE state)');
        case 2: fields(15, 15, 'CLREX'); cpu.monitor = null; return;
        case 4: case 5: case 6: return;                  // DSB, DMB, ISB: nothing is out of order
        default:
      }
      break;
    case 0x3c: throw unsupported('BXJ (the Jazelle state)');
    case 0x3d:                                           // SUBS PC, LR: the exception's return
      fields(0x000f2f00, 0x000e0f00, 'SUBS PC, LR');
      lastInIt(it, 'a branch');
      dataProcessing(cpu, dp(2, true, 15, 14), w & 255);
      return;
    case 0x3e: case 0x3f:
      if (w & 32) throw undefinedInstruction('MRS of a banked register (the Virtualization Extensions, not the Cortex-A9\'s)');
      fields(0x000f20ff, 0x000f0000, 'MRS');
      plain(rd);
      r[rd] = op & 1 ? psr.spsr : psr.read;
      return;
    case 0x7f:
      if (!(w & 0x2000)) throw unsupported('SMC (the Security Extensions\' Monitor mode)');
      break;
    default:
  }
  throw undefinedInstruction('no control instruction');
}
