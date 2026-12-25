// Test helper (not a test file): the PIC32 core's tests' harness (#5506, test/pic24-pic32-*.test.js): the instructions
// encoded from tables of their bit fields, written apart from the core's own decoder, and a CPU on a small memory with a
// program in it.

import { Pic32Cpu, Bus, Pic32Mcu, writeHex } from '../packages/silinx-pic24/src/pic32/index.js';
import { IRQS } from '../packages/silinx-pic24/src/pic32/interrupts.js';

// MIPS32 release 2, each word's fields from bit 31 down: s rs, t rt, d rd, a the shift amount, i a 16-bit immediate, j a
// 26-bit one, l a select, m the EXT's and INS's size field, c a code; 0 and 1 themselves.
const R3 = (f) => `000000 sssss ttttt ddddd 00000 ${f}`, SH = (f, x = '00000') => `000000 ${x} ttttt ddddd aaaaa ${f}`;
const ST = (f, op = '000000') => `${op} sssss ttttt 00000 00000 ${f}`, I = (o) => `${o} sssss ttttt iiiiiiiiiiiiiiii`;
const B1 = (o) => `${o} sssss 00000 iiiiiiiiiiiiiiii`, RI = (f) => `000001 sssss ${f} iiiiiiiiiiiiiiii`;
export const M32 = {
  SLL: SH('000000'), SRL: SH('000010'), SRA: SH('000011'), ROTR: SH('000010', '00001'),
  SLLV: R3('000100'), SRLV: R3('000110'), SRAV: R3('000111'), ROTRV: '000000 sssss ttttt ddddd 00001 000110',
  JR: '000000 sssss 00000 00000 00000 001000', JALR: '000000 sssss 00000 ddddd 00000 001001', MOVZ: R3('001010'), MOVN: R3('001011'),
  SYSCALL: '000000 cccccccccccccccccccc 001100', BREAK: '000000 cccccccccccccccccccc 001101', SYNC: '000000 00000 00000 00000 00000 001111',
  MFHI: '000000 00000 00000 ddddd 00000 010000', MTHI: '000000 sssss 00000 00000 00000 010001', MFLO: '000000 00000 00000 ddddd 00000 010010', MTLO: '000000 sssss 00000 00000 00000 010011',
  MULT: ST('011000'), MULTU: ST('011001'), DIV: ST('011010'), DIVU: ST('011011'),
  ADD: R3('100000'), ADDU: R3('100001'), SUB: R3('100010'), SUBU: R3('100011'), AND: R3('100100'), OR: R3('100101'), XOR: R3('100110'), NOR: R3('100111'), SLT: R3('101010'), SLTU: R3('101011'),
  TGE: ST('110000'), TGEU: ST('110001'), TLT: ST('110010'), TLTU: ST('110011'), TEQ: ST('110100'), TNE: ST('110110'),
  BLTZ: RI('00000'), BGEZ: RI('00001'), BLTZL: RI('00010'), BGEZL: RI('00011'), BLTZAL: RI('10000'), BGEZAL: RI('10001'), BLTZALL: RI('10010'), BGEZALL: RI('10011'), SYNCI: RI('11111'),
  TGEI: RI('01000'), TGEIU: RI('01001'), TLTI: RI('01010'), TLTIU: RI('01011'), TEQI: RI('01100'), TNEI: RI('01110'),
  J: '000010 jjjjjjjjjjjjjjjjjjjjjjjjjj', JAL: '000011 jjjjjjjjjjjjjjjjjjjjjjjjjj', JALX: '011101 jjjjjjjjjjjjjjjjjjjjjjjjjj',
  BEQ: I('000100'), BNE: I('000101'), BLEZ: B1('000110'), BGTZ: B1('000111'), BEQL: I('010100'), BNEL: I('010101'), BLEZL: B1('010110'), BGTZL: B1('010111'),
  ADDI: I('001000'), ADDIU: I('001001'), SLTI: I('001010'), SLTIU: I('001011'), ANDI: I('001100'), ORI: I('001101'), XORI: I('001110'), LUI: '001111 00000 ttttt iiiiiiiiiiiiiiii',
  MFC0: '010000 00000 ttttt ddddd 00000 000 lll', MTC0: '010000 00100 ttttt ddddd 00000 000 lll', RDPGPR: '010000 01010 ttttt ddddd 00000 000000', WRPGPR: '010000 01110 ttttt ddddd 00000 000000',
  DI: '010000 01011 ttttt 01100 00000 000000', EI: '010000 01011 ttttt 01100 00000 100000',
  ERET: '010000 1 0000000000000000000 011000', DERET: '010000 1 0000000000000000000 011111', WAIT: '010000 1 0000000000000000000 100000',
  MADD: ST('000000', '011100'), MADDU: ST('000001', '011100'), MUL: '011100 sssss ttttt ddddd 00000 000010', MSUB: ST('000100', '011100'), MSUBU: ST('000101', '011100'),
  CLZ: '011100 sssss ttttt ddddd 00000 100000', CLO: '011100 sssss ttttt ddddd 00000 100001', SDBBP: '011100 cccccccccccccccccccc 111111',
  EXT: '011111 sssss ttttt mmmmm aaaaa 000000', INS: '011111 sssss ttttt mmmmm aaaaa 000100',
  WSBH: '011111 00000 ttttt ddddd 00010 100000', SEB: '011111 00000 ttttt ddddd 10000 100000', SEH: '011111 00000 ttttt ddddd 11000 100000', RDHWR: '011111 00000 ttttt ddddd 00000 111011',
  LB: I('100000'), LH: I('100001'), LWL: I('100010'), LW: I('100011'), LBU: I('100100'), LHU: I('100101'), LWR: I('100110'),
  SB: I('101000'), SH: I('101001'), SWL: I('101010'), SW: I('101011'), SWR: I('101110'), CACHE: I('101111'), LL: I('110000'), PREF: I('110011'), SC: I('111000'),
};

// MIPS16e: x and y the 3-bit registers, z the third, i the immediate, r and h a 32-bit register's number (MOVE's to r32 has
// its low bits first), a the shift amount.
const X = (o) => `${o} xxx iiiiiiii`, XY = (o) => `${o} xxx yyy iiiii`, RR = (f) => `11101 xxx yyy ${f}`, ONE = (y, f) => `11101 xxx ${y} ${f}`;
export const M16 = {
  ADDIUSP: X('00000'), ADDIUPC: X('00001'), B: '00010 iiiiiiiiiii', BEQZ: X('00100'), BNEZ: X('00101'),
  SLL: '00110 xxx yyy aaa 00', SRL: '00110 xxx yyy aaa 10', SRA: '00110 xxx yyy aaa 11', ADDIU3: '01000 xxx yyy 0 iiii', ADDIU: X('01001'), SLTI: X('01010'), SLTIU: X('01011'),
  BTEQZ: '01100 000 iiiiiiii', BTNEZ: '01100 001 iiiiiiii', SWRASP: '01100 010 iiiiiiii', ADJSP: '01100 011 iiiiiiii', SVRS: '01100 100 iiiiiiii', MOV32R: '01100 101 lll hh zzz', MOVR32: '01100 111 yyy rrrrr',
  LI: X('01101'), CMPI: X('01110'), LB: XY('10000'), LH: XY('10001'), LWSP: X('10010'), LW: XY('10011'), LBU: XY('10100'), LHU: XY('10101'), LWPC: X('10110'),
  SB: XY('11000'), SH: XY('11001'), SWSP: X('11010'), SW: XY('11011'), ADDU: '11100 xxx yyy zzz 01', SUBU: '11100 xxx yyy zzz 11',
  JR: ONE('000', '00000'), JRRA: '11101 000 001 00000', JALR: ONE('010', '00000'), JRC: ONE('100', '00000'), JRCRA: '11101 000 101 00000', JALRC: ONE('110', '00000'),
  SDBBP: '11101 iiiiii 00001', SLT: RR('00010'), SLTU: RR('00011'), SLLV: RR('00100'), BREAK: '11101 iiiiii 00101', SRLV: RR('00110'), SRAV: RR('00111'),
  CMP: RR('01010'), NEG: RR('01011'), AND: RR('01100'), OR: RR('01101'), XOR: RR('01110'), NOT: RR('01111'), MFHI: ONE('000', '10000'), MFLO: ONE('000', '10010'),
  ZEB: ONE('000', '10001'), ZEH: ONE('001', '10001'), SEB: ONE('100', '10001'), SEH: ONE('101', '10001'), MULT: RR('11000'), MULTU: RR('11001'), DIV: RR('11010'), DIVU: RR('11011'),
  EXTEND: '11110 iiiiiiiiiii',
};

/** An instruction's bits from its table: its fields by letter, op(M32, 'ADDU', { d: 1, s: 2, t: 3 }). */
export function op(table, name, fields = {}) {
  const bits = table[name].replace(/ /g, ''), left = {};
  for (const c of bits) if (!'01'.includes(c)) left[c] = (left[c] ?? 0) + 1;
  for (const f of Object.keys(fields)) if (!(f in left)) throw new Error(`${name} has no field ${f}`);
  let v = 0;
  for (const c of bits) v = v * 2 + (c in left ? Math.floor((fields[c] ?? 0) / 2 ** --left[c]) & 1 : +c);
  return v;
}
/** MIPS32's words and MIPS16e's halfwords, by name and fields. */
export const m32 = (name, fields) => op(M32, name, fields);
export const m16 = (name, fields) => op(M16, name, fields);
/** The number of a 3-bit register's name: r2 to r7, r16, r17. */
export const x3 = (n) => (n >= 16 ? n - 16 : n);
/** An extended instruction's two halfwords, its 16-bit immediate split as EXTEND has it. */
export const wide16 = (name, fields, imm) => [m16('EXTEND', { i: (((imm >> 5) & 63) << 5) | ((imm >> 11) & 31) }), m16(name, { ...fields, i: imm & 31 })];
/** JAL (or JALX, to MIPS32) of MIPS16e: its two halfwords, the address's bits 20-16 before its 25-21. */
export const jal16 = (target, x = 0) => { const w = (target >>> 2) & 0x3ffffff; return [(3 << 11) | (x << 10) | (((w >> 16) & 31) << 5) | (w >> 21), w & 0xffff]; };

/** Halfwords and words as bytes, little-endian: a number under 65536 in a `half` list is two bytes. */
export const bytes32 = (words) => words.flatMap((w) => [w & 0xff, (w >>> 8) & 0xff, (w >>> 16) & 0xff, w >>> 24]);
export const bytes16 = (halves) => halves.flatMap((h) => [h & 0xff, h >> 8]);

/** Where the tests' programs are: the RAM seen from kseg0. */
export const AT = 0x80001000, DATA = 0x80004000;
/** A CPU on 32 KB of RAM (its boot flash's 4 KB erased), out of its reset's error level, with { address: bytes } in it. */
export function cpuWith(at, { pc = AT, status = 0, isa = 0, boot = false, ...options } = {}) {
  const bus = new Bus();
  bus.memory('the data memory', 0, 0x8000);
  bus.memory('the boot flash', 0x1fc00000, 0x1000, { readOnly: true, fill: 0xff });
  for (const [a, data] of Object.entries(at)) bus.load(+a & 0x1fffffff, data);
  const cpu = new Pic32Cpu(bus, options);
  if (!boot) { cpu.cp0.status = status; cpu.pc = pc; cpu.isa = isa; }
  return cpu;
}
export const steps = (cpu, n) => { for (let i = 0; i < n; i++) cpu.step(); return cpu; };
export const word = (cpu, a) => cpu.bus.read(a & 0x1fffffff, 4);
export const texts = (cpu) => cpu.log.map((e) => `${e.kind}: ${e.text}`);

/** Numbers that repeat from a seed (mulberry32), 32 bits signed; corner values one time in three. */
export function random(seed) {
  const edge = [0, 1, -1, 2, 0x7fffffff, -0x80000000, 0xffff, 0x8000, 0x7fff, -0x8000, 0x80, 0xff];
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) | 0;
  };
  const value = () => { const k = next() >>> 0; return k % 3 ? next() : edge[(k >>> 8) % edge.length]; };
  value.below = (n) => (next() >>> 0) % n;
  return value;
}

// ---- the chip around the core
const FLASH = 0x9d000000;
/** The peripherals' registers seen from kseg1. */
export const SFR = 0xbf800000;
/** The configuration words of a program for the tests: the 8 MHz crystal with no PLL, PBCLK = SYSCLK, the switching on, no
 *  watchdog, no secondary oscillator. */
export const CONFIG = { DEVCFG3: 0xffffffff, DEVCFG2: 0xfff8ffd9, DEVCFG1: 0xff604d5a, DEVCFG0: 0x7ffffffb };
/** A chip whose program, at the reset's vector, is these words, then a loop; out of the boot vectors, the interrupts let in, by
 *  their vectors ({ vector: words }). */
export function chip(words = [], { vectors = {}, config = {}, ...options } = {}) {
  const c = { ...CONFIG, ...config };
  const pic = new Pic32Mcu(writeHex({ 0x1fc00000: bytes32([...words, m32('BEQ', { i: 0xffff }), 0]), 0x1fc02ff0: bytes32([c.DEVCFG3, c.DEVCFG2, c.DEVCFG1, c.DEVCFG0]),
    ...Object.fromEntries(Object.entries(vectors).map(([v, w]) => [0x1d000200 + 32 * v, bytes32(w)])) }), options);
  Object.assign(pic.cpu.cp0, { status: 1, cause: 0x800000, intctl: 32, ebase: FLASH | 0 });
  return pic;
}
/** A register's write and read as a program's, by its name (IFS0CLR too). */
export const put = (pic, name, v, size = 4, byte = 0) => pic.bus.write(0x1f800000 + pic.sfrs.offsetOf(name) + byte, size, v);
export const get = (pic, name, size = 4, byte = 0) => pic.bus.read(0x1f800000 + pic.sfrs.offsetOf(name) + byte, size);
/** A request's priority and subpriority; the same with its enable. */
export const priority = (pic, name, p, s = 0) => {
  const v = IRQS[name][1];
  put(pic, `IPC${v >> 2}CLR`, 31 << (8 * (v & 3)));
  put(pic, `IPC${v >> 2}SET`, ((p << 2) | s) << (8 * (v & 3)));
};
export const enable = (pic, name, p, s) => { const n = IRQS[name][0]; priority(pic, name, p, s); put(pic, `IEC${n >> 5}SET`, 1 << (n & 31)); };
/** SYSKEY's unlock. */
export const unlock = (pic) => { put(pic, 'SYSKEY', 0xaa996655); put(pic, 'SYSKEY', 0x556699aa); };
