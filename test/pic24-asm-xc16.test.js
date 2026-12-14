// silinx-pic24's assembler against XC16's own words (#7895): what the first XC16 oracle run (test/xc16-pic24-oracle.test.js,
// #5936) found, each source's words as XC16 2.10's xc16-as and xc16-ld (the device's .gld, --no-data-init) and
// xc16-bin2hex built them, recorded here (the words alone, nothing of Microchip's): the linker's layout (the vector
// table to 0x0FE, its __DefaultInterrupt, the program from 0x104), handle()'s jump table, the data sections' places,
// CLR / SETM WREG, tblpage() of a program label, .org and .align, and the instructions xc16-as refuses after a REPEAT.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assemble, assembleProgram, asmMessage } from '../packages/silinx-pic24/src/index.js';

const program = (body, head = []) => ['    .global __reset', ...head, '    .text', '__reset:', ...body.map((l) => `    ${l}`)];
// a linked program's words from `from` (program address), `n` of them
const words = (r, from, n) => [...r.words.slice(from / 2, from / 2 + n)];

test('#7895 the linker\'s layout: the vector table to 0x0FE, its __DefaultInterrupt (BREAK, RESET) at 0x100, the program from 0x104; the source\'s own .global one: the program from 0x100', () => {
  const r = assembleProgram(program(['mov #0x1234, w0', 'bra __reset']), { file: 'p.s' });
  assert.deepEqual([r.errors, r.warnings], [[], []]);
  assert.deepEqual(words(r, 0, 4), [0x040104, 0x000000, 0x000100, 0x000100]);   // (XC16's: GOTO 0x104, the traps' vectors)
  assert.deepEqual(words(r, 0xfc, 6), [0x000100, 0x000100, 0xda4000, 0xfe0000, 0x212340, 0x37fffe]);
  const own = assembleProgram(program(['nop', '__DefaultInterrupt:', 'reset'], ['    .global __DefaultInterrupt']), { file: 'o.s' });
  assert.deepEqual(words(own, 0, 4), [0x040100, 0x000000, 0x000102, 0x000102]);
  assert.deepEqual(words(own, 0x100, 2), [0x000000, 0xfe0000]);
});

test('#7905 handle(): XC16\'s linker\'s jump table, a GOTO each label in the order of its first handle(), before its __DefaultInterrupt; the value the label\'s own; a data label refused', () => {
  // (XC16's words of this source: the table at 0x100 (c, b, a), its __DefaultInterrupt at 0x10C, the code at 0x110)
  const r = assembleProgram(program(['mov #handle(c), w0', 'mov #handle(b), w1', 'mov #handle(a), w1', 'b: nop', 'a: nop', 'c: nop', 'bra __reset']), { file: 'h.s' });
  assert.deepEqual(r.errors, []);
  assert.deepEqual(words(r, 0, 1), [0x040110]);
  assert.deepEqual(words(r, 0x100, 12), [0x04011a, 0x000000, 0x040116, 0x000000, 0x040118, 0x000000, 0xda4000, 0xfe0000, 0x2011a0, 0x201161, 0x201181, 0x000000]);
  assert.equal(r.words[0x14 / 2], 0x00010c, 'the vectors the linker\'s __DefaultInterrupt, after the table');
  // (one entry a label, whatever its offset)
  assert.deepEqual(words(assembleProgram(program(['mov #handle(a), w0', 'mov #handle(a+2), w1', 'a: nop', 'nop', 'bra __reset'])), 0x100, 6),
    [0x04010c, 0x000000, 0xda4000, 0xfe0000, 0x2010c0, 0x2010e1]);
  // (a constant's none)
  assert.deepEqual(words(assembleProgram(program(['mov #handle(0x1234), w0', 'bra __reset'])), 0x100, 3), [0xda4000, 0xfe0000, 0x212340]);
  assert.deepEqual(assembleProgram(program(['mov #handle(v), w0', 'mov #tblpage(v), w1', 'bra __reset'], ['    .bss', 'v: .space 2']), { file: 'd.s' }).errors.map(asmMessage), [
    'd.s:6: mov #handle(v), w0: handle(v): v is in the data memory (.bss), not the program\'s',
    'd.s:7: mov #tblpage(v), w1: tblpage(v): v is in the data memory (.bss), not the program\'s']);
});

test('#7906 the data sections as XC16\'s linker places them: the near ones first, then the largest first (the source\'s order when equal), each padded to its alignment', () => {
  const at = (bss) => assemble(['.text', ...bss]).labels;
  // (XC16's map of each: its sections' addresses)
  assert.deepEqual(at(['.bss', 'a: .space 20', '.section .nbss, bss', 'b: .space 2']), { a: 0x802, b: 0x800 });
  assert.deepEqual(at(['.section .foo, bss', 'a: .space 2', '.section .bar, bss', 'b: .space 10', '.bss', 'c: .space 4']), { a: 0x80e, b: 0x800, c: 0x80a });
  assert.deepEqual(at(['.section .p, bss', 'a: .space 4', '.section .q, bss', 'b: .space 4', '.section .r, bss', 'c: .space 4']), { a: 0x800, b: 0x804, c: 0x808 });
  assert.deepEqual(at(['.section .x, bss, near', 'a: .space 2', '.section .y, bss, near', 'b: .space 6', '.section .nbss, bss', 'c: .space 4']), { a: 0x80a, b: 0x800, c: 0x806 });
  assert.deepEqual(at(['.section .x, bss', 'a: .space 3', '.section .y, bss', 'b: .space 1']), { a: 0x800, b: 0x804 });
  assert.deepEqual(at(['.bss', 'a: .space 2', '.section .n, bss, near', 'b: .space 2', '.bss', 'c: .space 6']), { a: 0x802, b: 0x800, c: 0x804 });
  // (the debugger's variables: each to the next label of its section, or its section's end)
  assert.deepEqual(assemble(['.bss', 'a: .space 2', 'c: .space 6', '.section .nbss, bss', 'b: .space 4']).data, [
    { name: 'b', addr: 0x800, size: 4 }, { name: 'a', addr: 0x804, size: 2 }, { name: 'c', addr: 0x806, size: 6 }]);
});

test('#7907 CLR WREG and SETM WREG: xc16-as\'s file-register form, its result WREG (not CLR W0\'s)', () => {
  const w = (l) => assemble([l]).words[0];
  // (xc16-as's words)
  assert.deepEqual(['clr WREG', 'clr.b WREG', 'setm WREG', 'setm.b WREG', 'clr.w WREG', 'clr w0', 'clr 0', 'clr WREG0', 'setm WREG0', 'clr WREG1'].map(w),
    [0xef0000, 0xef4000, 0xef8000, 0xefc000, 0xef0000, 0xeb0000, 0xef2000, 0xef2000, 0xefa000, 0xef2002]);
});

// (#7910: xc16-as 2.10's verdict on WREG in each place, its words or null (refused, 'Invalid operands specified'), from
// the @silinx/xc16 package's xc16-as: WREG is never a W register, Ws, Wb or Wd, as Silinx read it before (W0); it is the
// f-forms' destination, the f of CLR, SETM, CP, CPB, CP0, the bit instructions (no .C / .Z), PUSH, POP and MUL (no
// .UU…), and MOV's WREG, f and f, WREG)
const WREG_XC16 = [
  ['clr WREG', 'ef0000'],
  ['setm.b WREG', 'efc000'],
  ['cp WREG', 'e30000'],
  ['cpb WREG', 'e38000'],
  ['cp0 WREG', 'e20000'],
  ['bset WREG, #4', 'a88000'],
  ['bclr WREG, #12', 'a98001'],
  ['btg WREG, #1', 'aa2000'],
  ['btst WREG, #3', 'ab6000'],
  ['btsts WREG, #3', 'ac6000'],
  ['btss WREG, #10', 'ae4001'],
  ['btsc WREG, #0', 'af0000'],
  ['push WREG', 'f80000'],
  ['pop WREG', 'f90000'],
  ['mul WREG', 'bc0000'],
  ['mov WREG, 0x800', 'b7a800'],
  ['mov.b 0x801, WREG', 'bfc801'],
  ['inc 0x800, WREG', 'ec0800'],
  ['add 0x800, WREG', 'b40800'],
  ['sl 0x800, WREG', 'd40800'],
  ['inc WREG', null],
  ['inc WREG, WREG', null],
  ['com WREG, WREG', null],
  ['neg w1, WREG', null],
  ['add WREG', null],
  ['add WREG, #3, w4', null],
  ['add w1, WREG, w4', null],
  ['sl WREG', null],
  ['lsr WREG, #4, w3', null],
  ['clr WREG, WREG', null],
  ['mov WREG, w1', null],
  ['mov w1, WREG', null],
  ['mov WREG', null],
  ['mov.d WREG, w4', null],
  ['mov [w2], WREG', null],
  ['push.d WREG', null],
  ['repeat WREG', null],
  ['se WREG, w2', null],
  ['ze w1, WREG', null],
  ['swap WREG', null],
  ['exch WREG, w2', null],
  ['tblrdl [w1], WREG', null],
  ['mul.uu WREG, w3, w4', null],
  ['mul.uu WREG', null],
  ['mul.uu 0x800', null],
  ['div.s w2, WREG', null],
  ['retlw #1023, WREG', null],
  ['btst.z WREG, #3', null],
  ['btst.c 0x800, #3', null],
  ['btsts.z 0x800, #3', null],
  ['bset w1, WREG', null],
];

test('#7910 WREG where xc16-as takes it, its words; where it refuses it, refused', () => {
  for (const [line, want] of WREG_XC16) {
    const r = assemble([line]);
    if (want === null) assert.equal(r.errors.length, 1, `${line}: refused`);
    else assert.deepEqual([r.errors, [...r.words].map((x) => x.toString(16).padStart(6, '0')).join(' ')], [[], want], line);
  }
  // (what it says)
  const say = (l) => assemble([l]).errors.map((e) => e.message);
  assert.deepEqual(say('inc WREG'), ['inc WREG: WREG is not INC\'s f (xc16-as refuses it): INC f, WREG or INC Ws, Wd']);
  assert.deepEqual(say('mov WREG, w1'), ['mov WREG, w1: MOV: WREG only in MOV WREG, f and MOV f, WREG']);
  assert.deepEqual(say('mul.uu 0x800'), ['mul.uu 0x800: MUL.UU Wb, Ws, Wnd: no f form']);
  assert.deepEqual(say('btst.z WREG, #3'), ['btst.z WREG, #3: BTST.Z Ws, #bit4: no f form']);
});

test('#7908 tblpage() of a program label: its page with bit 8 set, as XC16\'s linker relocates it; a constant\'s its page alone', () => {
  // (XC16's words: t at 0x20104, its page 2)
  const r = assembleProgram(program(['mov #tblpage(t), w0', 'mov #tbloffset(t), w1', 'mov #tblpage(t+2), w2', '.org 0x20000', 't: .pword 1']));
  assert.deepEqual(r.errors, []);
  assert.deepEqual(words(r, 0x104, 3), [0x201020, 0x201041, 0x201022]);
  assert.deepEqual(words(assembleProgram(program(['mov #tblpage(0x12345), w2', 'mov #tbloffset(0x12345), w3', 'mov #tblpage(__reset), w4', '.word tblpage(__reset), tbloffset(__reset)'])), 0x104, 5),
    [0x200012, 0x223453, 0x201004, 0x000100, 0x000104]);
});

test('#7909 .org an offset from the section\'s start and .align, their words NOPs; the section aligned as its largest .align, its end too (XC16\'s words)', () => {
  assert.deepEqual(words(assembleProgram(program(['nop', '.org 0x10', 'reset'])), 0x104, 9),
    [0, 0, 0, 0, 0, 0, 0, 0, 0xfe0000]);
  // (an .align 8: the section from 0x108, the words between erased)
  const a = assembleProgram(program(['nop', '.align 4', 'reset', '.align 8', 'reset']));
  assert.deepEqual(words(a, 0, 1), [0x040108]);
  assert.deepEqual(words(a, 0x100, 11), [0xda4000, 0xfe0000, 0xffffff, 0xffffff, 0x000000, 0x000000, 0xfe0000, 0x000000, 0xfe0000, 0x000000, 0x000000]);
  // (the raw assembler's .org an address, from 0: the emulator's tests' and an older source's)
  assert.deepEqual([...assemble(['nop', '.org 0x4', 'reset'], { org: 0 }).words], [0, 0, 0xfe0000]);
  assert.deepEqual(assembleProgram(program(['nop', '.org 1'])).errors.map(asmMessage), [
    'line 5: .org 1: not an even address after 0x106 (an offset from the section\'s start, 0x104)']);
});

test('#7904 the instructions xc16-as refuses right after a REPEAT, its words; whatever labels, directives or sections are between', () => {
  const after = (l) => assemble(['repeat #3', l, 'nop'], { file: 'r.s' }).errors.map(asmMessage);
  const refused = ['bra 0', 'bra z, 0', 'bra w1', 'rcall 0', 'rcall w1', 'call 0', 'call w1', 'goto 0', 'goto w1', 'return', 'retfie', 'retlw #1, w0', 'repeat #1',
    'disi #1', 'lnk #8', 'ulnk', 'pwrsav #0', 'reset', 'cpseq w1, w2', 'cpsgt w1, w2', 'cpslt w1, w2', 'cpsne.b w1, w2', 'mov.d w2, w4'];
  for (const l of refused) assert.deepEqual(after(l), [`r.s:2: ${l.split(' ')[0]} cannot follow a REPEAT`], l);
  for (const l of ['btsc w1, #3', 'btss.b 0x800, #1', 'tblrdl [w1], w2', 'mov w1, w2', 'add w1, w2, w3', 'nop']) assert.deepEqual(after(l), [], l);
  assert.deepEqual(assemble(['repeat #3', 'y:', '.pword 0', '.bss', 'v: .space 2', '.text', 'repeat #2', 'nop'], { file: 'r.s' }).errors.map(asmMessage), ['r.s:7: repeat cannot follow a REPEAT']);
  assert.deepEqual(assemble(['nop', 'repeat #3']).errors, [], 'a REPEAT last');
});
