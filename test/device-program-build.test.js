// A microcontroller device's program found and compiled by the toolchains given (core/device-program-build.js, moved from
// web/js/bench-firmware-build.js, #7894): each board's starter program found, by its kind; an Arduino's and a PIC24's
// assembly really assembled, no warning; each C program given to its own toolchain and to no other, its lines said; an
// error of the program; the page's module still gives what it gave.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { PROGRAM_COMPILERS, nodeProgramOf, compileProgram } from '../core/device-program-build.js';
import { MCU_BOARDS, boardKind } from '../core/bench-doc.js';
import { outsideCompiler } from '../core/device-classes.js';
import { processorNodeId, starterFiles } from '../core/processor-board.js';

const node = (board, more = {}) => ({ id: processorNodeId(board), kind: 'mcu', board, interfaces: [], ...more });
// a toolchain asked for: its name kept, then it cannot be had
const toolsAsked = () => {
  const asked = [], none = (name) => async () => { asked.push(name); throw new Error(`no ${name} here`); };
  return { asked, tools: { avrGcc: none('avrGcc'), msp430Gcc: none('msp430Gcc'), xc16: none('xc16'), clang: none('clang') } };
};
const context = (n, texts, tools) => {
  const lines = [];
  return { lines, ctx: { node: n, files: Object.keys(texts), read: async (f) => texts[f], log: (l) => lines.push(l), preferred: null, signal: null, tools } };
};

test('#7894 each processor board\'s starter program is found, by its kind; a folder with no program has none', () => {
  const kinds = Object.fromEntries(MCU_BOARDS.map((b) => {
    const n = node(b.id), files = starterFiles(b.id, n.id).files.map((f) => f.path);
    return [b.id, nodeProgramOf(n, files)?.kind];
  }));
  assert.deepEqual(kinds, { 'arduino-uno': 'avr-asm', 'arduino-nano': 'avr-asm', 'arduino-pro-mini': 'avr-asm', 'arduino-pro-mini-3v3': 'avr-asm', 'arduino-mega': 'avr-asm', 'arduino-leonardo': 'avr-asm', 'pro-micro': 'avr-asm', 'pro-micro-3v3': 'avr-asm', 'explorer-1632': 'pic24-c', 'explorer-1632-dspic33': 'pic24-c' /* XC16's too, #11044 */, 'explorer-1632-pic32': undefined /* its C built outside Silinx, #5506 */, picdem2plus: 'pic16', picdem4: 'pic16', pico: 'python', 'pico-w': 'python', pico2: 'python', 'pico2-w': 'python',
    'esp32-devkitc': 'python', 'esp32-devkit-v1': 'python', 'esp32-c3-devkitm': 'python', 'esp32-s3-devkitc': 'python', 'xiao-esp32c3': 'python', 'xiao-esp32s3': 'python', 'esp32c3-supermini': 'python', 'nano-esp32': 'python', 'd1-mini': 'python', 'nodemcu-v1': 'python', 'microbit-v2': 'python', 'nano-33-ble': 'python', 'nucleo-f401re': 'stm32', 'nucleo-f446re': 'stm32', bluepill: 'stm32', blackpill: 'stm32', 'uno-r4-minima': 'ra4m1', 'uno-r4-wifi': 'ra4m1', 'msp-exp430g2et': 'msp430', 'msp-exp430fr2433': 'msp430' });
  assert.equal(nodeProgramOf(node('arduino-uno'), ['uno/a.ino', 'uno/b.cpp']).kind, 'sketch');
  assert.equal(nodeProgramOf(node('explorer-1632'), ['pic/a.s']).kind, 'pic24-asm');
  assert.equal(nodeProgramOf(node('pico', { lang: 'c' }), ['pico/main.c']).kind, 'rp2040');
  assert.equal(nodeProgramOf(node('arduino-uno'), ['other/a.ino']), null);
});

test('#7899 every kind of program found has its compiler, and the table no other; Python\'s runs as it is', () => {
  const found = new Set(['sketch', 'pic24-asm']);   // (no board's starter is one: found above)
  for (const b of MCU_BOARDS) for (const lang of [null, 'c']) {
    const n = node(b.id, lang && b.langs?.includes(lang) ? { lang } : {});
    const kind = nodeProgramOf(n, starterFiles(b.id, n.id, null, n.lang ?? null).files.map((f) => f.path))?.kind;
    // (a dsPIC33's and a PIC32's C is built outside Silinx, #5506: no program to compile here)
    assert.equal(kind === undefined, !!outsideCompiler(boardKind(b)), b.id);
    if (kind) found.add(kind);
  }
  assert.ok(found.delete('python'));
  assert.deepEqual(Object.keys(PROGRAM_COMPILERS).sort(), [...found].sort());
});

test('#7894 an Arduino\'s assembly: its .hex and its memory, no warning, no toolchain asked for; an instruction that is none, its error', async () => {
  const n = node('arduino-uno'), texts = { 'uno/a.asm': 'ldi r16, 0x20\nout 0x04, r16\nloop:\nrjmp loop\n' }, { asked, tools } = toolsAsked();
  const p = nodeProgramOf(n, Object.keys(texts)), { ctx, lines } = context(n, texts, tools);
  const r = await compileProgram(p.kind, p.prog, ctx);
  assert.deepEqual([r.ok, r.errors, r.warnings, r.size, lines, asked], [true, 0, 0, 6, [], []]);
  assert.match(r.hex, /^:06000000/);
  assert.equal(r.memory.node, 'uno');
  assert.deepEqual(r.lines.filter((l) => /^(ERROR|WARNING)/.test(l)), []);
  const bad = await compileProgram(p.kind, p.prog, { ...ctx, read: async () => 'fly r1\n' });
  assert.equal(bad.ok, false);
  assert.equal(bad.lines.filter((l) => /^ERROR: uno\/a\.asm:1: /.test(l)).length, 1);
});

test('#7894 each C program asks for its own toolchain alone', async () => {
  const of = async (board, more = {}, texts = null) => {
    const n = node(board, more), own = texts ?? Object.fromEntries(starterFiles(board, n.id, null, more.lang ?? null).files.map((f) => [f.path, f.text]));
    const { asked, tools } = toolsAsked(), p = nodeProgramOf(n, Object.keys(own)), { ctx } = context(n, own, tools);
    await assert.rejects(compileProgram(p.kind, p.prog, ctx), /^Error: no \w+ here$/, board);
    return asked;
  };
  assert.deepEqual(await of('arduino-uno', {}, { 'uno/a.ino': 'void setup() {}\nvoid loop() {}\n' }), ['avrGcc']);
  assert.deepEqual(await of('explorer-1632'), ['xc16']);
  assert.deepEqual(await of('msp-exp430g2et'), ['msp430Gcc']);
  assert.deepEqual(await of('nucleo-f401re'), ['clang']);
  assert.deepEqual(await of('pico', { lang: 'c' }), ['clang']);
});

test('#7894 the page\'s build module still gives the program found', async () => {
  const web = await import('../web/js/bench-firmware-build.js');
  assert.equal(web.nodeProgramOf, nodeProgramOf);
  assert.equal(typeof web.buildDeviceProgram, 'function');
});
