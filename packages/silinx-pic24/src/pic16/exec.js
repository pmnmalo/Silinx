// silinx-pic24 - the mid-range PIC's 35 instructions (#5506): each opcode decoded and executed, its flags and its
// second cycle (a skip, a jump, a write to PCL), as the PIC16F87XA's data sheet gives them (DS39582C table 15-2 and
// section 15.2). A file register is read even by an instruction that only writes it (section 15.1): a peripheral's
// read has its effect.

import { REG, C, DC, Z, GIE } from './device.js';

const { INTCON } = REG;

// a + b + carry in: the sum's low 8 bits, with C and DC the carries out of bits 7 and 3
function add(cpu, a, b, cin = 0) {
  const sum = a + b + cin, res = sum & 0xff;
  cpu.result = (sum > 0xff ? C : 0) | ((a & 15) + (b & 15) + cin > 15 ? DC : 0) | (res ? 0 : Z);
  return res;
}
// a - b, by the two's complement: C and DC 1 when there is no borrow
const sub = (cpu, a, b) => add(cpu, a, b ^ 0xff, 1);

/** Executes op (cpu.npc the address after it; cpu.cyc its cycles). */
export function execute(cpu, op) {
  switch (op >> 12) {
    case 0: byteOp(cpu, op); return;
    case 1: bitOp(cpu, op); return;
    case 2:                                                  // CALL, GOTO
      if (!(op & 0x0800)) cpu.push(cpu.npc);
      cpu.jump(cpu.page(op & 0x7ff));
      return;
    default: literalOp(cpu, op);
  }
}

// the byte-oriented operations: 00 oooo dfff ffff
function byteOp(cpu, op) {
  const code = (op >> 8) & 15;
  if (code === 0 && !(op & 0x80)) { controlOp(cpu, op); return; }
  if (code === 1 && !(op & 0x80)) { cpu.w = 0; cpu.flags(Z, Z); return; }   // CLRW
  const a = cpu.ea(op & 0x7f), f = cpu.rd(a), w = cpu.w;
  let res, flags = Z;   // (the flags it affects)
  switch (code) {
    case 0: res = w; flags = 0; break;                       // MOVWF
    case 1: res = 0; break;                                  // CLRF
    case 2: res = sub(cpu, f, w); flags = Z | DC | C; break;  // SUBWF
    case 3: res = (f - 1) & 0xff; break;                     // DECF
    case 4: res = f | w; break;                              // IORWF
    case 5: res = f & w; break;                              // ANDWF
    case 6: res = f ^ w; break;                              // XORWF
    case 7: res = add(cpu, f, w); flags = Z | DC | C; break;  // ADDWF
    case 8: res = f; break;                                  // MOVF
    case 9: res = f ^ 0xff; break;                           // COMF
    case 10: res = (f + 1) & 0xff; break;                    // INCF
    case 11: res = (f - 1) & 0xff; flags = 0; break;         // DECFSZ
    case 12: res = (f >> 1) | (cpu.carry << 7); flags = C; cpu.result = f & 1; break;    // RRF
    case 13: res = ((f << 1) & 0xff) | cpu.carry; flags = C; cpu.result = f >> 7; break;  // RLF
    case 14: res = (f >> 4) | ((f & 15) << 4); flags = 0; break;   // SWAPF
    default: res = (f + 1) & 0xff; flags = 0;                // INCFSZ
  }
  if (op & 0x80) cpu.wr(a, res, flags !== 0);
  else cpu.w = res;
  if (flags === Z) cpu.flags(Z, res ? 0 : Z);
  else if (flags) cpu.flags(flags, cpu.result);
  if ((code === 11 || code === 15) && res === 0) cpu.skip();
}

// the bit-oriented ones: 01 oobb bfff ffff
function bitOp(cpu, op) {
  const a = cpu.ea(op & 0x7f), f = cpu.rd(a), bit = 1 << ((op >> 7) & 7);
  switch ((op >> 10) & 3) {
    case 0: cpu.wr(a, f & ~bit); break;                      // BCF
    case 1: cpu.wr(a, f | bit); break;                       // BSF
    case 2: if (!(f & bit)) cpu.skip(); break;               // BTFSC
    default: if (f & bit) cpu.skip();                        // BTFSS
  }
}

// the literal ones: 11 oooo kkkk kkkk
function literalOp(cpu, op) {
  const k = op & 0xff;
  switch ((op >> 8) & 15) {
    case 0: case 1: case 2: case 3: cpu.w = k; return;                          // MOVLW
    case 4: case 5: case 6: case 7: cpu.w = k; cpu.jump(cpu.pop()); return;     // RETLW
    case 8: cpu.w |= k; break;                                                  // IORLW
    case 9: cpu.w &= k; break;                                                  // ANDLW
    case 10: cpu.w ^= k; break;                                                 // XORLW
    case 11: unknown(cpu, op); return;
    case 12: case 13: cpu.w = sub(cpu, k, cpu.w); cpu.flags(Z | DC | C, cpu.result); return;   // SUBLW
    default: cpu.w = add(cpu, cpu.w, k); cpu.flags(Z | DC | C, cpu.result); return;            // ADDLW
  }
  cpu.flags(Z, cpu.w ? 0 : Z);
}

// those with no operand: 00 0000 0xxx xxxx
function controlOp(cpu, op) {
  if ((op & 0x9f) === 0) return;                             // NOP
  switch (op) {
    case 0x0008: cpu.jump(cpu.pop()); return;                // RETURN
    case 0x0009:                                             // RETFIE
      cpu.jump(cpu.pop());
      cpu.mem[INTCON] |= GIE;
      cpu.irqDirty = true;
      return;
    case 0x0063: cpu.sleep(); return;                        // SLEEP
    case 0x0064: cpu.clearWatchdog(); return;                // CLRWDT
    default:
      if (cpu.device.older && LOADS[op]) cpu.wr(LOADS[op], cpu.w);   // OPTION, TRIS
      else unknown(cpu, op);
  }
}

// OPTION (0x0062) and TRIS (0x0065 to 0x0067), an older family's: the PIC16F62XA's have them (`older`: DS40044G section 15),
// the PIC16F87XA's data sheet says not to use them (DS39582C section 15.0); the rest is no instruction
const LOADS = { 0x0062: 0x81, 0x0065: 0x85, 0x0066: 0x86 };   // (OPTION_REG, TRISA, TRISB, whatever the bank)
const OLDER = { 0x0062: 'OPTION', 0x0065: 'TRIS PORTA', 0x0066: 'TRIS PORTB', 0x0067: 'TRIS PORTC' };
function unknown(cpu, op) {
  const what = OLDER[op] && !cpu.device.older ? `${OLDER[op]} is not in the ${cpu.device.name.startsWith('PIC16F87') ? 'PIC16F87XA' : cpu.device.name}'s instruction set` : 'no instruction has this opcode';
  const h = (v, n) => v.toString(16).toUpperCase().padStart(n, '0');
  cpu.say('warning', `PC 0x${h(cpu.pc, 4)}: ${what} (0x${h(op, 4)}): done as a NOP`, `opcode-${op}`);
}
