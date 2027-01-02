// A PIC32's assembly (#12186): a program of assembly alone built by GNU as and ld (@silinx/mips-gcc) as its Build builds it, no
// warning, its settings a .c's, run on the board; C and assembly (.s, .S, New Source's) together; its errors by the
// project's file and line. Its editor's language (its words each one the assembler takes, its symbols). Try it its routines:
// their labels from its text, one called on the emulated PIC32MX, its registers, HI and LO, the RAM by its labels, its pins, its
// cycles; the errors; one nothing calls, in a section of its own. The MCP's new_source, Build and try_it.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { mcpTools } from './mcp-tools.js';
import { NODE, board, buildFiles, builtHex, told } from './mips-gcc-lib.mjs';
import { pic32AsmLabels, buildPic32Asm } from '../core/try-asm-pic32.js';
import { tryRoutine, routinesOf, parseRegisters } from '../core/try-routine.js';
import { nodeTry } from '../core/device-try.js';
import { editorLangOf } from '../core/editor-langs.js';
import { vocabularyOf } from '../core/editor-vocab.js';
import { symbolsOf } from '../core/source-symbols.js';
import { formatSource } from '../core/format-source.js';
import { parseHex } from '../packages/silinx-pic24/src/pic32/index.js';
import { sourceText } from '../core/new-source-text.js';

const tmp = await scratchEnv('silinx-pic32-asm-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const { serverMipsGcc } = await import('../server/mips-gcc.js');
const { ok, call } = mcpTools(handle);
const RUN = { timeout: 300000 }, BOARD = NODE.board;

const ASM = `# D3 lit, all in assembly: no_label: here
    .equ LED, 1   # D3
    .data
total: .word 0
    .text
    .global main
    .ent main
main:
    sw $zero, DDPCON        # the JTAG port off
    li $t0, LED
    sw $t0, TRISACLR
    sw $t0, LATASET
1:  b 1b
    .end main
add:  addu $v0, $a0, $a1
    lw $t0, total
    addu $t0, $t0, $v0
    sw $t0, total
    jr $ra
forever: b forever
    .section .text.far
far: addiu $sp, $sp, -8; sw $ra, 4($sp)
    jal add
    li $t0, 2
    sw $t0, TRISGCLR
    sw $t0, LATGSET
    lw $ra, 4($sp)
    addiu $sp, $sp, 8
    mult $a0, $a1
    jr $ra
`;

test('#12186 a program of assembly alone: built with no warning, its settings in a .c, D3 lit; its errors by file and line', RUN, async () => {
  const r = await buildFiles({ 'main.s': ASM });
  assert.deepEqual([r.ok, told(r.lines), r.memory.rows.map((x) => x.used)[1]], [true, [], 4], r.lines.join('\n'));
  assert.match(r.lines[0], /^pic32: its program \(1 C and assembly file\(s\) of pic32\/\)/);
  const b = board(r.hex);
  b.run(20);
  assert.deepEqual([b.lit(), b.messages()], [['D3'], []]);
  // (the chip's settings: a .c's, beside it; erased words without; a .S's not read, said)
  const word = (hex) => parseHex(hex).config.DEVCFG1.toString(16), SET = '#pragma config FWDTEN = OFF\n';
  assert.deepEqual([word(r.hex), word(await builtHex({ 'main.s': ASM, 'config.c': SET }))], ['ffffffff', 'ff7fffff']);
  const lost = await buildFiles({ 'main.S': `\n${SET}${ASM.replace(/#.*/g, '')}` });
  assert.deepEqual([lost.ok, lost.warnings, told(lost.lines), word(lost.hex)], [true, 1, ['WARNING: pic32/main.S:2: #pragma config is read in a C file (.c), not in assembly: this setting is not made'], 'ffffffff']);
  // (in a .s, and in a header that only a .S includes; one that a .c includes too is made)
  const plain = ASM.replace(/#.*/g, ''), NOT = ': #pragma config is read in a C file (.c), not in assembly';
  const inS = await buildFiles({ 'main.s': `${SET}${plain}` });
  assert.deepEqual([inS.ok, told(inS.lines), word(inS.hex)], [true, [`WARNING: pic32/main.s:1${NOT}: this setting is not made`], 'ffffffff']);
  const head = { 'main.S': `#include "sub/a.h"\n${plain}`, 'sub/a.h': '#include "set.h"\n', 'sub/set.h': `/* ${SET}*/\n${SET}` };
  const inH = await buildFiles(head);
  assert.deepEqual([inH.ok, told(inH.lines), word(inH.hex)], [true, [`WARNING: pic32/sub/set.h:3${NOT}, the only one that includes this header: this setting is not made`], 'ffffffff']);
  assert.equal(word(await builtHex({ ...head, 'config.c': '#include "sub/set.h"\n' })), 'ff7fffff');
  const bad = await buildFiles({ 'main.s': ASM.replace('li $t0, LED', 'lii $t0, LED') });
  assert.equal(bad.ok, false);
  assert.deepEqual(told(bad.lines), ['ERROR: pic32/main.s:10: unrecognized opcode `lii $t0,LED\'']);
  const none = await buildFiles({ 'main.s': ASM.replaceAll('main', 'start') });
  assert.deepEqual([none.ok, told(none.lines).length > 0 && told(none.lines).every((l) => /undefined reference to `main'/.test(l))], [false, true], none.lines.join('\n'));
});

test('#12186 C and assembly together: New Source\'s .s called by the C; a .S preprocessed', RUN, async () => {
  const s = await sourceText('assembly', { file: 'fast', device: 'pic32' });
  assert.match(s, /^# fast\.s: an assembly source of the program \(GNU as, MIPS32\)\./);
  const hex = await builtHex({ 'fast.s': s, 'twice.S': '#define BY 2   /* times */\n    .text\n    .global twice\ntwice:\n    li $v0, BY\n    mul $v0, $v0, $a0\n    jr $ra\n',
    'main.c': '#include <xc.h>\n#pragma config FWDTEN = OFF\nint add1(int x);\nint twice(int x);\nint main(void) { DDPCONbits.JTAGEN = 0; TRISACLR = 0xFF; LATASET = twice(add1(4)); for (;;) { } }\n' });
  const b = board(hex);
  b.run(20);
  assert.deepEqual([b.lit(), b.messages()], [['D4', 'D6'], []]);   // (10)
});

test('#12186 its editor: PIC32 Assembly (.s, .S), its words each taken by the assembler, its symbols, its format', RUN, async () => {
  assert.deepEqual(['p/a.s', 'p/a.S', 'p/a.asm'].map((p) => editorLangOf(p, { cpu: 'pic32' })), ['asm-mips', 'asm-mips', 'text']);
  assert.deepEqual(symbolsOf(ASM, 'asm-mips').map((x) => x.name), ['LED', 'total', 'main', 'add', 'forever', 'far'].sort((a, b) => ASM.search(new RegExp(`^\\s*(\\.equ )?${a}[:,]`, 'm')) - ASM.search(new RegExp(`^\\s*(\\.equ )?${b}[:,]`, 'm'))));
  assert.equal(formatSource(formatSource(ASM, 'asm-mips', { indent: 4 }), 'asm-mips', { indent: 4 }), formatSource(ASM, 'asm-mips', { indent: 4 }));
  // (each instruction with one of the operands' forms: a word that is none is refused with them all)
  const FORMS = ['', '$t0', '$t0, $t1', '$t0, $t1, $t2', '$t0, $t1, 1', '$t0, 1', '$t0, 4($t1)', '$t0, $t1, 1, 2', 'L', '$t0, L', '$t0, $t1, L', '$t0, $12'];
  const words = vocabularyOf('asm-mips'), of = (t) => words.filter((w) => w.type === t).map((w) => w.label);
  const gcc = await serverMipsGcc();
  let left = [...of('instruction'), 'nonesuch'];
  for (const f of FORMS) {
    const r = await gcc.compile('v.s', 'v.o', { 'v.s': new TextEncoder().encode(`${left.map((m) => `${m} ${f}`).join('\n')}\nL: nop\n`) });
    const refused = new Set([...r.log.matchAll(/^v\.s:(\d+): Error/gm)].map((m) => Number(m[1]) - 1));
    left = left.filter((_, i) => refused.has(i));
  }
  assert.deepEqual(left, ['nonesuch']);
  const regs = of('register');
  const r = await gcc.compile('r.s', 'r.o', { 'r.s': new TextEncoder().encode(`.set noat\n${regs.map((x) => `addu ${x}, ${x}, ${words.find((w) => w.label === x).detail}`).join('\n')}\n`) });
  assert.deepEqual([regs.length, r.ok, r.log], [32, true, '']);
});

const go = (label, regs = {}, { source = ASM, file = 'main.s', maxCycles } = {}) => tryRoutine({ board: BOARD, source, file: `pic32/${file}`, label, regs, ...(maxCycles ? { maxCycles } : {}),
  build: async () => buildPic32Asm(await serverMipsGcc(), { files: { [file]: source }, device: 'pic32mx360f512l', file, label }) });

test('#12186 its routines from its text; the registers typed; the device\'s Try it', async () => {
  const all = ['main', 'add', 'forever', 'far'];
  assert.deepEqual(pic32AsmLabels(ASM), all);
  assert.deepEqual(pic32AsmLabels('#define X 1\nX: nop\n/* y:\nq: */ z: jr $ra; w: nop\n.macro m\nin: nop\n.endm\n.section .data\nb: .word 1\n.rdata\nc: .asciz "#"\n.text\nd: nop // e:\n'), ['z', 'w', 'd']);
  const r = await routinesOf(BOARD, ASM, 'pic32/main.s');
  assert.deepEqual([r.routines, r.registers.length, r.registers.slice(0, 4), r.example], [all, 24, ['v0', 'v1', 'a0', 'a1'], 'a0=5 a1=0x1F']);
  assert.deepEqual([parseRegisters('a0=5, T1=0x1F'), parseRegisters('r24=1 W0=2'), parseRegisters('k0=1')],
    [{ regs: { a0: 5, t1: 31 } }, { regs: { r24: 1, W0: 2 } }, { error: 'k0=1: a register and its value (r24=200, W0=0x1F)' }]);
  assert.deepEqual([nodeTry(NODE, ['pic32/io.h', 'pic32/a.s', 'pic32/main.c']), nodeTry(NODE, ['pic32/a.s'])], [{ file: 'pic32/main.c', how: 'program' }, { file: 'pic32/a.s', how: 'program' }]);
});

test('#12186 a routine called on the emulated PIC32MX: its registers, the RAM by its labels, its pins; no flags; its errors', RUN, async () => {
  const a = await go('add', { a0: 5, A1: 0xffffffff });
  assert.equal(a.error, undefined);
  assert.deepEqual([a.returned, a.lines, a.warnings], [true, [`add returned after ${a.cycles} cycle(s).`, 'Registers changed: v0 0x00000000 → 0x00000004, t0 0x00000000 → 0x00000004.',
    'Memory changed: total+0 0x00 → 0x04.', 'Pins changed: none.'], []]);
  // (one nothing calls, in a section of its own; its stack's words not said; HI and LO)
  const f = await go('far', { a0: 3, a1: 4 });
  assert.deepEqual(f.lines.slice(1), ['Registers changed: v0 0x00000000 → 0x00000007, t0 0x00000000 → 0x00000002, lo 0x00000000 → 0x0000000C.', 'Memory changed: total+0 0x00 → 0x07.', 'Pins changed: RG1 z → 1.']);
  for (const l of ['forever', 'main']) { const n = await go(l, {}, { maxCycles: 5000 }); assert.deepEqual([n.returned, /did not return within 50\d\d cycles: stopped\.$/.test(n.lines[0])], [false, true], n.lines[0]); }
  // (WAIT with no interrupt to end it: no further than the limit)
  const w = await go('nap', {}, { source: `${ASM}nap: wait\n    jr $ra\n`, maxCycles: 5000 });
  assert.deepEqual([w.error, w.returned, w.cycles], [undefined, false, 5001]);
  assert.deepEqual(await go('total'), { error: 'no routine \'total\' in pic32/main.s (its labels: main, add, forever, far)' });
  assert.deepEqual([await go('add', { r1: 1 }), await go('add', { a0: -1 })], [{ error: 'r1: not an input register (v0..s7)' }, { error: 'a0: from 0 to 4294967295' }]);
  assert.match((await go('add', {}, { source: ASM.replace('li $t0, LED', 'lii $t0, LED') })).error, /^pic32\/main\.s does not build: ERROR: pic32\/main\.s:10: unrecognized opcode/);
});

test('#12186 the MCP: new_source\'s .s, built with the starter, no warning; its routine tried; a program of assembly alone built and tried on the board', RUN, async () => {
  await ok('new_project', { name: 'as', start: 'single', board: BOARD });
  await ok('new_source', { project: 'as', type: 'assembly', name: 'fast', node: 'pic32' });
  const built = async () => { const b = await ok('run_process', { project: 'as', process: 'firmware' }); assert.doesNotMatch(b.text, /WARNING|ERROR/); return b.text; };
  assert.match(await built(), /its program \(2 C and assembly file\(s\) of pic32\/\)/);
  const r = await ok('try_it', { project: 'as', file: 'pic32/fast.s', routine: 'add1', registers: { a0: 41 } });
  assert.deepEqual([r.data.node, r.data.regs.v0, r.data.warnings], ['pic32', [0, 42], []]);
  const no = await call('try_it', { project: 'as', file: 'pic32/fast.s', routine: 'nope' });
  assert.deepEqual([no.isError, no.text], [true, 'try_it: no routine \'nope\' in pic32/fast.s (its labels: add1)']);
  await ok('delete_file', { project: 'as', path: 'pic32/main.c' });
  await ok('write_file', { project: 'as', path: 'pic32/main.s', text: ASM });
  await built();
  const s = await ok('try_it', { project: 'as', bench: 'bench.circ.json', time_ns: 20e6 });
  assert.deepEqual([s.data.warnings, s.data.errors, s.data.boards.pic32.leds.D3 > 0.5], [[], [], true], s.text);
});
