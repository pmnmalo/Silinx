// silinx-pic24 - what the dsPIC33E's CPU does otherwise than the PIC24F's outside its DSP engine (#5506, DS70000157G
// sections 3.2.1, 4.8.5 and 5, DS70616G table 30-2): the computed RCALL, GOTO, BRA and the CPSxx, whose words are its
// own; CALL.L, GOTO.L, CPBEQ, CPBNE, CPBGT, CPBLT, MOVPAG, MULW; REPEAT's 15 bits and its whole Wn; the Stack Frame
// Active bit (CORCON's SFA), kept in bit 0 of the return address; and the cycles: a change of the PC 4, a return 6 (5
// with an exception pending), a table read 5. The rest are the PIC24's handlers.

import { SFR, RA } from '../device.js';
import { nextException } from '../interrupts.js';
import { skipNext } from '../exec-bit.js';
import { src } from '../operands.js';

const SRW = SFR.SR >> 1, CORW = SFR.CORCON >> 1;
export const SFA = 0x0004;
const TAKEN = 4, RETURNED = 6;
const s16 = (v) => (v << 16) >> 16, s8 = (v) => (v << 24) >> 24;
const rel = (cpu, n) => (cpu.npc + 2 * n) & 0x7ffffe;

function setSfa(cpu, on) { cpu.mem[CORW] = on ? cpu.mem[CORW] | SFA : cpu.mem[CORW] & ~SFA; }

/** SFA as a return address's bit 0, and cleared: what a call, and an exception's entry, push it with. */
export function takeSfa(cpu) {
  const bit = cpu.mem[CORW] & SFA ? 1 : 0;
  setSfa(cpu, false);
  return bit;
}

function call(cpu, target, ret) {
  cpu.push((ret & 0xfffe) | takeSfa(cpu));
  cpu.push((ret >> 16) & 0x7f);
  cpu.npc = target;
  cpu.cyc = TAKEN;
}
function goTo(cpu, target) { cpu.npc = target; cpu.cyc = TAKEN; }

// CALL lit23 (0x02, two words) and RCALL Slit16 (0x07)
function callLit(cpu, op) {
  if (op & 1) return cpu.illegal(op);
  call(cpu, ((cpu.progWord(cpu.npc) & 0x7f) << 16) | (op & 0xfffe), (cpu.npc + 2) & 0x7ffffe);
}
function rcall(cpu, op) { call(cpu, rel(cpu, s16(op)), cpu.npc); }

// 0x01: CALL, RCALL, GOTO, BRA Wn (op<15:4> 0x000, 0x020, 0x040, 0x060); CALL.L and GOTO.L Wn (op<15> set, op<10> the
// GOTO's), Wn+1's number at op<14:11>
function computed(cpu, op) {
  const w = cpu.mem[op & 15];
  if (op & 0x8000) {
    if (op & 0x03f0) return cpu.illegal(op);
    const target = ((cpu.mem[(op >> 11) & 15] & 0x7f) << 16) | (w & 0xfffe);
    return op & 0x0400 ? goTo(cpu, target) : call(cpu, target, cpu.npc);
  }
  switch (op & 0xfff0) {
    case 0x0000: return call(cpu, w & 0xfffe, cpu.npc);
    case 0x0200: return call(cpu, rel(cpu, s16(w)), cpu.npc);
    case 0x0400: return goTo(cpu, w & 0xfffe);
    case 0x0600: return goTo(cpu, rel(cpu, s16(w)));
    default: return cpu.illegal(op);
  }
}

// REPEAT #lit15 (0x09, op<15> clear) and REPEAT Wn (op<15:4> = 0x800), all of Wn
function repeat(cpu, op) {
  if (op & 0x8000 && op & 0x7ff0) return cpu.illegal(op);
  const k = op & 0x8000 ? cpu.mem[op & 15] : op & 0x7fff;
  if (!k) return;
  cpu.mem[SFR.RCOUNT >> 1] = k;
  cpu.mem[SRW] |= RA;
  cpu.repFirst = true;
}

// CPBGT, CPBLT (0xE6), CPBNE, CPBEQ (0xE7): Wb against Wn (signed), a branch by op<9:4> when it holds, 5 cycles; by 1,
// it is CPSGT, CPSLT, CPSNE, CPSEQ: the next instruction skipped, its cycles a skip's
function compareBranch(cpu, op) {
  const B = op & 0x0400, wb = cpu.mem[(op >> 11) & 15], wn = cpu.mem[op & 15], n = (op << 22) >> 26;
  const a = B ? s8(wb) : s16(wb), b = B ? s8(wn) : s16(wn);
  if (![a > b, a < b, a !== b, a === b][(op >> 15) & 3]) return;
  if (n === 1) { skipNext(cpu); return; }
  cpu.npc = rel(cpu, n);
  cpu.cyc = 5;
}

// MOVPAG #lit10 (0xFEC) and MOVPAG Wn (0xFED), op<11:10> the register: DSRPAG (10 bits), DSWPAG (9), TBLPAG (8)
const PAGES = [[SFR.DSRPAG, 0x3ff], [SFR.DSWPAG, 0x1ff], [SFR.TBLPAG, 0xff]];
function movpag(cpu, op) {
  const page = PAGES[(op >> 10) & 3], fromW = op & 0x1000;
  if (!page || (fromW && op & 0x03f0)) return cpu.illegal(op);
  cpu.wr(page[0], (fromW ? cpu.mem[op & 15] : op) & page[1], 0);
}

// MULW.SS, SU, US, UU Wb, Ws | #lit5, Wnd: MUL's words (0xB8, 0xB9) with op<7> set, the product's low 16 bits to Wnd alone
function mulw(cpu, op) {
  const signedB = (op >>> 16) & 1, signedS = (op >> 15) & 1, p = (op >> 4) & 7;
  if (p >= 6 && signedS) return cpu.illegal(op);
  const wb = cpu.mem[(op >> 11) & 15], s = p >= 6 ? op & 31 : src(cpu, p, op & 15, 0);
  cpu.setW((op >> 7) & 14, Math.imul(signedB ? s16(wb) : wb, signedS ? s16(s) : s) & 0xffff);
}

/** The handlers by the instruction word's top byte, over the PIC24's and the DSP engine's (exec.js). */
export function dspFlowOps(ops) {
  // a PIC24's handler, its cycles for a change of the PC (or a table read) the dsPIC33E's
  const taking = (t, cycles) => { const f = ops[t]; ops[t] = (cpu, op) => { f(cpu, op); if (cpu.cyc === 2) cpu.cyc = cycles; }; };
  for (let t = 0x30; t < 0x40; t++) taking(t, TAKEN);
  for (let t = 0x0c; t < 0x10; t++) taking(t, TAKEN);
  taking(0x04, TAKEN);
  taking(0xba, 5);
  // RETLW, RETURN, RETFIE: SFA back from bit 0 of the return address, the last word they pop
  for (const t of [0x05, 0x06]) {
    const f = ops[t];
    ops[t] = (cpu, op) => {
      cpu.popped = -1;
      f(cpu, op);
      if (cpu.popped < 0) return;   // (illegal: the device reset)
      setSfa(cpu, cpu.popped & 1);
      cpu.irq = nextException(cpu);
      cpu.cyc = cpu.irq ? RETURNED - 1 : RETURNED;
    };
  }
  const lnk = ops[0xfa], control = ops[0xfe], mul = ops[0xb8];
  ops[0xfa] = (cpu, op) => { lnk(cpu, op); if (cpu.npc) setSfa(cpu, op !== 0xfa8000); };
  ops[0xfe] = (cpu, op) => ((op & 0xe000) === 0xc000 ? movpag(cpu, op) : control(cpu, op));
  ops[0xb8] = ops[0xb9] = (cpu, op) => (op & 0x80 && (op & 0x0700) !== 0x0700 ? mulw(cpu, op) : mul(cpu, op));
  ops[0x01] = computed;
  ops[0x02] = callLit;
  ops[0x07] = rcall;
  ops[0x09] = repeat;
  ops[0xe6] = ops[0xe7] = compareBranch;
}
