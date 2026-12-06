// Try it an STM32's assembly routine (#7288, #7081's for its .s): an assembly program's routines from its text (its code's
// labels, its data's left out; a .S's preprocessor lines, #defined names and macros left out); the routine called on the
// emulated STM32 after the start-up code (the node's program built by clang and ld.lld, as its Build builds it, its
// sections all kept): its registers r0..r12 and xPSR's flags against the ARM's arithmetic, the SRAM it changed by its label
// (its stack's left out: a routine that pushes and pops), a pin (LD2's PA5), its cycles; the registers' names in any case;
// the errors (no such label, before any build; a register not an input, or past 32 bits; a program that does not build; a
// routine that does not return); the MCP's try_routine with an STM32's .s and a .S, built here, no trust asked.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { stm32AsmLabels, buildStm32Asm } from '../core/try-asm-stm32.js';
import { tryRoutine, routinesOf } from '../core/try-routine.js';
import { nodeStm32 } from '../core/system-plan.js';
import { clangRun } from './stm32-lib.mjs';
import { scratchEnv } from './server-helpers.js';

const ASM = `@ r0 + r1 into r0, kept in total; LD2 (PA5) lit
        .syntax unified
        .thumb
        .data
total:  .word 0
count:  .byte 0
        .bss
buf:    .space 8
        .text
        .global add
        .thumb_func
add:    adds  r0, r0, r1
        ldr   r2, =total
        str   r0, [r2]
        ldr   r2, =count
        ldrb  r3, [r2]
        adds  r3, #1
        strb  r3, [r2]
        bx    lr
zero:   subs  r0, r0, r0      @ Z set
        bx    lr
plus:   adds  r0, r0, r1      @ its flags the sum's
        bx    lr
sum3:   push  {r4, lr}        // its stack's bytes not said
        mov   r4, r2
        adds  r0, r0, r1
        adds  r0, r0, r4
        pop   {r4, pc}
lit:    ldr   r0, =0x40023830 @ RCC->AHB1ENR: GPIOA's clock
        ldr   r1, [r0]
        orrs  r1, r1, #1
        str   r1, [r0]
        ldr   r0, =0x40020000 @ GPIOA->MODER: PA5 an output
        ldr   r1, [r0]
        bic   r1, r1, #0xc00
        orr   r1, r1, #0x400
        str   r1, [r0]
        movs  r1, #0x20
        str   r1, [r0, #0x14] @ GPIOA->ODR
        bx    lr
forever: b    forever
        .ltorg
`;
const MAIN = 'int main(void) { for (;;) ; }\n';
const NODE = { id: 'nucleo', kind: 'mcu', board: 'nucleo-f401re', firmware: 'nucleo/nucleo.hex' };

/** The routine `label` of `asm` (the node's sub.s, beside MAIN) tried with `regs`. */
function tryIt(label, regs = {}, { asm = ASM, name = 'sub.s', main = MAIN, maxCycles } = {}) {
  const texts = { 'nucleo/main.c': main, [`nucleo/${name}`]: asm };
  const prog = nodeStm32(NODE, Object.keys(texts));
  const build = () => buildStm32Asm(NODE, prog, async f => texts[f], clangRun);
  return tryRoutine({ board: 'nucleo-f401re', source: asm, file: `nucleo/${name}`, label, regs, build, ...(maxCycles ? { maxCycles } : {}) });
}

test('#7288 an STM32 program\'s routines from its text: its code\'s labels, its data\'s left out; a .S\'s preprocessor and macros', async () => {
  assert.deepEqual(stm32AsmLabels(ASM), ['add', 'zero', 'plus', 'sum3', 'lit', 'forever']);
  assert.deepEqual(stm32AsmLabels('a: nop\n .section .rodata\nb: .word 1\n .section .text.x,"ax",%progbits\nc: bx lr\n'), ['a', 'c']);
  assert.deepEqual(stm32AsmLabels('#include "stm32.h"\n#define LED 5\nLED: nop\n/* x:\n y: */\n .macro m\nw: nop\n .endm\nf: bx lr @ g:\n'), ['f']);
  assert.deepEqual(await routinesOf('nucleo-f401re', ASM, 'nucleo/sub.s'), { routines: ['add', 'zero', 'plus', 'sum3', 'lit', 'forever'], registers: Array.from({ length: 13 }, (_, i) => `r${i}`), example: 'r0=5 r1=0x1F' });
});

test('#7288 a routine called after the start-up code: its registers and flags against the ARM\'s arithmetic, the SRAM by its labels, its stack left out, a pin, its cycles', { timeout: 300000 }, async () => {
  const add = await tryIt('add', { r0: 200, R1: 100 });
  assert.equal(add.error, undefined, add.error);
  assert.deepEqual([add.returned, add.regs.r0, add.regs.r1, add.flags, add.warnings], [true, [200, 300], [100, 100], { N: 0, Z: 0, C: 0, V: 0 }, []]);
  assert.deepEqual(add.memory.map(m => [m.addr >= 0x20000000, m.before, m.after]), [[true, 0x00, 0x2c], [true, 0x00, 0x01], [true, 0, 1]]);
  assert.deepEqual(add.lines.slice(1), [
    `Registers changed: r0 0x000000C8 → 0x0000012C, r2 ${add.regs.r2.map(v => `0x${v.toString(16).toUpperCase().padStart(8, '0')}`).join(' → ')}, r3 ${add.regs.r3.map(v => `0x${v.toString(16).toUpperCase().padStart(8, '0')}`).join(' → ')}.`,
    'Flags: N=0 Z=0 C=0 V=0.',
    'Memory changed: total+0 0x00 → 0x2C, total+1 0x00 → 0x01, count+0 0x00 → 0x01.',   // (an assembly label's bytes to the next label's)
    'Pins changed: none.',
  ]);
  assert.match(add.lines[0], /^add returned after \d+ cycle\(s\)\.$/);
  // (the carry and the zero of a 32-bit sum: 0xFFFFFFFF + 1; the overflow of 0x7FFFFFFF + 1, negative)
  assert.deepEqual((await tryIt('plus', { r0: 0xffffffff, r1: 1 })).flags, { N: 0, Z: 1, C: 1, V: 0 });
  assert.deepEqual((await tryIt('plus', { r0: 0x7fffffff, r1: 1 })).flags, { N: 1, Z: 0, C: 0, V: 1 });
  const zero = await tryIt('zero', { r0: 7 });
  assert.deepEqual([zero.regs.r0, zero.flags, zero.memory], [[7, 0], { N: 0, Z: 1, C: 1, V: 0 }, []]);
  // (SUBS 1 cycle, BX LR 1 + the pipeline's refill)
  assert.ok(zero.cycles >= 2 && zero.cycles <= 4, String(zero.cycles));
  // a routine that pushes r4 and LR and pops them into PC: returned, r4 kept, its stack's bytes not said
  const sum3 = await tryIt('sum3', { r0: 1, r1: 2, r2: 3, r4: 9 });
  assert.deepEqual([sum3.returned, sum3.regs.r0, sum3.regs.r4, sum3.memory], [true, [1, 6], [9, 9], []]);
  const lit = await tryIt('lit');
  assert.deepEqual([lit.returned, lit.pins, lit.lines[4]], [true, [{ pin: 'PA5', before: null, after: 1 }], 'Pins changed: PA5 z → 1.']);
  const f = await tryIt('forever', {}, { maxCycles: 2000 });
  assert.equal(f.returned, false);
  assert.match(f.lines[0], /^forever did not return within \d+ cycles: stopped\.$/);
});

test('#7288 errors: no such label (no build), a register not an input or past 32 bits, a program that does not build', { timeout: 120000 }, async () => {
  let built = false;
  const r = await tryRoutine({ board: 'bluepill', source: ASM, file: 'n/sub.s', label: 'nope', build: async () => { built = true; return { ok: false, log: '' }; } });
  assert.deepEqual([r, built], [{ error: 'no routine \'nope\' in n/sub.s (its labels: add, zero, plus, sum3, lit, forever)' }, false]);
  assert.deepEqual(await tryRoutine({ board: 'bluepill', source: ASM, label: 'add', regs: { r13: 1 } }), { error: 'r13: not an input register (r0..r12)' });
  assert.deepEqual(await tryRoutine({ board: 'bluepill', source: ASM, label: 'add', regs: { r0: 2 ** 32 } }), { error: 'r0: from 0 to 4294967295' });
  const bad = await tryIt('add', {}, { asm: ASM.replace('adds  r0, r0, r1', 'addz  r0, r0, r1') });
  assert.match(bad.error, /^nucleo\/sub\.s does not build: ERROR: nucleo\/sub\.s:12:\d+: invalid instruction/);
  assert.deepEqual(await tryRoutine({ board: 'basys2', source: ASM, label: 'add' }), { error: 'a routine is tried on an Arduino\'s, a PIC24\'s, an MSP430\'s or an STM32\'s assembly program (not basys2)' });
});

let tmp;
before(async () => { tmp = await scratchEnv('silinx-try-asm-stm32-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#7288 the MCP: try_routine with an STM32\'s .s and .S, built by clang here, no trust asked', { timeout: 300000 }, async () => {
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  let id = 0;
  const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; return { text: r.content[0].text, data: r.structuredContent, isError: r.isError }; };
  assert.equal((await call('new_project', { name: 'sa', board: 'nucleo-f401re' })).isError, false);
  await P.writeFile('sa', 'nucleo/main.c', MAIN);
  await P.writeFile('sa', 'nucleo/sub.s', ASM);
  const r = await call('try_routine', { project: 'sa', file: 'nucleo/sub.s', routine: 'zero', registers: { r0: 5 } });
  assert.equal(r.isError, false, r.text);
  assert.deepEqual(r.text.split('\n').slice(1), ['Registers changed: r0 0x00000005 → 0x00000000.', 'Flags: N=0 Z=1 C=1 V=0.', 'Memory changed: none.', 'Pins changed: none.']);
  assert.deepEqual([r.data.node, r.data.returned, r.data.warnings], ['nucleo', true, []]);
  const e = await call('try_routine', { project: 'sa', file: 'nucleo/sub.s', routine: 'zero', registers: { r15: 5 } });
  assert.deepEqual([e.isError, e.text], [true, 'try_routine: r15: not an input register (r0..r12)']);
  // a .S: clang's preprocessor, its #defined names
  await P.writeFile('sa', 'nucleo/led.S', '#define BIT 5\n        .syntax unified\n        .thumb\n        .text\nbit:    movs r0, #(1 << BIT)\n        bx lr\n');
  const s = await call('try_routine', { project: 'sa', file: 'nucleo/led.S', routine: 'bit' });
  assert.equal(s.isError, false, s.text);
  assert.match(s.text.split('\n')[1], /^Registers changed: r0 0x[0-9A-F]{8} → 0x00000020\.$/);   // (r0 as main left it)
});
