// Test helper (not a test file): the PIC18 core's tests' harness (#5506, test/pic24-pic18-*.test.js): the 75
// instructions encoded from the data sheet's table 20-2 (DS39564C), apart from the core's own decoder, and a CPU with a
// program at a byte address, its registers set and read by name.

import { Pic18Cpu, Pic18Mcu, readConfig, DEFAULT_CONFIG, device } from '../packages/silinx-pic24/src/pic18/index.js';

// table 20-2's opcodes as it writes them: d the destination, a the access bit, b the bit, f the register (s and t MOVFF's two),
// k the literal, n the branch's offset in words, r the FSR, q the fast bit; a second word after a comma, K the bits it holds
export const TABLE = {
  ADDWF: '0010 01da ffff ffff', ADDWFC: '0010 00da ffff ffff', ANDWF: '0001 01da ffff ffff', CLRF: '0110 101a ffff ffff',
  COMF: '0001 11da ffff ffff', CPFSEQ: '0110 001a ffff ffff', CPFSGT: '0110 010a ffff ffff', CPFSLT: '0110 000a ffff ffff',
  DECF: '0000 01da ffff ffff', DECFSZ: '0010 11da ffff ffff', DCFSNZ: '0100 11da ffff ffff', INCF: '0010 10da ffff ffff',
  INCFSZ: '0011 11da ffff ffff', INFSNZ: '0100 10da ffff ffff', IORWF: '0001 00da ffff ffff', MOVF: '0101 00da ffff ffff',
  MOVFF: '1100 ssss ssss ssss, 1111 tttt tttt tttt', MOVWF: '0110 111a ffff ffff', MULWF: '0000 001a ffff ffff',
  NEGF: '0110 110a ffff ffff', RLCF: '0011 01da ffff ffff', RLNCF: '0100 01da ffff ffff', RRCF: '0011 00da ffff ffff',
  RRNCF: '0100 00da ffff ffff', SETF: '0110 100a ffff ffff', SUBFWB: '0101 01da ffff ffff', SUBWF: '0101 11da ffff ffff',
  SUBWFB: '0101 10da ffff ffff', SWAPF: '0011 10da ffff ffff', TSTFSZ: '0110 011a ffff ffff', XORWF: '0001 10da ffff ffff',
  BCF: '1001 bbba ffff ffff', BSF: '1000 bbba ffff ffff', BTFSC: '1011 bbba ffff ffff', BTFSS: '1010 bbba ffff ffff',
  BTG: '0111 bbba ffff ffff',
  BC: '1110 0010 nnnn nnnn', BN: '1110 0110 nnnn nnnn', BNC: '1110 0011 nnnn nnnn', BNN: '1110 0111 nnnn nnnn',
  BNOV: '1110 0101 nnnn nnnn', BNZ: '1110 0001 nnnn nnnn', BOV: '1110 0100 nnnn nnnn', BRA: '1101 0nnn nnnn nnnn',
  BZ: '1110 0000 nnnn nnnn', CALL: '1110 110q kkkk kkkk, 1111 KKKK KKKK KKKK', CLRWDT: '0000 0000 0000 0100',
  DAW: '0000 0000 0000 0111', GOTO: '1110 1111 kkkk kkkk, 1111 KKKK KKKK KKKK', NOP: '0000 0000 0000 0000',
  POP: '0000 0000 0000 0110', PUSH: '0000 0000 0000 0101', RCALL: '1101 1nnn nnnn nnnn', RESET: '0000 0000 1111 1111',
  RETFIE: '0000 0000 0001 000q', RETURN: '0000 0000 0001 001q', SLEEP: '0000 0000 0000 0011',
  ADDLW: '0000 1111 kkkk kkkk', ANDLW: '0000 1011 kkkk kkkk', IORLW: '0000 1001 kkkk kkkk',
  LFSR: '1110 1110 00rr KKKK, 1111 0000 kkkk kkkk', MOVLB: '0000 0001 0000 kkkk', MOVLW: '0000 1110 kkkk kkkk',
  MULLW: '0000 1101 kkkk kkkk', RETLW: '0000 1100 kkkk kkkk', SUBLW: '0000 1000 kkkk kkkk', XORLW: '0000 1010 kkkk kkkk',
  'TBLRD*': '0000 0000 0000 1000', 'TBLRD*+': '0000 0000 0000 1001', 'TBLRD*-': '0000 0000 0000 1010', 'TBLRD+*': '0000 0000 0000 1011',
  'TBLWT*': '0000 0000 0000 1100', 'TBLWT*+': '0000 0000 0000 1101', 'TBLWT*-': '0000 0000 0000 1110', 'TBLWT+*': '0000 0000 0000 1111',
};

const ORDER = 'sfrtdbknaq';   // (the order the assembler takes them in: f, d, a; f, b, a; k, s; r, k; the source, the destination)
/** An instruction's words: op('ADDWF', 0x20, 1, 0): f, d, a; op('CALL', 0x1234, 1): a byte address, s; op('BZ', -3): the
 *  offset in words. The operands left out are 0. */
export function op(name, ...args) {
  const text = TABLE[name].replace(/ /g, ''), low = text.split('k').length - 1;
  const fields = [...new Set(text.replace(/[01,K]/g, ''))].sort((x, y) => ORDER.indexOf(x) - ORDER.indexOf(y));
  if (args.length > fields.length) throw new Error(`${name}: ${fields.length} operands, not ${args.length}`);
  const value = Object.fromEntries(fields.map((f, i) => [f, args[i] ?? 0]));
  if (name === 'CALL' || name === 'GOTO') value.k /= 2;
  value.K = Math.floor((value.k ?? 0) / 2 ** low);
  const left = Object.fromEntries([...fields, 'K'].map((f) => [f, text.split(f).length - 1]));
  return text.split(',').map((bits) => [...bits].reduce((w, c) => w * 2 + (c in left ? (value[c] >> --left[c]) & 1 : +c), 0));
}

/** A program's words: a list of [name, …operands] (or words). */
export const words = (lines) => lines.flatMap((l) => (Array.isArray(l) ? op(...l) : [l]));

/** A CPU with programs placed: { byte address: [lines] } or a list (at 0); the options are Pic18Cpu's. */
export function cpuWith(at, options = {}) {
  const prog = [];
  for (const [org, lines] of Object.entries(Array.isArray(at) ? { 0: at } : at)) words(lines).forEach((w, i) => { prog[org / 2 + i] = w; });
  return new Pic18Cpu(Array.from(prog, (w) => w ?? device.ERASED), options);
}
/** Other words at a byte address of its program, to run next. */
export const put = (cpu, lines, at = 0) => { cpu.prog.set(words(lines), at / 2); cpu.pc = at; };

export const R = device.PIC18F452.names;
/** n instructions run: their cycles. */
export const steps = (cpu, n = 1) => { let c = 0; for (let i = 0; i < n; i++) c += cpu.step(); return c; };
export const texts = (cpu) => cpu.log.map((e) => `${e.kind}: ${e.text}`);

// ---- the device with its peripherals
/** The configuration bytes: HS, no watchdog, no low-voltage programming, with the bytes given: { 1: 0x26 }. */
export const configWith = (bytes = {}) => Uint8Array.from(DEFAULT_CONFIG, (v, i) => bytes[i] ?? ({ 1: 0x22, 3: 0x0e, 6: 0x81 }[i] ?? v));
/** A device with programs placed (as cpuWith's), NOPs elsewhere, and a jump back to 0x100 at the end; the options are Pic18Mcu's, bytes
 *  the configuration's. */
export function mcuWith(at = [], { bytes, ...options } = {}) {
  const prog = new Array(0x4000).fill(0);
  words([['GOTO', 0x100]]).forEach((w, i) => { prog[0x3ffe + i] = w; });
  for (const [org, lines] of Object.entries(Array.isArray(at) ? { 0: at } : at)) words(lines).forEach((w, i) => { prog[org / 2 + i] = w; });
  return new Pic18Mcu({ program: prog, config: configWith(bytes), ...options });
}
export const write = (mcu, name, v) => mcu.cpu.wr(R[name], v);
export const read = (mcu, name) => mcu.cpu.rd(R[name]);
export { readConfig };
/** The times (cycles) at which a flag is raised from now on, by its register and bit. */
export function raised(mcu, name, bit) {
  const at = [], { cpu } = mcu, set = cpu.setFlag.bind(cpu);
  cpu.setFlag = (a, bits, on = true) => { if (on && a === R[name] && bits & bit) at.push(cpu.now); set(a, bits, on); };
  return at;
}
