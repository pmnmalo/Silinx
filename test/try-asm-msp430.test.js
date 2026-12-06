// Try it an MSP430 LaunchPad's assembly routine and C function (#7082, #6577's for the LaunchPads): an assembly program's
// routines from its text (its code's labels, its data's left out); the routine called on the emulated MSP430 after the
// start-up code (its program built by msp430-elf-gcc's as and ld, as its Build builds it): its registers and SR's flags,
// the RAM it changed by its label, the pins, its cycles counted against TI's cycle tables; the registers' names in any
// case; the errors (no such label, before any build; a register not an input; a program that does not build; a routine
// that does not return); the node's Try it (its main.c, else its assembly); the MCP's try_routine with an MSP430's .s, .c
// and node, built here, no trust asked, the compiler's warning said.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { msp430AsmLabels } from '../core/try-asm-msp430.js';
import { tryRoutine, routinesOf, parseRegisters } from '../core/try-routine.js';
import { nodeTry } from '../core/node-try.js';
import { MSP430_GCC } from '../core/msp430-gcc-pin.js';
import { scratchEnv } from './server-helpers.js';

process.env.SILINX_MSP430_GCC_DIR ??= path.join(os.tmpdir(), 'silinx-msp430-gcc-tests', MSP430_GCC.version);
const { serverMsp430Gcc } = await import('../server/msp430-gcc.js');

// (a .s: no preprocessor, the registers' addresses by .equ)
const ASM = `; R12 + R13 into R12, kept in total; P1.0 lit
        .equ P1OUT, 0x0021
        .equ P1DIR, 0x0022
        .data
total:  .word 0
count:  .byte 0
        .section .bss
buf:    .space 8
        .text
        .global main
main:   mov.w #0x5a80, &0x0120
spin:   jmp spin
add:    add.w R13, R12
        mov.w R12, &total
        inc.b &count
        ret
lit:    bis.b #1, &P1DIR
        bis.b #1, &P1OUT
        ret
zero:   sub.w R12, R12
        ret
forever: jmp forever
`;

const build = (source, device = 'msp430g2553') => async () => (await serverMsp430Gcc({ log: () => {} })).build({ files: { 'main.s': source }, device, debug: true });

test('#7082 an MSP430 program\'s routines from its text: its code\'s labels, its data\'s left out; the registers typed', async () => {
  assert.deepEqual(msp430AsmLabels(ASM), ['main', 'spin', 'add', 'lit', 'zero', 'forever']);
  assert.deepEqual(msp430AsmLabels('a: nop\n .section .data\nb: .word 1\n .section .text.x\nc: ret\n'), ['a', 'c']);
  assert.deepEqual(await routinesOf('msp-exp430fr2433', ASM, 'n/main.s'), { routines: ['main', 'spin', 'add', 'lit', 'zero', 'forever'], registers: Array.from({ length: 12 }, (_, i) => `R${i + 4}`), example: 'R12=5 R13=0x1F' });
  assert.deepEqual(parseRegisters('R12=5, r13=0x1F'), { regs: { r12: 5, r13: 31 } });
});

// a .S (#7432): msp430-elf-gcc's preprocessed assembly, <msp430.h>'s names, its #defines, a macro, C comments
const DOT_S = `#include <msp430.h>
#define LED BIT0   /* D1 */
#define DELAY 3
/* a comment's
   fake: label */
        .macro  pause n
wait:   dec.w   \\n
        jnz     wait
        .endm
        .section .data
count:  .word 0
        .section .text,"ax",@progbits
        .global main
main:   mov.w   #WDTPW|WDTHOLD, &WDTCTL
hold:   jmp     hold
on:     bis.b   #LED, &P1DIR        ; the LED's pin an output
        bis.b   #LED, &P1OUT
        mov.w   #DELAY, R12
        inc.w   &count
        ret
#ifdef __MSP430G2553__
off:    bic.b   #LED, &P1OUT
        ret
#endif
`;

test('#7432 a .S\'s routines: its code\'s labels, not its preprocessor\'s lines, its macros\' nor its comments\'; built and called', { timeout: 120000 }, async () => {
  assert.deepEqual(msp430AsmLabels(DOT_S), ['main', 'hold', 'on', 'off']);
  assert.deepEqual(msp430AsmLabels('#define X 1\nX: nop\n/* y: */ z: ret\n'), ['z']);
  const r = await tryRoutine({ board: 'msp-exp430g2et', source: DOT_S, file: 'g2et/main.S', label: 'on', regs: {}, build: async () => (await serverMsp430Gcc({ log: () => {} })).build({ files: { 'main.S': DOT_S }, device: 'msp430g2553', debug: true }) });
  assert.equal(r.error, undefined, r.error);
  assert.deepEqual([r.returned, r.regs.R12, r.memory, r.pins, r.warnings], [true, [0, 3], [{ addr: 0x200, before: 0, after: 1 }], [{ pin: 'P1.0', before: null, after: 1 }], []]);
});

test('#7082 a routine called on the emulated MSP430: its registers, SR\'s flags, the RAM by its labels, its cycles; the pins', { timeout: 120000 }, async () => {
  const r = await tryRoutine({ board: 'msp-exp430g2et', source: ASM, file: 'g2et/main.s', label: 'add', regs: { r12: 0xfff0, R13: 0x20 }, build: build(ASM) });
  assert.equal(r.error, undefined, r.error);
  // (ADD Rn, Rm 1; MOV Rn, &abs 4; INC.B &abs 4; RET 3: SLAU144 table 3-16, 3-15)
  assert.deepEqual([r.returned, r.cycles], [true, 12]);
  // (the flags INC.B's, its last; count's label a word, up to buf's in .bss)
  assert.deepEqual(r.lines, ['add returned after 12 cycle(s).', 'Registers changed: R12 0xFFF0 → 0x0010.', 'Flags: V=0 N=0 Z=0 C=0.',
    'Memory changed: total+0 0x00 → 0x10, count+0 0x00 → 0x01.', 'Pins changed: none.']);
  assert.deepEqual(r.warnings, []);
  const p = await tryRoutine({ board: 'msp-exp430g2et', source: ASM, file: 'g2et/main.s', label: 'lit', build: build(ASM) });
  // (BIS leaves the flags as they were: the start-up code's)
  assert.deepEqual(p.lines.slice(2), ['Flags: V=0 N=0 Z=1 C=1.', 'Memory changed: none.', 'Pins changed: P1.0 z → 1.']);
  // (Z and C set: R12 - R12; on the FR2433, its MSP430X)
  const z = await tryRoutine({ board: 'msp-exp430fr2433', source: ASM, file: 'fr2433/main.s', label: 'zero', regs: { R12: 7 }, build: build(ASM, 'msp430fr2433') });
  assert.deepEqual(z.lines.slice(0, 3), [`zero returned after ${z.cycles} cycle(s).`, 'Registers changed: R12 0x0007 → 0x0000.', 'Flags: V=0 N=0 Z=1 C=1.']);
});

test('#7082 errors: no such label (no build), a register not an input, a program that does not build, a routine that does not return', { timeout: 120000 }, async () => {
  let built = 0;
  const counted = async () => { built++; return build(ASM)(); };
  const no = await tryRoutine({ board: 'msp-exp430g2et', source: ASM, file: 'g2et/main.s', label: 'total', build: counted });
  assert.deepEqual([no, built], [{ error: 'no routine \'total\' in g2et/main.s (its labels: main, spin, add, lit, zero, forever)' }, 0]);
  assert.deepEqual(await tryRoutine({ board: 'msp-exp430g2et', source: ASM, label: 'add', regs: { R3: 1 }, build: counted }), { error: 'R3: not an input register (R4..R15)' });
  assert.deepEqual(await tryRoutine({ board: 'msp-exp430g2et', source: ASM, label: 'add', regs: { R12: 0x10000 }, build: counted }), { error: 'R12: from 0 to 65535' });
  const bad = ASM.replace('add.w R13, R12', 'addx.q R13');
  const e = await tryRoutine({ board: 'msp-exp430g2et', source: bad, file: 'g2et/main.s', label: 'add', build: build(bad) });
  assert.match(e.error, /^g2et\/main\.s does not build: .*[Ee]rror/);
  const f = await tryRoutine({ board: 'msp-exp430g2et', source: ASM, file: 'g2et/main.s', label: 'forever', maxCycles: 1000, build: build(ASM) });
  assert.equal(f.lines[0], `forever did not return within ${f.cycles} cycles: stopped.`);
  assert.ok(f.cycles >= 1000 && f.cycles < 1010);
});

test('#7082 the node\'s Try it: its main.c, else its first .c, else its assembly', () => {
  const N = { id: 'g2et', kind: 'mcu', board: 'msp-exp430g2et', firmware: 'g2et/g2et.hex' };
  assert.deepEqual(nodeTry(N, ['g2et/led.c', 'g2et/main.c', 'g2et/g2et.hex'], {}), { file: 'g2et/main.c', how: 'program' });
  assert.deepEqual(nodeTry(N, ['g2et/led.c', 'g2et/sub.s'], {}), { file: 'g2et/led.c', how: 'program' });
  assert.deepEqual(nodeTry(N, ['g2et/sub.s', 'g2et/g2et.hex'], {}), { file: 'g2et/sub.s', how: 'program' });
});

let tmp;
before(async () => { tmp = await scratchEnv('silinx-try-msp430-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const C = `#include <msp430.h>
volatile unsigned total;
int add(int a, int b) { total += a; return a + b; }
void led(int on) { P1DIR |= BIT0; if (on) P1OUT |= BIT0; else P1OUT &= ~BIT0; }
int main(void) { WDTCTL = WDTPW | WDTHOLD; for (;;) ; }
`;

test('#7082 the MCP: try_routine with an MSP430\'s .c, its node and its .s; built by msp430-elf-gcc here, no trust asked; the compiler\'s warning said', { timeout: 300000 }, async () => {
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  let id = 0;
  const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; return { text: r.content[0].text, data: r.structuredContent, isError: r.isError }; };
  const lines = t => t.split('\n').filter(l => !/^\[End of untrusted/.test(l));
  assert.equal((await call('new_project', { name: 'mt', board: 'msp-exp430g2et' })).isError, false);
  await P.writeFile('mt', 'g2et/main.c', C);
  const r = await call('try_routine', { project: 'mt', file: 'g2et/main.c', routine: 'add', arguments: [200, 100] });
  assert.equal(r.isError, false, r.text);
  assert.deepEqual(lines(r.text), [`add(200, 100) returned 300 after ${r.data.cycles} cycle(s).`, 'Globals changed: total 0 → 200.', 'Pins changed: none.']);
  assert.deepEqual([r.data.node, r.data.result, r.data.returned, r.data.warnings], ['g2et', 300, true, []]);
  const n = await call('try_routine', { project: 'mt', node: 'g2et', routine: 'led', arguments: [1] });
  assert.equal(n.isError, false, n.text);
  assert.equal(lines(n.text)[2], 'Pins changed: P1.0 z → 1.');
  const e = await call('try_routine', { project: 'mt', file: 'g2et/main.c', routine: 'add', arguments: [1] });
  assert.deepEqual([e.isError, e.text], [true, 'try_routine: add takes 2 argument(s) (int a, int b), not 1']);
  // (an assembly routine of the node's .s, built with its main.c as its Build builds them: no main of its own)
  await P.writeFile('mt', 'g2et/sub.s', ASM.replace(/\s+\.global main\nmain:.*\nspin:.*\n/, '\n'));
  const a = await call('try_routine', { project: 'mt', file: 'g2et/sub.s', routine: 'add', registers: { R12: 2, R13: 3 } });
  assert.equal(a.isError, false, a.text);
  assert.deepEqual(lines(a.text), ['add returned after 12 cycle(s).', 'Registers changed: R12 0x0002 → 0x0005.', 'Flags: V=0 N=0 Z=0 C=0.',
    'Memory changed: total+0 0x00 → 0x05, count+0 0x00 → 0x01.', 'Pins changed: none.']);
  assert.deepEqual([a.data.node, a.data.returned], ['g2et', true]);
  // (a warning of the compiler's: said after the lines)
  await P.writeFile('mt', 'g2et/main.c', `#warning check me\n${C}`);
  const w = await call('try_routine', { project: 'mt', file: 'g2et/main.c', routine: 'add', arguments: [1, 2] });
  assert.equal(w.isError, false, w.text);
  assert.deepEqual(w.data.warnings, ['WARNING: g2et/main.c:1:2: #warning check me [-Wcpp]']);
  assert.equal(lines(w.text)[3], 'WARNING: g2et/main.c:1:2: #warning check me [-Wcpp]');
});
