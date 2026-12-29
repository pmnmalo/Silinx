// The MCP's STM32 boards (#6647, phase 5): list_devices' Nucleo-F401RE and Blue Pill (Board Type stm32), list_examples'
// (none yet), new_project with each (its starter's main.c, its .hex its Build's), project_info, check_drawing; simulate
// with its firmware built (by clang here, as the browser edition builds it): the Nucleo's LD2 blinking, B1 pressed by a
// control read by the program, no warning nor error; a firmware not built yet said; new_source's C and assembly for an
// STM32; run_process firmware: built by this computer's arm-none-eabi-gcc where it is installed, else its absence said.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { clangRun } from './stm32-lib.mjs';
import { nodeStm32 } from '../core/bench-plan.js';
import { buildStm32Node } from '../core/stm32-device-build.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-stm32-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
// (what check_drawing says the two boards' engine leaves out, #5499)
const NOT_SIMULATED = 'nu, bp: not simulated: SPI1\'s and I2C1\'s slave modes, their CRC and PEC, SMBus, the other SPIs and I²Cs, DMA, the RTC, the watchdogs, the low-power modes\' clocks: each said (the peripherals\' registers read 0).';
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const lines = t => t.split('\n').filter(l => !/^\[End of untrusted/.test(l) && l);

/** The project's node's main.c built by clang and its .hex written, as the browser edition's Build does. */
async function buildHere(project, node, board) {
  const n = { id: node, kind: 'mcu', board, firmware: `${node}/build/${node}.hex` };
  const prog = nodeStm32(n, await P.fileTree(project));
  const r = await buildStm32Node(n, prog, f => P.readFile(project, f), clangRun);
  assert.equal(r.ok, true, r.error);
  await P.writeFile(project, prog.hex, r.hex);
}

test('#6647 list_devices\' STM32 boards; list_examples\' Board Type stm32: each board\'s six (phase 6)', async () => {
  const d = await ok('list_devices', {});
  assert.deepEqual(d.data.processorBoards.filter(b => b.type === 'stm32'), [
    { id: 'nucleo-f401re', name: 'Nucleo-F401RE', class: 'mcu', mcu: 'STM32F401RE', type: 'stm32' },
    { id: 'nucleo-f446re', name: 'Nucleo-F446RE', class: 'mcu', mcu: 'STM32F446RE', type: 'stm32' }, { id: 'bluepill', name: 'Blue Pill', class: 'mcu', mcu: 'STM32F103C8', type: 'stm32' },
    { id: 'blackpill', name: 'Black Pill', class: 'mcu', mcu: 'STM32F411CE', type: 'stm32' }]);
  assert.ok(lines(d.text).includes('  nucleo-f401re: Nucleo-F401RE (STM32F401RE)'));
  assert.ok(lines(d.text).includes('  bluepill: Blue Pill (STM32F103C8)'));
  const e = await ok('list_examples', { board_type: 'stm32' });
  assert.deepEqual(e.data.examples.map(x => [x.name, x.board, x.boardType]), ['nucleo', 'nucleof446', 'bluepill', 'blackpill'].flatMap(b => ['blinky', 'traffic', 'stopwatch', 'clock', 'lock', 'uart'].map(n => [`${n}-${b}`, { nucleo: 'nucleo-f401re', nucleof446: 'nucleo-f446re' }[b] ?? b, 'stm32'])));
  assert.deepEqual(lines(e.text).slice(0, 2), ['blinky-nucleo: an STM32 example (Board Type stm32) for the Nucleo-F401RE, 6 file(s)', 'traffic-nucleo: an STM32 example (Board Type stm32) for the Nucleo-F401RE, 6 file(s)']);
});

test('#6647 new_project with a Nucleo-F401RE: its starter; simulated once built, LD2 blinking, B1 read by the program', async () => {
  const r = await ok('new_project', { name: 'nu1', board: 'nucleo-f401re' });
  assert.deepEqual(lines(r.text), ['Project \'nu1\' made for the Nucleo-F401RE: its program nucleo/main.c, which blinks its LED: Implement\'s Build makes its firmware nucleo/build/nucleo.hex.']);
  assert.deepEqual(r.data, { project: 'nu1', board: 'nucleo-f401re', devices: [{ id: 'NU1', name: 'nucleo', kind: 'mcu', board: 'nucleo-f401re', type: 'nucleo-f401re' }], bench: 'bench.circ.json', node: 'nucleo', system: 'bench.circ.json', firmware: 'nucleo/build/nucleo.hex', trusted: false });
  const info = await ok('project_info', { project: 'nu1' });
  assert.equal(lines(info.text)[0], 'nu1: one device on its bench, the Nucleo-F401RE (STM32F401RE)');
  assert.deepEqual(info.data.deviceDetails.map(n => [n.id, n.kind, n.board, n.files, n.inFolder]), [['nucleo', 'mcu', 'nucleo-f401re', ['nucleo/build/nucleo.hex'], ['nucleo/main.c']], ['bench', 'circuit', null, ['bench.circ.json'], undefined]]);   // (its firmware, its folder's files; its bench's node, #7735)
  const c = await ok('check_drawing', { project: 'nu1', file: 'bench.circ.json' });
  assert.deepEqual([lines(c.text)[0], c.data.errors, c.data.warnings.map(w => w.message)], ['Bench nu1: 1 device, 0 cables', [], []]);
  // (not built yet: built first, by clang-arm in WebAssembly, the project untrusted, #7787)
  const none = await ok('try_it', { project: 'nu1', bench: true, time_ns: 1e6, controls: [] });
  assert.equal(lines(none.text)[0], 'Building nucleo\'s firmware first (no nucleo/build/nucleo.hex yet)');
  const at = async (ms, controls = []) => {
    const s = await ok('try_it', { project: 'nu1', bench: true, time_ns: ms * 1e6, controls });
    assert.deepEqual([s.data.warnings, s.data.errors], [[], []], s.text);
    return s.data.boards.nucleo.pins.PA5;
  };
  assert.deepEqual([await at(250), await at(750), await at(1250)], [1, 0, 1], 'LD2 toggled every half second');
  // (B1 pressed: PC13 at 0, a program that copies it to LD2)
  await ok('write_file', { project: 'nu1', path: 'nucleo/main.c', text: '#include "stm32.h"\nint main(void) {\n  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN | RCC_AHB1ENR_GPIOCEN;\n  GPIOA->MODER |= GPIO_MODER_MODER5_0;\n'
    + '  for (;;) { if (GPIOC->IDR & (1UL << 13)) GPIOA->BSRR = GPIO_BSRR_BR5; else GPIOA->BSRR = GPIO_BSRR_BS5; }\n}\n' });
  await buildHere('nu1', 'nucleo', 'nucleo-f401re');
  assert.deepEqual([await at(20), await at(20, [{ node: 'nucleo', control: 'B1', on: true, at_ns: 5e6 }])], [0, 1]);
});

test('#6647 new_project with a Blue Pill; new_source\'s C and assembly for an STM32', async () => {
  const r = await ok('new_project', { name: 'bp1', board: 'bluepill' });
  assert.deepEqual([r.data.node, r.data.firmware], ['bluepill', 'bluepill/build/bluepill.hex']);
  await ok('new_source', { project: 'bp1', type: 'c_source', name: 'led', node: 'bluepill' });
  await ok('new_source', { project: 'bp1', type: 'assembly', name: 'fast', node: 'bluepill' });
  assert.equal(await P.readFile('bp1', 'bluepill/led.c'), '/* led.c: a C source of the program (Silinx\'s stm32.h: the part\'s registers). */\n#include "stm32.h"\n');
  assert.match(await P.readFile('bp1', 'bluepill/fast.s'), /^@ fast\.s: an assembly source of the program \(GNU as, Thumb\)\.[\s\S]*\.syntax unified[\s\S]*add1:\n {4}adds r0, r0, #1\n {4}bx lr\n$/);
});

test('#6647 #7817 run_process firmware: this computer\'s arm-none-eabi-gcc builds it, else clang-arm in WebAssembly', async () => {
  await ok('new_project', { name: 'bp2', board: 'bluepill' });
  await P.trustProject('bp2');
  const { detectArmGcc } = await import('../server/zynq-ps-compile.js');
  const g = await detectArmGcc();
  const b = await call('run_process', { project: 'bp2', process: 'firmware', node: 'bluepill' });
  if (g.via === 'local') {
    assert.equal(b.isError, false, b.text);
    assert.ok(lines(b.text).some(l => l === 'bluepill: its firmware bluepill/build/bluepill.hex, 528 byte(s) of flash.' || /^bluepill: its firmware bluepill\/build\/bluepill\.hex, \d+ byte\(s\) of flash\.$/.test(l)), b.text);
  } else {
    // (no arm-none-eabi-gcc here: clang and lld in WebAssembly, the package installed in a development checkout, #7817)
    assert.equal(b.isError, false, b.text);
    assert.ok(lines(b.text).includes('bluepill: its program (1 C and assembly file(s) of bluepill/) for the STM32F103C8 (Blue Pill), by clang and lld in WebAssembly on this computer.'), b.text);
    assert.ok(lines(b.text).some(l => /^bluepill: its firmware bluepill\/build\/bluepill\.hex, \d+ byte\(s\) of flash\.$/.test(l)), b.text);
    assert.equal(lines(b.text).at(-1), 'Process "firmware" of <device bluepill> completed successfully (clang and lld in WebAssembly).');
    assert.deepEqual(lines(b.text).filter(l => /^(WARNING|ERROR)/.test(l)), []);
  }
});

test('#9039 edit_circuit gives an STM32 board its SPI1 as its Properties\' + SPI (the Nucleo\'s and the Blue Pill\'s pins); check_drawing describes it; a second SPI refused', async () => {
  await ok('new_project', { name: 'sp', start: 'multi' });
  const e = await ok('edit_circuit', { project: 'sp', path: 'bench.circ.json', operations: [
    { op: 'add', type: 'nucleo-f401re', at: [0, 0], label: 'nu' }, { op: 'add', type: 'bluepill', at: [200, 0], label: 'bp' },
    { op: 'interface', id: 'NU1', add: { kind: 'spi', hz: 1e6 } }, { op: 'interface', id: 'BP1', add: { kind: 'spi' } }] });
  assert.deepEqual(lines(e.text).filter(l => /SPI1/.test(l)), ['NU1 (device nu): nu.SPI1 added', 'BP1 (device bp): bp.SPI1 added']);
  const c = await call('check_drawing', { project: 'sp', file: 'bench.circ.json' });
  assert.deepEqual(lines(c.text).filter(l => /SPI/.test(l)), ['  SPI1: SPI 1000000 Hz mode 0, SCK PA5, MOSI PA7, MISO PA6, SS PB6', '  SPI1: SPI 125000 Hz mode 0, SCK PA5, MOSI PA7, MISO PA6, SS PA4', NOT_SIMULATED]);
  const two = await call('edit_circuit', { project: 'sp', path: 'bench.circ.json', operations: [{ op: 'interface', id: 'NU1', add: { kind: 'spi' } }] });
  assert.deepEqual([two.isError, two.text], [true, 'edit_circuit: operation 0 (interface): nu: an interface named \'SPI1\' is there already (nothing written)']);
});

test('#9039 edit_circuit gives an STM32 board its I2C1 as its Properties\' + I²C (the Nucleo\'s PB8 and PB9, the Blue Pill\'s PB6 and PB7); check_drawing describes it; a second refused; its rate changed', async () => {
  await ok('new_project', { name: 'ic', start: 'multi' });
  const e = await ok('edit_circuit', { project: 'ic', path: 'bench.circ.json', operations: [
    { op: 'add', type: 'nucleo-f401re', at: [0, 0], label: 'nu' }, { op: 'add', type: 'bluepill', at: [200, 0], label: 'bp' },
    { op: 'interface', id: 'NU1', add: { kind: 'i2c', hz: 400000 } }, { op: 'interface', id: 'BP1', add: { kind: 'i2c' } }] });
  assert.deepEqual(lines(e.text).filter(l => /I2C1/.test(l)), ['NU1 (device nu): nu.I2C1 added', 'BP1 (device bp): bp.I2C1 added']);
  const c = await call('check_drawing', { project: 'ic', file: 'bench.circ.json' });
  assert.deepEqual(lines(c.text).filter(l => /I²C/.test(l)), ['  I2C1: I²C 400000 Hz, SCL PB8, SDA PB9', '  I2C1: I²C 100000 Hz, SCL PB6, SDA PB7', NOT_SIMULATED]);
  const two = await call('edit_circuit', { project: 'ic', path: 'bench.circ.json', operations: [{ op: 'interface', id: 'BP1', add: { kind: 'i2c' } }] });
  assert.deepEqual([two.isError, two.text], [true, 'edit_circuit: operation 0 (interface): bp: an interface named \'I2C1\' is there already (nothing written)']);
  const bad = await call('edit_circuit', { project: 'ic', path: 'bench.circ.json', operations: [{ op: 'interface', id: 'BP1', add: { kind: 'i2c', name: 'I2C2' } }] });
  assert.deepEqual([bad.isError, bad.text], [true, 'edit_circuit: operation 0 (interface): bp: a microcontroller\'s I²C bus is its board\'s (I2C1) (nothing written)']);
});

// (PB4, its D5, is the JTAG's NJTRST after a reset, pulled up: a circuit on it sends that 1 back at the start, then the
// program drives the pin to 0; a real short, on a circuit or over a cable, is said, once)
const PB4_LOW = `#include "stm32.h"
int main(void) {
  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOBEN;
  for (volatile int i = 0; i < 2000; i++) { }
  GPIOB->MODER = (GPIOB->MODER & ~(3UL << 8)) | (1UL << 8);
  for (;;) { }
}
`;
for (const [what, ops, want] of [
  ['a gate\'s input on it: no short circuit said', (nu) => [{ op: 'add', type: '7404', id: 'U1', at: [nu.x + 60, nu.y] }, { op: 'wire', from: `${nu.id}.PB4`, to: 'U1.1' }], []],
  ['wired to 3V3: the short said, by its circuit', (nu) => [{ op: 'wire', from: `${nu.id}.PB4`, to: `${nu.id}.3V3` }], [/^bench: a short circuit at [\d.]+ µs: nucleo pin 16 \(3V3\), nucleo PB4 driven to 0 and 1 at once$/]],
]) {
  test(`#10295 the Nucleo's PB4, pulled up at reset, driven to 0, ${what}`, async () => {
    const name = `pull${want.length}`;
    await ok('new_project', { name, board: 'nucleo-f401re' });
    await ok('write_file', { project: name, path: 'nucleo/main.c', text: PB4_LOW });
    await buildHere(name, 'nucleo', 'nucleo-f401re');
    const nu = JSON.parse(await P.readFile(name, 'bench.circ.json')).parts.find(p => p.type === 'nucleo-f401re');
    await ok('edit_circuit', { project: name, path: 'bench.circ.json', operations: ops(nu) });
    const s = await ok('try_it', { project: name, bench: 'bench.circ.json', time_ns: 5e6 });
    assert.deepEqual([s.data.warnings.length, s.data.errors], [want.length, []], s.text);
    want.forEach((re, i) => assert.match(s.data.warnings[i], re));
  });
}

test('#10295 the Nucleo\'s PB4 held at 1 by another\'s output over a GPIO cable, driven to 0: the short said', async () => {
  const project = 'pullcable';
  await ok('new_project', { name: project, start: 'multi' });
  await ok('edit_circuit', { project, path: 'bench.circ.json', operations: [
    { op: 'add', type: 'nucleo-f401re', id: 'N1', at: [0, 0], label: 'na' }, { op: 'add', type: 'nucleo-f401re', id: 'N2', at: [200, 0], label: 'nb' },
    { op: 'interface', id: 'N1', add: { kind: 'gpio', name: 'o', pins: ['PA0'], dir: 'out' } }, { op: 'interface', id: 'N2', add: { kind: 'gpio', name: 'i', pins: ['PB4'], dir: 'in' } },
    { op: 'cable', a: 'na.o', b: 'nb.i' }] });
  await ok('write_file', { project, path: 'na/main.c', text: '#include "stm32.h"\nint main(void) { RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN; GPIOA->BSRR = 1; GPIOA->MODER |= 1; for (;;) { } }\n' });
  await ok('write_file', { project, path: 'nb/main.c', text: PB4_LOW });
  for (const n of ['na', 'nb']) await buildHere(project, n, 'nucleo-f401re');
  const bench = JSON.parse(await P.readFile(project, 'bench.circ.json'));
  for (const p of bench.parts) p.firmware = `${p.label}/build/${p.label}.hex`;
  await P.writeFile(project, 'bench.circ.json', JSON.stringify(bench));
  const s = await ok('try_it', { project, bench: 'bench.circ.json', time_ns: 5e6 });
  assert.deepEqual([s.data.warnings, s.data.errors], [['nb: PB4 driven to 0 while na\'s PA0 drives it to 1 over the cable c1: a short circuit'], []], s.text);
});
