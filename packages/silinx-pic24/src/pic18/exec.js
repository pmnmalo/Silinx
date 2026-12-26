// silinx-pic24 - the PIC18's 75 instructions (#5506): each opcode decoded and executed, its flags and its cycles, as the
// PIC18FXX2's data sheet gives them (DS39564C table 20-2 and section 20.1). MOVWF, CLRF and SETF, which only write a file
// register, read it too, as their Q cycles say: RCREG's and SSPBUF's reads have their effect, not the timers' (dummyRead).

import { REG, C, DC, Z, OV, N, GIEH, GIEL, IPEN } from './device.js';

const { WREG, STATUS, BSR, PRODL, PRODH, FSR0L, FSR1L, FSR2L, INTCON, RCON, PCL, TOSL } = REG;
const ALL = C | DC | Z | OV | N, ZN = Z | N, CZN = C | Z | N;
const FSRS = [FSR0L, FSR1L, FSR2L];
const h = (v, n = 4) => v.toString(16).toUpperCase().padStart(n, '0');

const zn = (v) => (v ? 0 : Z) | (v & 0x80 ? N : 0);
// a + b + carry in: the sum's low 8 bits, its five flags in cpu.result
function add(cpu, a, b, cin = 0) {
  const sum = a + b + cin, res = sum & 0xff;
  cpu.result = (sum > 0xff ? C : 0) | ((a & 15) + (b & 15) + cin > 15 ? DC : 0) | (~(a ^ b) & (a ^ res) & 0x80 ? OV : 0) | zn(res);
  return res;
}
// a - b (or less a borrow, cin 0), by the two's complement: C and DC 1 when there is no borrow
const sub = (cpu, a, b, cin = 1) => add(cpu, a, b ^ 0xff, cin);

/** Executes op (cpu.npc the address after it; cpu.cyc its cycles). */
export function execute(cpu, op) {
  const top = op >> 12;
  if (top === 0 && op < 0x0200) { controlOp(cpu, op); return; }
  if (top === 0 && op >= 0x0800) { literalOp(cpu, op); return; }
  if (top < 6) { byteOp(cpu, op); return; }
  switch (top) {
    case 6: fileOp(cpu, op); return;
    case 7: case 8: case 9: case 10: case 11: bitOp(cpu, op, top); return;
    case 12: movff(cpu, op); return;
    case 13: {                                               // BRA, RCALL: 1101 0nnn / 1101 1nnn
      const n = ((op & 0x7ff) ^ 0x400) - 0x400, to = cpu.npc + 2 * n;
      if (op & 0x800) cpu.push(cpu.npc);
      cpu.jump(to);
      return;
    }
    case 14: branchOp(cpu, op); return;
    default:                                                 // 1111: a second word alone, a NOP
  }
}

// the byte-oriented operations with a destination: oooo ooda ffff ffff (and MULWF, 0000 001a)
function byteOp(cpu, op) {
  const code = op >> 10;
  const a = cpu.ea(op), f = op & 0x200 && code ? cpu.rdToWrite(a) : cpu.rd(a), w = cpu.mem[WREG];
  if (code === 0) { product(cpu, w * f); return; }           // MULWF
  const carry = cpu.mem[STATUS] & C;
  let res, flags = 0, skip = false;   // (flags: those it affects)
  switch (code) {
    case 0x01: res = sub(cpu, f, 1); flags = ALL; break;          // DECF
    case 0x04: res = f | w; flags = ZN; break;                    // IORWF
    case 0x05: res = f & w; flags = ZN; break;                    // ANDWF
    case 0x06: res = f ^ w; flags = ZN; break;                    // XORWF
    case 0x07: res = f ^ 0xff; flags = ZN; break;                 // COMF
    case 0x08: res = add(cpu, f, w, carry); flags = ALL; break;   // ADDWFC
    case 0x09: res = add(cpu, f, w); flags = ALL; break;          // ADDWF
    case 0x0a: res = add(cpu, f, 1); flags = ALL; break;          // INCF
    case 0x0b: res = (f - 1) & 0xff; skip = res === 0; break;     // DECFSZ
    case 0x0c: res = (f >> 1) | (carry << 7); flags = CZN; cpu.result = f & 1; break;    // RRCF
    case 0x0d: res = ((f << 1) & 0xff) | carry; flags = CZN; cpu.result = f >> 7; break;  // RLCF
    case 0x0e: res = (f >> 4) | ((f & 15) << 4); break;           // SWAPF
    case 0x0f: res = (f + 1) & 0xff; skip = res === 0; break;     // INCFSZ
    case 0x10: res = (f >> 1) | ((f & 1) << 7); flags = ZN; break;   // RRNCF
    case 0x11: res = ((f << 1) & 0xff) | (f >> 7); flags = ZN; break;  // RLNCF
    case 0x12: res = (f + 1) & 0xff; skip = res !== 0; break;     // INFSNZ
    case 0x13: res = (f - 1) & 0xff; skip = res !== 0; break;     // DCFSNZ
    case 0x14: res = f; flags = ZN; break;                        // MOVF
    case 0x15: res = sub(cpu, w, f, carry); flags = ALL; break;   // SUBFWB
    case 0x16: res = sub(cpu, f, w, carry); flags = ALL; break;   // SUBWFB
    default: res = sub(cpu, f, w); flags = ALL;                   // SUBWF
  }
  if (flags === ZN) cpu.result = zn(res);
  else if (flags === CZN) cpu.result |= zn(res);
  if (op & 0x200) cpu.wr(a, res, flags !== 0);
  else cpu.mem[WREG] = res;
  if (flags) cpu.flags(flags, cpu.result);
  if (skip) cpu.skip();
}

function product(cpu, p) { cpu.mem[PRODL] = p & 0xff; cpu.mem[PRODH] = p >> 8; }

// those on the file register alone: 0110 oooa ffff ffff
function fileOp(cpu, op) {
  const a = cpu.ea(op), w = cpu.mem[WREG], code = (op >> 9) & 7;
  const f = code < 4 ? cpu.rd(a) : code === 6 ? cpu.rdToWrite(a) : cpu.dummyRead(a);
  switch (code) {
    case 0: if (f < w) cpu.skip(); return;                   // CPFSLT
    case 1: if (f === w) cpu.skip(); return;                 // CPFSEQ
    case 2: if (f > w) cpu.skip(); return;                   // CPFSGT
    case 3: if (f === 0) cpu.skip(); return;                 // TSTFSZ
    case 4: cpu.wr(a, 0xff); return;                         // SETF
    case 5: cpu.wr(a, 0, true); cpu.flags(Z, Z); return;     // CLRF
    case 6: cpu.wr(a, sub(cpu, 0, f), true); cpu.flags(ALL, cpu.result); return;   // NEGF
    default: cpu.wr(a, w);                                   // MOVWF
  }
}

// the bit-oriented ones: oooo bbba ffff ffff
function bitOp(cpu, op, top) {
  const a = cpu.ea(op), f = top < 10 ? cpu.rdToWrite(a) : cpu.rd(a), bit = 1 << ((op >> 9) & 7);
  switch (top) {
    case 7: cpu.wr(a, f ^ bit); return;                      // BTG
    case 8: cpu.wr(a, f | bit); return;                      // BSF
    case 9: cpu.wr(a, f & ~bit); return;                     // BCF
    case 10: if (f & bit) cpu.skip(); return;                // BTFSS
    default: if (!(f & bit)) cpu.skip();                     // BTFSC
  }
}

// MOVFF: 1100 ffff ffff ffff, 1111 ffff ffff ffff, the source read in its first cycle, the destination written in its second
function movff(cpu, op) {
  const second = cpu.secondWord();
  const v = cpu.rd(cpu.resolve(op & 0xfff));
  cpu.cyc = 2;
  const to = cpu.resolve(second & 0xfff);
  if (to === PCL || to >= TOSL) cpu.say('warning', `PC 0x${h(cpu.pc)}: MOVFF cannot write PCL, TOSU, TOSH or TOSL: nothing is written`, 'movff');
  else {
    if (cpu.controlsInterrupts(to) && cpu.mem[INTCON] & (GIEH | GIEL)) cpu.say('warning', `PC 0x${h(cpu.pc)}: MOVFF writes an interrupt control register with the interrupts enabled: the device may misbehave (DS39564C section 8.0)`, 'movff-interrupts');
    cpu.wr(to, v);
  }
}

// the literal ones: 0000 1ooo kkkk kkkk
function literalOp(cpu, op) {
  const k = op & 0xff, w = cpu.mem[WREG];
  let res, flags = ZN;
  switch ((op >> 8) & 7) {
    case 0: res = sub(cpu, k, w); flags = ALL; break;        // SUBLW
    case 1: res = w | k; break;                              // IORLW
    case 2: res = w ^ k; break;                              // XORLW
    case 3: res = w & k; break;                              // ANDLW
    case 4: cpu.mem[WREG] = k; cpu.jump(cpu.pop()); return;  // RETLW
    case 5: product(cpu, w * k); return;                     // MULLW
    case 6: cpu.mem[WREG] = k; return;                       // MOVLW
    default: res = add(cpu, w, k); flags = ALL;              // ADDLW
  }
  cpu.mem[WREG] = res;
  cpu.flags(flags, flags === ZN ? zn(res) : cpu.result);
}

// 1110: the conditional branches (1110 0ccc nnnn nnnn), CALL, LFSR, GOTO
const CONDITIONS = [Z, C, OV, N];
function branchOp(cpu, op) {
  const k = op & 0xff;
  if (op < 0xe800) {                                         // BZ, BNZ, BC, BNC, BOV, BNOV, BN, BNN
    const set = (cpu.mem[STATUS] & CONDITIONS[(op >> 9) & 3]) !== 0;
    if (set === !(op & 0x100)) cpu.jump(cpu.npc + 2 * ((k ^ 0x80) - 0x80));
  } else if (op >= 0xec00 && op < 0xee00) {                  // CALL k, s
    const to = ((cpu.secondWord() & 0xfff) << 9) | (k << 1);
    cpu.push(cpu.npc);
    if (op & 0x100) cpu.saveFast();
    cpu.jump(to);
  } else if (op >= 0xef00) cpu.jump(((cpu.secondWord() & 0xfff) << 9) | (k << 1));   // GOTO
  else if (op >= 0xee00 && k < 0x30) {                       // LFSR: 1110 1110 00ff kkkk, 1111 0000 kkkk kkkk
    const low = cpu.secondWord() & 0xff, r = FSRS[k >> 4];
    cpu.mem[r + 1] = k & 15;
    cpu.mem[r] = low;
    cpu.cyc = 2;
  } else unknown(cpu, op);
}

// those with no operand, and MOVLB: 0000 000x xxxx xxxx
function controlOp(cpu, op) {
  if (op >= 0x0100) {
    if (op < 0x0110) cpu.mem[BSR] = op & 15;                 // MOVLB
    else unknown(cpu, op);
    return;
  }
  switch (op) {
    case 0x0000: return;                                     // NOP
    case 0x0003: cpu.sleep(); return;                        // SLEEP
    case 0x0004: cpu.clearWatchdog(); return;                // CLRWDT
    case 0x0005: cpu.push(cpu.npc); return;                  // PUSH
    case 0x0006: cpu.pop(); return;                          // POP
    case 0x0007: daw(cpu); return;                           // DAW
    case 0x0008: case 0x0009: case 0x000a: case 0x000b:      // TBLRD*, *+, *-, +*
      cpu.tableRead(op & 3); return;
    case 0x000c: case 0x000d: case 0x000e: case 0x000f:      // TBLWT*, *+, *-, +*
      cpu.tableWrite(op & 3); return;
    case 0x0010: case 0x0011: {                              // RETFIE s
      const mem = cpu.mem;
      cpu.jump(cpu.pop());
      // (the priority it returns from: the high one's entry cleared GIEH, the low one's GIEL)
      mem[INTCON] |= (mem[RCON] & IPEN) && (mem[INTCON] & GIEH) ? GIEL : GIEH;
      cpu.irqDirty = true;
      if (op & 1) cpu.restoreFast();
      return;
    }
    case 0x0012: case 0x0013:                                // RETURN s
      cpu.jump(cpu.pop());
      if (op & 1) cpu.restoreFast();
      return;
    case 0x00ff: cpu.resetNow('RESET'); return;              // RESET
    default: unknown(cpu, op);
  }
}

// DAW: W, an addition's result of two packed BCD bytes, made packed BCD again
function daw(cpu) {
  const status = cpu.mem[STATUS];
  let v = cpu.mem[WREG];
  if ((v & 15) > 9 || status & DC) v += 6;
  if (v > 0x9f || status & C) v += 0x60;
  cpu.mem[WREG] = v;
  cpu.flags(C, v > 0xff || status & C ? C : 0);
}

function unknown(cpu, op) {
  cpu.say('warning', `PC 0x${h(cpu.pc)}: no instruction has this opcode (0x${h(op)}): done as a NOP`, `opcode-${op}`);
}
