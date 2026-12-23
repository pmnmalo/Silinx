// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The text editor's vocabulary (#6488): the words a language and its device know, for the editor's completion and its
// hover: an AVR's assembly (its instructions, directives, registers r0..r31, the ATmega328P's I/O registers, bits and
// vectors), a PIC24's (its instructions, directives, W0..W15, the PIC24FJ1024GB610's SFRs, bits and vectors), C and C++
// (C's keywords and types, the node's processor's registers and bits: avr-libc's names, XC16's). Each word { label, type
// (instruction, directive, register, bit, vector, keyword, type), detail (its address, its number) }. Loaded with the
// editor (web/js/editor-words.js), not at the page's start. Isomorphic module.
import { MNEMONICS as AVR_MNEMONICS } from './avr-asm.js';
import { REGISTERS as AVR_REGISTERS, BITS as AVR_BITS, VECTORS as AVR_VECTORS } from './avr-m328p.js';
import { MNEMONICS as PIC_MNEMONICS } from '../packages/silinx-pic24/src/asm.js';
import { REGISTERS as PIC_REGISTERS, BITS as PIC_BITS, VECTORS as PIC_VECTORS } from '../packages/silinx-pic24/src/gb610-names.js';
import { MNEMONICS as MSP430_MNEMONICS } from '../packages/silinx-msp430/src/asm.js';

const hex = (n, w = 2) => `0x${n.toString(16).padStart(w, '0')}`;
const words = (s) => s.trim().split(/\s+/);
const of = (list, type, detail = () => '') => list.map((label) => ({ label, type, detail: detail(label) }));
const entries = (obj, type, detail) => Object.entries(obj).map(([label, v]) => ({ label, type, detail: detail(v) }));

// an AVR's I/O register: its I/O address (in, out, sbi…) and its data address (lds, sts, C's), or its data address only
const avrRegister = (a) => (a < 0x40 ? `I/O ${hex(a)} · data ${hex(a + 0x20)}` : `data ${hex(a)}`);
const C_KEYWORDS = words(`auto break case char const continue default do double else enum extern float for goto if inline int long
  register restrict return short signed sizeof static struct switch typedef union unsigned void volatile while bool true false`);
const CPP_KEYWORDS = words('class namespace new delete public private protected template typename this virtual override nullptr operator using');
const C_TYPES = words('uint8_t int8_t uint16_t int16_t uint32_t int32_t uint64_t int64_t size_t');
const AVR_DIRECTIVES = words('.include .device .equ .set .def .undef .org .cseg .dseg .eseg .db .dw .byte .list .nolist .exit');
const PIC_DIRECTIVES = words('.include .global .equ .set .org .section .text .data .bss .word .pword .space .skip .align .end');
// (msp430-elf-as's, #6648)
const MSP430_DIRECTIVES = words('.include .global .equ .set .org .section .text .data .bss .byte .word .long .space .skip .align .balign .end .type .size');

const avrAsm = () => [
  ...of(AVR_MNEMONICS, 'instruction'), ...of(AVR_DIRECTIVES, 'directive'),
  ...of(Array.from({ length: 32 }, (_, i) => `r${i}`), 'register', (r) => `r${r.slice(1)}`),
  ...entries(AVR_REGISTERS, 'register', avrRegister), ...entries(AVR_BITS, 'bit', (b) => `bit ${b}`),
  ...entries(AVR_VECTORS, 'vector', (a) => `vector ${hex(a)}`),
];
const picAsm = () => [
  ...of(PIC_MNEMONICS.map((m) => m.toLowerCase()), 'instruction'), ...of(PIC_DIRECTIVES, 'directive'),
  ...of(Array.from({ length: 16 }, (_, i) => `W${i}`), 'register', (w) => w),
  ...entries(PIC_REGISTERS, 'register', (a) => `SFR ${hex(a, 4)}`), ...entries(PIC_BITS, 'bit', (b) => `bit ${b}`),
  ...entries(PIC_VECTORS, 'vector', (a) => `vector ${hex(a, 4)}`),
];
// C's: its keywords and types; an AVR's registers and bits (avr-libc's names), a PIC24's (XC16's: REGbits too, and its
// interrupts' functions, _T1Interrupt)
const cWords = (cpp, cpu) => [
  ...of(cpp ? [...C_KEYWORDS, ...CPP_KEYWORDS] : C_KEYWORDS, 'keyword'), ...of(C_TYPES, 'type'),
  ...(cpu === 'avr' ? [...entries(AVR_REGISTERS, 'register', avrRegister), ...entries(AVR_BITS, 'bit', (b) => `bit ${b}`)] : []),
  ...(cpu === 'pic24' ? [...entries(PIC_REGISTERS, 'register', (a) => `SFR ${hex(a, 4)}`), ...entries(PIC_BITS, 'bit', (b) => `bit ${b}`),
    ...Object.entries(PIC_REGISTERS).filter(([k]) => !/^WREG/.test(k)).map(([k, a]) => ({ label: `${k}bits`, type: 'register', detail: `SFR ${hex(a, 4)}` })),
    ...entries(Object.fromEntries(Object.entries(PIC_VECTORS).map(([k, v]) => [k.slice(1), v])), 'vector', (a) => `vector ${hex(a, 4)}`)] : []),
];

const VOCABULARIES = {
  'asm-avr': () => avrAsm(), 'asm-avr-gnu': () => avrAsm(), 'asm-pic24': () => picAsm(),
  // (an MSP430's: its instructions (silinx-msp430's), msp430-elf-as's directives, R0..R15, #6648)
  'asm-msp430': () => [...of(MSP430_MNEMONICS.map((m) => m.toLowerCase()), 'instruction'), ...of(MSP430_DIRECTIVES, 'directive'),
    ...of(Array.from({ length: 16 }, (_, i) => `R${i}`), 'register', (r) => r)],
  c: (cpu) => cWords(false, cpu), cpp: (cpu) => cWords(true, cpu), arduino: (cpu) => cWords(true, cpu ?? 'avr'),
};
const made = new Map();

/** The vocabulary of the language `syntax` (core/editor-langs.js's) for the processor `cpu` ('avr', 'pic24', 'ps', or
 *  null): [{ label, type, detail }], each label once; [] for a language with none here. */
export function vocabularyOf(syntax, cpu = null) {
  const key = `${syntax}:${cpu ?? ''}`;
  if (!made.has(key)) {
    const seen = new Set(), list = [];
    for (const w of VOCABULARIES[syntax]?.(cpu) ?? []) if (!seen.has(w.label)) { seen.add(w.label); list.push(w); }
    made.set(key, list);
  }
  return made.get(key);
}

// The operand that is a register's address, by instruction (#6572): its place among the operands, and the registers it takes.
// An AVR's: in's second and out's first any I/O address, sbi's, cbi's, sbic's and sbis's first the lower 32, lds's second
// and sts's first any register's data address
const io = (a) => a < 0x40, ioBits = (a) => a < 0x20, any = () => true;
const AVR_OPERANDS = { in: [1, io], out: [0, io], sbi: [0, ioBits], cbi: [0, ioBits], sbic: [0, ioBits], sbis: [0, ioBits], lds: [1, any], sts: [0, any] };
// a PIC24's: the first operand (f) of these; mov's either one
const PIC_FILE = new Set(words(`add addc sub subb and xor ior subr subbr inc inc2 dec dec2 neg com clr setm sl lsr asr rlc rlnc rrc rrnc
  cp cpb cp0 bset bclr btg btst btsts btss btsc push pop mul mov`));

/** Which words come first at an operand of the assembly `syntax` (#6572), its line's text before the word `before`: a test of
 *  a vocabulary's word, true for a register the operand takes (`out `: the I/O registers; `bset `: the SFRs), or null where
 *  no register's address is expected (another instruction, a register's or a bit's place, an immediate `#`). */
export function firstWords(syntax, before) {
  const avr = syntax === 'asm-avr' || syntax === 'asm-avr-gnu';
  if (!avr && syntax !== 'asm-pic24') return null;
  const m = /^\s*(?:[\w.$]+:\s*)*([a-z]\w*)((?:\.[a-z]+)*)\s+(.*)$/i.exec(before);
  if (!m) return null;
  const name = m[1].toLowerCase(), operands = m[3].split(','), at = operands.length - 1;
  if (avr) {
    const o = !m[2] && Object.hasOwn(AVR_OPERANDS, name) ? AVR_OPERANDS[name] : null;
    return o?.[0] === at ? (w) => w.type === 'register' && Object.hasOwn(AVR_REGISTERS, w.label) && o[1](AVR_REGISTERS[w.label]) : null;
  }
  if (!PIC_FILE.has(name) || at > (name === 'mov' ? 1 : 0) || /[#[]/.test(operands[at])) return null;
  return (w) => w.type === 'register' && Object.hasOwn(PIC_REGISTERS, w.label);
}

/** The word `word`'s entry in the vocabulary of `syntax` and `cpu` (an assembly's: its case aside), or null. */
export function wordInfo(word, syntax, cpu = null) {
  const list = vocabularyOf(syntax, cpu), asm = syntax.startsWith('asm-');
  return list.find((w) => w.label === word) ?? (asm ? list.find((w) => w.label.toLowerCase() === String(word).toLowerCase()) : null) ?? null;
}
