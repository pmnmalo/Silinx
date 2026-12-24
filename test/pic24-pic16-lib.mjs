// Test helper (not a test file): the mid-range PIC core's tests' harness (#5506, test/pic24-pic16-*.test.js): the 35
// instructions encoded from the data sheet's table 15-2 (DS39582C), apart from the core's own decoder, and a CPU with
// a program at an address, its registers set and read by name.

import { Pic16Cpu, device, writeHex } from '../packages/silinx-pic24/src/pic16/index.js';

// table 15-2's opcodes as it writes them: d the destination, b the bit, f the register, k the literal, x a don't care (0)
export const TABLE = {
  ADDWF: '00 0111 dfff ffff', ANDWF: '00 0101 dfff ffff', CLRF: '00 0001 1fff ffff', CLRW: '00 0001 0xxx xxxx',
  COMF: '00 1001 dfff ffff', DECF: '00 0011 dfff ffff', DECFSZ: '00 1011 dfff ffff', INCF: '00 1010 dfff ffff',
  INCFSZ: '00 1111 dfff ffff', IORWF: '00 0100 dfff ffff', MOVF: '00 1000 dfff ffff', MOVWF: '00 0000 1fff ffff',
  NOP: '00 0000 0xx0 0000', RLF: '00 1101 dfff ffff', RRF: '00 1100 dfff ffff', SUBWF: '00 0010 dfff ffff',
  SWAPF: '00 1110 dfff ffff', XORWF: '00 0110 dfff ffff',
  BCF: '01 00bb bfff ffff', BSF: '01 01bb bfff ffff', BTFSC: '01 10bb bfff ffff', BTFSS: '01 11bb bfff ffff',
  ADDLW: '11 111x kkkk kkkk', ANDLW: '11 1001 kkkk kkkk', CALL: '10 0kkk kkkk kkkk', CLRWDT: '00 0000 0110 0100',
  GOTO: '10 1kkk kkkk kkkk', IORLW: '11 1000 kkkk kkkk', MOVLW: '11 00xx kkkk kkkk', RETFIE: '00 0000 0000 1001',
  RETLW: '11 01xx kkkk kkkk', RETURN: '00 0000 0000 1000', SLEEP: '00 0000 0110 0011', SUBLW: '11 110x kkkk kkkk',
  XORLW: '11 1010 kkkk kkkk',
};

/** An instruction's word: op('ADDWF', 0x20, 1), its operands in the order the assembler takes them (f, d; f, b; k). */
export function op(name, ...args) {
  const bits = TABLE[name].replace(/ /g, '');
  const fields = [...new Set(bits.replace(/[01x]/g, ''))].sort((a, b) => 'fdbk'.indexOf(a) - 'fdbk'.indexOf(b));
  if (fields.length !== args.length) throw new Error(`${name}: ${fields.length} operands, not ${args.length}`);
  let word = 0;
  const left = Object.fromEntries(fields.map((f) => [f, bits.split(f).length - 1]));
  for (const c of bits) {
    word <<= 1;
    if (c === '1') word |= 1;
    else if (c in left) word |= (args[fields.indexOf(c)] >> --left[c]) & 1;
  }
  return word;
}

/** A program's words: a list of [name, …operands] (or words) from org. */
export const words = (lines) => lines.map((l) => (Array.isArray(l) ? op(...l) : l));

/** A CPU with programs placed: { org: [lines] } or a list (at 0); the options are Pic16Cpu's. */
export function cpuWith(at, options = {}) {
  const prog = [];
  for (const [org, lines] of Object.entries(Array.isArray(at) ? { 0: at } : at)) words(lines).forEach((w, i) => { prog[+org + i] = w; });
  return new Pic16Cpu(Array.from(prog, (w) => w ?? device.ERASED), options);
}

export const R = { ...device.PIC16F877A.names, INDF: 0 };
/** n instructions run: their cycles. */
export const steps = (cpu, n = 1) => { let c = 0; for (let i = 0; i < n; i++) c += cpu.step(); return c; };
export const texts = (cpu) => cpu.log.map((e) => `${e.kind}: ${e.text}`);

/** A program's .hex for the PICDEM 2 Plus: RB1 to RB3 outputs, D3 (RB1) lit, D4 (RB2) while S2 (RA4) is not pressed, D5
 *  (RB3) the top bit of the potentiometer's conversion (AN0); its buzzer (CCP1) at 1 kHz, half on (PR2 249, 1:4). */
export const picdemHex = () => writeHex({ 0: words([['BSF', 3, 5], ['MOVLW', 0xf1], ['MOVWF', 6], ['BCF', 7, 2], ['MOVLW', 249], ['MOVWF', 0x12], ['MOVLW', 0x0e], ['MOVWF', 0x1f], ['BCF', 3, 5],
  ['MOVLW', 125], ['MOVWF', 0x15], ['MOVLW', 0x0c], ['MOVWF', 0x17], ['MOVLW', 0x05], ['MOVWF', 0x12], ['MOVLW', 0x41], ['MOVWF', 0x1f], ['BSF', 6, 1],
  ['BTFSC', 5, 4], ['BSF', 6, 2], ['BTFSS', 5, 4], ['BCF', 6, 2],
  ['MOVLW', 7], ['MOVWF', 0x21], ['DECFSZ', 0x21, 1], ['GOTO', 24], ['BSF', 0x1f, 2], ['BTFSC', 0x1f, 2], ['GOTO', 27],
  ['BTFSC', 0x1e, 7], ['BSF', 6, 3], ['BTFSS', 0x1e, 7], ['BCF', 6, 3], ['GOTO', 18]]), 0x2007: [0x3f3a] });

/** A program's .hex for the PICDEM 4, on the PIC16F628A's internal oscillator: D10 (RB5) lit, D8 (RB4) while S3 (RB0) is not
 *  pressed, the comparators' outputs (CMCON's mode 100): D12 (RB6) while R12 (RA3) is above R33 (RA0), D14 (RB7) while R15
 *  (RA2) is above R34 (RA1). */
export const picdem4Hex = () => writeHex({ 0: words([['BSF', 3, 5], ['MOVLW', 0x0f], ['MOVWF', 6], ['BCF', 3, 5], ['MOVLW', 4], ['MOVWF', 0x1f],
  ['MOVF', 0x1f, 0], ['ANDLW', 0xc0], ['MOVWF', 0x20], ['BSF', 0x20, 5], ['BTFSC', 6, 0], ['BSF', 0x20, 4], ['MOVF', 0x20, 0], ['MOVWF', 6], ['GOTO', 6]]), 0x2007: [0x3f10] });
