// silinx-cortexa - the A32 instructions decoded and run (#4690; DDI 0406C A5, "ARM instruction set encoding", each
// instruction's page of A8.8 and B9.3): the data processing, the multiplies, the branches, the status registers and the
// hints here, the loads and stores in mem.js, the media instructions in media.js, the system control coprocessor in
// cp15.js. exec(cpu, w) runs the word w at cpu.pc: cpu.r[15] is its address and 8, cpu.next the next one's.
import { addWithCarry, conditionHolds, expandImm, out, shiftImm, shiftReg, umulh, smulh } from './alu.js';
import { coprocessor, coprocessorTwo } from './cp15.js';
import { media, saturating, halfMultiply } from './media.js';
import { exclusive, extra, multiple, rfe, single, srs } from './mem.js';
import { Fault, FS_DEBUG, hex, undefinedInstruction, unpredictable, unsupported } from './stops.js';

/** The instruction w. */
export function exec(cpu, w) {
  const cond = w >>> 28, psr = cpu.psr;
  if (cond === 15) { unconditional(cpu, w); return; }
  if (cond !== 14 && !conditionHolds(cond, psr.n, psr.z, psr.c, psr.v)) return;
  switch ((w >>> 25) & 7) {
    case 0: registerForms(cpu, w); return;
    case 1:
      if ((w & 0x01900000) === 0x01000000) wideOrStatus(cpu, w);
      else dataProcessing(cpu, w, expandImm(w & 0xfff, psr.c));
      return;
    case 2: single(cpu, w); return;
    case 3: if (w & 16) media(cpu, w); else single(cpu, w); return;
    case 4: multiple(cpu, w); return;
    case 5:
      if (w & (1 << 24)) cpu.r[14] = cpu.pc + 4;
      cpu.next = (cpu.r[15] + ((w << 8) >> 6)) >>> 0;
      return;
    default:
      if ((w & 0x0f000000) === 0x0f000000) throw new Fault('svc', `SVC #${w & 0xffffff}`, { wrong: false });
      coprocessor(cpu, w);
  }
}

// bits 27:25 000: the data processing with a register, the multiplies, the miscellaneous, the halfwords' loads and stores
function registerForms(cpu, w) {
  const misc = (w & 0x01900000) === 0x01000000;
  if ((w & 0x90) === 0x90) {
    if (w & 0x60) extra(cpu, w);
    else if (w & (1 << 24)) exclusive(cpu, w);
    else multiply(cpu, w);
    return;
  }
  if (misc) { if (w & 0x80) halfMultiply(cpu, w); else miscellaneous(cpu, w); return; }
  const r = cpu.r, rm = w & 15;
  if (w & 16) {
    const rs = (w >>> 8) & 15;
    if (rm === 15 || rs === 15 || ((w >>> 16) & 15) === 15 || ((w >>> 12) & 15) === 15) throw unpredictable('the PC with a shift by a register');
    dataProcessing(cpu, w, shiftReg(r[rm], (w >>> 5) & 3, r[rs] & 255, cpu.psr.c));
  } else dataProcessing(cpu, w, shiftImm(r[rm], (w >>> 5) & 3, (w >>> 7) & 31, cpu.psr.c));
}

// the sixteen operations on Rn and the second operand b, its shift's carry in out.c (A5.2.1 to A5.2.3)
// (the Thumb state's too, thumb16.js and thumb32.js, with the word of the same A32 instruction)
export function dataProcessing(cpu, w, b) {
  const r = cpu.r, psr = cpu.psr, op = (w >>> 21) & 15, s = w & (1 << 20), rd = (w >>> 12) & 15, rn = (w >>> 16) & 15, a = r[rn];
  let v, logical = false;
  switch (op) {
    case 0: case 8: v = (a & b) >>> 0; logical = true; break;
    case 1: case 9: v = (a ^ b) >>> 0; logical = true; break;
    case 2: case 10: v = addWithCarry(a, ~b >>> 0, 1); break;
    case 3: v = addWithCarry(~a >>> 0, b, 1); break;
    case 4: case 11: v = addWithCarry(a, b, 0); break;
    case 5: v = addWithCarry(a, b, psr.c); break;
    case 6: v = addWithCarry(a, ~b >>> 0, psr.c); break;
    case 7: v = addWithCarry(~a >>> 0, b, psr.c); break;
    case 12: v = (a | b) >>> 0; logical = true; break;
    case 13: v = b; logical = true; break;
    case 14: v = (a & ~b) >>> 0; logical = true; break;
    default: v = ~b >>> 0; logical = true;
  }
  if (op >= 8 && op < 12) {
    if (rd) throw unpredictable('a comparison\'s bits 15 to 12 not 0');
  } else {
    if ((op & 13) === 13 && rn) throw unpredictable('a move\'s bits 19 to 16 not 0');
    if (rd === 15) {
      if (!s) { cpu.checkTarget(v); cpu.branchTo(v); return; }
      const spsr = psr.spsr;   // (the exception's return: SUBS PC, LR, #4…)
      psr.checkReturn(spsr);
      cpu.exceptionReturn(v, spsr);
      return;
    }
    r[rd] = v;
    if (!s) return;
  }
  psr.n = v >>> 31; psr.z = v === 0 ? 1 : 0; psr.c = out.c;
  if (!logical) psr.v = out.v;
}

// the multiplies (A5.2.5)
export function multiply(cpu, w) {
  const r = cpu.r, psr = cpu.psr, op = (w >>> 20) & 15, rd = (w >>> 16) & 15, ra = (w >>> 12) & 15, rm = (w >>> 8) & 15, rn = w & 15;
  if (op === 5 || op === 7) throw undefinedInstruction('no multiply');
  if (rd === 15 || ra === 15 || rm === 15 || rn === 15) throw unpredictable('the PC as a multiply\'s register');
  if (op >= 4 && op !== 6 && rd === ra) throw unpredictable('the two halves of the result in one register');
  const n = r[rn], m = r[rm];
  let lo = Math.imul(n, m) >>> 0;
  if (op < 4 || op === 6) {
    if (op < 2 && ra) throw unpredictable('MUL\'s bits 15 to 12 not 0');
    const v = (op < 2 ? lo : op === 6 ? r[ra] - lo : r[ra] + lo) >>> 0;
    r[rd] = v;
    if (op & 1) { psr.n = v >>> 31; psr.z = v === 0 ? 1 : 0; }
    return;
  }
  let hi = op & 4 && op !== 4 ? smulh(n, m) : umulh(n, m);
  if (op === 4) { const l = lo + r[ra] + r[rd]; hi += Math.floor(l / 4294967296); lo = l >>> 0; }   // UMAAL
  else if (op & 2) { const l = lo + r[ra]; hi += r[rd] + (l > 0xffffffff ? 1 : 0); lo = l >>> 0; }    // UMLAL, SMLAL
  hi >>>= 0;
  r[ra] = lo; r[rd] = hi;
  if (op & 1) { psr.n = hi >>> 31; psr.z = hi === 0 && lo === 0 ? 1 : 0; }
}

// MOVW, MOVT, MSR of an immediate and the hints (A5.2.11)
function wideOrStatus(cpu, w) {
  const op = (w >>> 21) & 3;
  if (op === 0 || op === 2) {
    const rd = (w >>> 12) & 15, imm = ((w >>> 4) & 0xf000) | (w & 0xfff);
    if (rd === 15) throw unpredictable('the PC written by MOVW or MOVT');
    cpu.r[rd] = op ? (cpu.r[rd] & 0xffff) | (imm << 16) : imm;
    return;
  }
  const mask = (w >>> 16) & 15;
  if (((w >>> 12) & 15) !== 15) throw unpredictable('MSR\'s bits 15 to 12 not 1');
  if (op === 1 && !mask) { hint(cpu, w); return; }
  writeStatus(cpu, op === 3, mask, expandImm(w & 0xfff, 0));
}

export function hint(cpu, w) {
  if ((w >>> 8) & 15) throw unpredictable('a hint\'s bits 11 to 8 not 0');
  switch (w & 255) {
    case 2: cpu.waitForEvent(); return;
    case 3: cpu.waitForInterrupt(); return;
    case 4: cpu.eventRegister = true; return;
    default:   // (NOP, YIELD, DBG; a hint not allocated is a NOP)
  }
}

export function writeStatus(cpu, spsr, mask, v) {
  if (!mask) throw unpredictable('MSR of no field');
  if (spsr) cpu.psr.writeSpsr(v, mask); else cpu.psr.write(v, mask);
}

// the miscellaneous instructions (A5.2.12)
function miscellaneous(cpu, w) {
  const r = cpu.r, op = (w >>> 21) & 3, op2 = (w >>> 4) & 7, rd = (w >>> 12) & 15, rm = w & 15;
  switch (op2) {
    case 0:
      if (w & 0x200) throw undefinedInstruction('MRS or MSR of a banked register (the Virtualization Extensions, not the Cortex-A9\'s)');
      if (op & 1) {
        if ((w & 0xff00) !== 0xf000 || rm === 15) throw unpredictable('MSR\'s fields');
        writeStatus(cpu, op === 3, (w >>> 16) & 15, r[rm]);
      } else {
        if ((w & 0x000f0fff) !== 0x000f0000 || rd === 15) throw unpredictable('MRS\'s fields');
        // (the masks and the mode given in the User mode too, where the architecture has them UNKNOWN)
        r[rd] = op ? cpu.psr.spsr : cpu.psr.read;
      }
      return;
    case 1:
      if (op === 1) { bits(w, 0x000fff00, 'BX'); cpu.checkTarget(r[rm]); cpu.branchTo(r[rm]); return; }
      if (op === 3) {
        if ((w & 0x000f0f00) !== 0x000f0f00 || rd === 15 || rm === 15) throw unpredictable('CLZ\'s fields');
        r[rd] = Math.clz32(r[rm]);
        return;
      }
      break;
    case 2: if (op === 1) throw unsupported('BXJ (the Jazelle state)'); break;
    case 3:
      if (op === 1) {
        const to = r[rm];
        bits(w, 0x000fff00, 'BLX');
        if (rm === 15) throw unpredictable('BLX of the PC');
        cpu.checkTarget(to);
        r[14] = cpu.pc + 4;
        cpu.branchTo(to);
        return;
      }
      break;
    case 5: saturating(cpu, w); return;
    case 7:
      if (op === 1) {
        if (w >>> 28 !== 14) throw unpredictable('BKPT with a condition');
        const n = ((w >>> 4) & 0xfff0) | (w & 15);
        if (cpu.debug) { cpu.halt('breakpoint'); return; }
        throw new Fault('prefetch', `BKPT #${n} with no debugger`, { status: FS_DEBUG, address: cpu.pc });
      }
      if (op === 3) throw unsupported('SMC (the Security Extensions\' Monitor mode)');
      break;
    default:
  }
  throw undefinedInstruction(`no miscellaneous instruction (${hex(w)})`);
}

const bits = (w, ones, name) => { if ((w & ones) !== ones) throw unpredictable(`${name}'s bits that are 1 are not`); };

// the unconditional instructions, bits 31:28 1111 (A5.7)
function unconditional(cpu, w) {
  if ((w & 0x0e000000) === 0x0a000000) {   // BLX to the Thumb state, bit 24 its halfword
    cpu.r[14] = cpu.pc + 4;
    cpu.branchTo((cpu.r[15] + ((w << 8) >> 6) + ((w >>> 23) & 2)) | 1);
    return;
  }
  if ((w & 0x0e000000) === 0x08000000) {
    const op = (w >>> 20) & 5;
    if (op === 4) { srs(cpu, w); return; }
    if (op === 1) { rfe(cpu, w); return; }
    throw undefinedInstruction('no RFE or SRS');
  }
  if ((w & 0x0c000000) === 0x0c000000) { coprocessorTwo(cpu, w); return; }
  if ((w & 0x0e000000) === 0x02000000 || (w & 0x0f100000) === 0x04000000) throw unsupported('an Advanced SIMD (NEON) instruction');
  if ((w & 0x0ff10020) === 0x01000000) { changeState(cpu, w); return; }
  if ((w & 0x0fff0df0) === 0x01010000 && !(w & 0xf)) {
    if (w & 0x200) throw unsupported('SETEND BE (big-endian data)');
    return;
  }
  // (PLD, PLDW and PLI, a hint to the caches: nothing to do)
  if ((w & 0x0d70f000) === 0x0550f000 || (w & 0x0d70f000) === 0x0510f000 || (w & 0x0d70f000) === 0x0450f000) {
    if (!(w & (1 << 25)) || !(w & 16)) return;
  }
  if ((w & 0x0ffffff0) === 0x057ff010 && (w & 15) === 15) { cpu.monitor = null; return; }   // CLREX
  if ((w & 0x0fffff00) === 0x057ff000 && [4, 5, 6].includes((w >>> 4) & 15)) return;         // DSB, DMB, ISB: nothing is out of order
  throw undefinedInstruction('no unconditional instruction');
}

/** CPS: the interrupt masks set or cleared, the mode changed; nothing in the User mode. */
export function changeState(cpu, w) {
  const imod = (w >>> 18) & 3, m = w & (1 << 17), aif = (w >>> 6) & 7, mode = w & 31, psr = cpu.psr;
  if (w & 0xfe00 || imod === 1 || (!imod && !m) || (mode && !m) || !!(imod & 2) !== !!aif) throw unpredictable('CPS\'s fields');
  if (!psr.privileged) return;
  if (m) psr.setMode(mode);
  if (imod & 2) {
    const v = imod & 1;
    if (aif & 4) psr.a = v;
    if (aif & 2) psr.i = v;
    if (aif & 1) psr.f = v;
  }
}
