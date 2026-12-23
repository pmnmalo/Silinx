// An ESP32-C3's C program built as a node's (#9232, phase 4; core/esp32c3-compile.js esp32c3Program, esp32c3HexImage,
// core/bench-plan.js nodeEsp32c3, core/esp32c3-device-build.js): its folder's sources and their refusals, its plan's entry,
// its firmware's .hex made the flash's image again, its memory report. Built by clang only with a compiler's folder in
// SILINX_CLANG_RISCV (test/esp32c3-riscv-lib.mjs), skipped without.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { esp32c3Program, esp32c3HexImage, esp32c3Elf } from '../core/esp32c3-compile.js';
import { processorProject, processorProjectText, starterFiles } from '../core/processor-board.js';
import { setNodeProps } from '../core/bench-node.js';
import { normalizeCircuit } from '../core/circuit.js';
import { checkCpuC } from '../core/cpu-c.js';
import { Esp32c3 } from '../packages/silinx-riscv/src/index.js';
import { writeEspImage } from '../core/esp32c3-image.js';
import { isEsp32c3C, nodeEsp32c3, systemBuildPlan } from '../core/bench-plan.js';
import { nodeProgramOf, compileProgram } from '../core/device-program-build.js';
import { memorySizes } from '../core/mcu-memory.js';
import { writeHex, readHex } from '../packages/silinx-cortexm/src/image.js';
import { clangRunner } from '../server/stm32-device-build.js';
import { RISCV } from './esp32c3-riscv-lib.mjs';

const IRAM = 0x40380000, DRAM = 0x3fc80000;
const node = (extra = {}) => ({ id: 'c3', kind: 'mcu', board: 'esp32-c3-devkitm', lang: 'c', firmware: null, interfaces: [], ...extra });

test('#9232 the ESP32-C3\'s C alone: the ESP32 and the ESP32-S3 take none, nor the C3 in MicroPython', () => {
  assert.equal(isEsp32c3C(node()), true);
  for (const n of [node({ lang: 'micropython' }), node({ lang: undefined }), node({ board: 'esp32-devkitc' }), node({ board: 'esp32-s3-devkitc' }), node({ board: 'pico' }), null]) assert.equal(isEsp32c3C(n), false);
});

test('#9232 its program: its folder\'s sources, Silinx\'s startup and linker script unless it has its own', () => {
  const p = esp32c3Program(['c3/main.c', 'c3/led.h', 'c3/fast.S', 'c3/notes.txt', 'other/main.c'], { dir: 'c3', name: 'c3' });
  assert.deepEqual([p.sources, p.units, p.elf], [['c3/fast.S', 'c3/led.h', 'c3/main.c'], ['c3/fast.S', 'c3/main.c'], 'out/c3.elf']);
  assert.deepEqual([p.silinxUnits, Object.keys(p.silinxFiles).includes('esp32c3.ld')], [['silinx/startup.s', 'silinx/system.c', 'silinx/silinx.c'], true]);
  const own = esp32c3Program(['c3/main.c', 'c3/startup.s', 'c3/my.ld'], { dir: 'c3', name: 'c3' });
  assert.deepEqual([own.startup, own.script, own.silinxUnits], ['c3/startup.s', 'c3/my.ld', ['silinx/system.c', 'silinx/silinx.c']]);
  assert.ok(!('startup.s' in own.silinxFiles) && !('esp32c3.ld' in own.silinxFiles));
  assert.deepEqual(esp32c3Program(['c3/fast.s'], { dir: 'c3', name: 'c3' }), { error: 'c3: no C in c3 (its main.c)' });
  assert.deepEqual(esp32c3Program(['c3/main.c', 'c3/a.ld', 'c3/b.ld'], { dir: 'c3', name: 'c3' }), { error: 'c3: two linker scripts (c3/a.ld, c3/b.ld): one, or none for Silinx\'s' });
});

test('#9232 its node\'s program and its plan: to <id>/build/<id>.hex, or its own .hex; not buildable with no C', () => {
  assert.deepEqual(nodeEsp32c3(node(), ['c3/main.c', 'c3/build/x.c']), { sources: ['c3/main.c'], hex: 'c3/build/c3.hex' });
  assert.equal(nodeEsp32c3(node({ firmware: 'c3/mine.hex' }), ['c3/main.c']).hex, 'c3/mine.hex');
  assert.deepEqual(nodeEsp32c3(node(), ['c3/main.py']), { error: 'c3: no C in its folder c3/ (its main.c: write one)' });
  assert.deepEqual(nodeEsp32c3(node({ board: 'esp32-devkitc' }), ['c3/main.c']), { error: 'c3: it is not an ESP32-C3\'s C program (its board esp32-devkitc, its language c)' });
  const [e] = systemBuildPlan({ nodes: [node()] }, { files: ['c3/main.c'] }).nodes;
  assert.deepEqual([e.build, e.image, e.state, e.programmer], ['esp32c3', 'c3/build/c3.hex', 'not built', null]);
  const [no] = systemBuildPlan({ nodes: [node()] }, { files: [] }).nodes;
  assert.deepEqual([no.build, no.state, no.reason], [null, 'not buildable', 'no C in its folder c3/ (its main.c: write one)']);
  assert.equal(nodeProgramOf(node(), ['c3/main.c']).kind, 'esp32c3');
});

test('#9232 its firmware\'s .hex: the flash\'s image its ELF gives; a file that is not one refused', () => {
  const segments = [{ address: IRAM, bytes: new Uint8Array(400).fill(1) }, { address: DRAM + 400, bytes: new Uint8Array(20).fill(2) }];
  const hexText = writeHex(segments, IRAM);
  assert.deepEqual(esp32c3HexImage('c3.hex', hexText).image, writeEspImage(segments, IRAM));
  assert.deepEqual(esp32c3HexImage('c3.hex', writeHex(segments)), { error: 'its firmware c3.hex: no entry point' });
  assert.match(esp32c3HexImage('c3.hex', writeHex([{ address: 0x08000000, bytes: new Uint8Array(8) }], 0x08000000)).error, /^its firmware c3\.hex: a segment at 0x08000000–0x08000007, outside the SRAM/);
  assert.match(esp32c3HexImage('c3.hex', 'hello').error, /^its firmware c3\.hex: line 1: not an Intel HEX record$/);
});

test('#9232 its memory: the SRAM a program takes; the board\'s in MicroPython as it was', () => {
  assert.deepEqual(memorySizes(node()), { flash: null, ram: { size: 320 * 1024, unit: 'bytes' }, fs: null });
  assert.equal(memorySizes(node({ lang: 'micropython' })).fs.firmware, 'MicroPython\'s file system');
});

const skip = RISCV ? false : 'SILINX_CLANG_RISCV: no RISC-V compiler';
const build = (files, log = []) => {
  const { kind, prog } = nodeProgramOf(node(), Object.keys(files));
  return compileProgram(kind, prog, { node: node(), files: Object.keys(files), read: async (f) => files[f], log: (l) => log.push(l), tools: { clangRiscv: async () => clangRunner(() => {}, { module: RISCV }) } });
};

test('#9232 built by clang: its lines, no warning, its .hex the image its ELF gives', { skip }, async () => {
  const r = await build({ 'c3/main.c': '#include <stdio.h>\n#include "pico.h"\n#include "led.h"\nint main(void) { stdio_init_all(); printf("%d\\n", twice(LED)); return 0; }\n', 'c3/led.h': '#define LED 4\nint twice(int n);\n',
    'c3/twice.S': '#define TWO 1\n.globl twice\ntwice:\n  slli a0, a0, TWO\n  ret\n' });
  assert.equal(r.ok, true, r.lines.join('\n'));
  assert.equal(r.warnings, 0);
  assert.equal(r.lines[0], 'c3: its program (2 C and assembly file(s) of c3/) for the ESP32-C3 (ESP32-C3-DevKitM-1), by clang and lld in this browser.');
  assert.match(r.lines[1], /^c3: its firmware c3\/build\/c3\.hex, \d+ byte\(s\) of flash, loaded into the SRAM\.$/);
  assert.ok(!r.lines.some((l) => /WARNING|ERROR|Flash/.test(l)), r.lines.join('\n'));
  const elf = esp32c3Elf(r.elf);
  assert.deepEqual(esp32c3HexImage('c3.hex', r.hex).image, elf.image);
  assert.equal(readHex(r.hex).entry, elf.entry);
  assert.equal(r.memory.rows[0].used, elf.sram);
});

test('#9232 its starter in C: made when C is chosen, MicroPython else; the other ESP32s\' MicroPython always; nothing said by Check Syntax', () => {
  const made = (board, languages) => { const p = processorProject({ name: 'blink', files: [] }, board, { languages }); return [p.firmware, p.writes.map((w) => w.path)]; };
  assert.deepEqual(made('esp32-c3-devkitm', { python: 'c' }), ['esp32c3/build/esp32c3.hex', ['bench.circ.json', 'esp32c3/main.c']]);
  assert.deepEqual(made('esp32-c3-devkitm', null), ['esp32c3/main.py', ['bench.circ.json', 'esp32c3/main.py']]);
  for (const board of ['esp32-devkitc', 'esp32-s3-devkitc']) assert.match(made(board, { python: 'c' })[0], /main\.py$/, board);
  const part = JSON.parse(processorProject({ name: 'blink', files: [] }, 'esp32-c3-devkitm', { languages: { python: 'c' } }).writes[0].text).parts[0];
  assert.deepEqual([part.type, part.lang, part.runtime], ['esp32-c3-devkitm', 'c', undefined]);
  const [f, ...more] = starterFiles('esp32-c3-devkitm', 'c3', null, 'c').files;
  assert.deepEqual([f.path, more, checkCpuC(f.text, f.path, 'esp32c3', { files: [f.path] }).diagnostics], ['c3/main.c', [], []]);
  assert.deepEqual(f.text.match(/^#.*$/gm), ['#include <stdio.h>', '#include "silinx.h"', '#define LED 2']);
  assert.match(processorProjectText('p', 'esp32-c3-devkitm', 'esp32c3/build/esp32c3.hex'), /its program esp32c3\/main\.c, which blinks its LED: Implement's Build makes its firmware esp32c3\/build\/esp32c3\.hex\.$/);
});

test('#9232 its language changed in its Properties: a firmware of the other language taken off; C refused on an ESP32', () => {
  const set = (type, part, fields) => setNodeProps(normalizeCircuit({ name: 'bench', parts: [{ id: 'A1', type, label: 'c3', ...part }], wires: [] }), 'A1', fields);
  const of = (r) => [r.model.parts[0].lang, r.model.parts[0].firmware];
  assert.deepEqual(of(set('esp32-c3-devkitm', { firmware: 'c3/main.py' }, { lang: 'c' })), ['c', undefined]);
  assert.deepEqual(of(set('esp32-c3-devkitm', { lang: 'c', firmware: 'c3/build/c3.hex' }, { lang: '' })), [undefined, undefined]);
  assert.deepEqual(of(set('esp32-c3-devkitm', { lang: 'c', firmware: 'c3/build/c3.hex' }, { lang: 'c' })), ['c', 'c3/build/c3.hex']);
  assert.match(set('esp32-devkitc', {}, { lang: 'c' }).error, /the ESP32 DevKitC runs MicroPython, not C/);
});

test('#9232 its starter and an empty program: built with no warning; the LED and the hello, no reset', { skip }, async () => {
  const run = async (text, ms) => {
    const r = await build({ 'c3/main.c': text });
    assert.deepEqual([r.ok, r.warnings, r.lines.filter((l) => /^(WARNING|ERROR)/.test(l))], [true, 0, []], r.lines.join('\n'));
    const { entry, segments } = esp32c3Elf(r.elf), c = new Esp32c3(), led = [];
    let sent = '';
    c.gpio.onChange((pin, value, t) => { if (pin === 'GPIO2') led.push([value, Math.floor(t / 1e9)]); });
    c.uarts[0].onTransmit((b) => { sent += String.fromCharCode(b); });
    c.load({ entry, segments: segments.map((s) => ({ address: s.address, data: s.bytes })) });
    c.runTo(ms * 1e9);
    return { led, sent, cause: c.rtc.cause, said: c.cpu.log.map((m) => m.message) };
  };
  const text = starterFiles('esp32-c3-devkitm', 'c3', null, 'c').files[0].text, s = await run(text, 700);
  assert.deepEqual([s.sent, s.cause, s.said], ['Hello from the ESP32-C3-DevKitM-1\r\n', 1, []]);
  const [on, off] = s.led.slice(-2);
  assert.deepEqual([on[0], off[0], off[1] - on[1]], [1, 0, 500], JSON.stringify(s.led));
  // (as the Classroom's starter: its includes, a main that does nothing; past the time each watchdog would reset it)
  const empty = await run(`${text.match(/^#include.*$/gm).join('\n')}\n\nint main(void) {\n  for (;;) {\n  }\n}\n`, 2000);
  assert.deepEqual(empty, { led: [], sent: '', cause: 1, said: [] });
});

test('#9232 not built: an error by its file and line, a program too big by its SRAM', { skip }, async () => {
  const bad = await build({ 'c3/main.c': 'int main(void) {\n  return x;\n}\n' });
  assert.deepEqual([bad.ok, bad.error], [false, 'its program did not build (1 error(s), 0 warning(s))']);
  assert.match(bad.lines[1], /^ERROR: c3\/main\.c:2:.*undeclared identifier 'x'/);
  const big = await build({ 'c3/main.c': 'char big[400000] = { 1 };\nint main(void) { return big[5]; }\n' });
  assert.equal(big.ok, false);
  assert.match(big.lines[1], /^ERROR: the program does not fit in the ESP32-C3's SRAM \(its code and data, the stack's 64 KB kept\): \d+ bytes too many$/);
});
